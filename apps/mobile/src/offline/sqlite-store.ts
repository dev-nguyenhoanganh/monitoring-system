import type { Job, Machine } from '@factory-pulse/contracts';
import type { LocalStore, QueueItem, QueuePatch } from './types';

/**
 * Driver SQL tối thiểu. Trên App là `plus.sqlite` (plus-sqlite-driver.ts), trong test là `node:sqlite`.
 * `plus.sqlite` không có tham số bind (`?`) → giá trị phải được escape bằng `sql()` bên dưới.
 */
export interface SqlDriver {
  exec(sql: string): Promise<void>;
  select<T>(sql: string): Promise<T[]>;
}

/** Literal SQL an toàn cho TEXT/INTEGER/NULL: nháy đơn được nhân đôi theo chuẩn SQL. */
export function sql(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`Giá trị số không hợp lệ: ${value}`);
    return String(value);
  }
  return `'${value.replace(/'/g, "''")}'`;
}

export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS local_jobs (
    id TEXT PRIMARY KEY, machine_id TEXT NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS local_job_events (
    event_id TEXT PRIMARY KEY, job_id TEXT NOT NULL, sequence INTEGER NOT NULL, event_type TEXT NOT NULL,
    data TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sync_queue (
    event_id TEXT PRIMARY KEY REFERENCES local_job_events(event_id), job_id TEXT NOT NULL, sequence INTEGER NOT NULL,
    status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, retryable INTEGER NOT NULL DEFAULT 1,
    last_error TEXT, server_job_status TEXT, next_retry_at INTEGER, updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_sync_queue_stream ON sync_queue (job_id, sequence)`,
  `CREATE TABLE IF NOT EXISTS local_machine_cache (id TEXT PRIMARY KEY, data TEXT NOT NULL, cached_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS local_sync_metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
];

interface QueueRow {
  data: string;
  status: QueueItem['syncStatus'];
  attempts: number;
  retryable: number;
  last_error: string | null;
  server_job_status: string | null;
  next_retry_at: number | null;
  updated_at: string;
}

/**
 * Bản App (Android) của LocalStore trên SQLite.
 * Mọi thao tác đi qua một hàng đợi (promise chain): driver của plus.sqlite là async và dùng chung
 * một connection, nếu hai transaction chạy xen nhau thì BEGIN thứ hai sẽ lỗi.
 */
export class SqliteLocalStore implements LocalStore {
  private chain: Promise<unknown> = Promise.resolve();

  constructor(private readonly db: SqlDriver) {}

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(fn, fn);
    this.chain = run.catch(() => undefined);
    return run;
  }

  private tx(statements: string[]): Promise<void> {
    return this.serial(async () => {
      await this.db.exec('BEGIN');
      try {
        for (const s of statements) await this.db.exec(s);
        await this.db.exec('COMMIT');
      } catch (err) {
        await this.db.exec('ROLLBACK').catch(() => undefined);
        throw err;
      }
    });
  }

  private select<T>(q: string): Promise<T[]> {
    return this.serial(() => this.db.select<T>(q));
  }

  async init(): Promise<void> {
    await this.tx(SCHEMA);
  }

  private jobUpsert(job: Job): string {
    return `INSERT OR REPLACE INTO local_jobs (id, machine_id, status, data, updated_at) VALUES (${sql(job.id)}, ${sql(job.machineId)}, ${sql(job.status)}, ${sql(JSON.stringify(job))}, ${sql(job.updatedAt)})`;
  }

  async listJobs(): Promise<Job[]> {
    const rows = await this.select<{ data: string }>('SELECT data FROM local_jobs');
    return rows.map((r) => JSON.parse(r.data) as Job);
  }

  async getJob(id: string): Promise<Job | null> {
    const rows = await this.select<{ data: string }>(`SELECT data FROM local_jobs WHERE id = ${sql(id)}`);
    return rows[0] ? (JSON.parse(rows[0].data) as Job) : null;
  }

  async saveJobs(jobs: Job[]): Promise<void> {
    if (jobs.length) await this.tx(jobs.map((j) => this.jobUpsert(j)));
  }

  async getMachine(id: string): Promise<Machine | null> {
    const rows = await this.select<{ data: string }>(`SELECT data FROM local_machine_cache WHERE id = ${sql(id)}`);
    return rows[0] ? (JSON.parse(rows[0].data) as Machine) : null;
  }

  async saveMachine(machine: Machine): Promise<void> {
    await this.tx([
      `INSERT OR REPLACE INTO local_machine_cache (id, data, cached_at) VALUES (${sql(machine.id)}, ${sql(JSON.stringify(machine))}, ${sql(new Date().toISOString())})`,
    ]);
  }

  async recordAction(job: Job, item: QueueItem): Promise<void> {
    const { syncStatus, attempts, retryable, lastError, serverJobStatus, nextRetryAt, createdAt, updatedAt, ...event } = item;
    await this.tx([
      this.jobUpsert(job),
      // INSERT (không REPLACE): trùng eventId → lỗi PRIMARY KEY → rollback cả transaction.
      `INSERT INTO local_job_events (event_id, job_id, sequence, event_type, data, created_at) VALUES (${sql(event.eventId)}, ${sql(event.jobId)}, ${sql(event.sequence)}, ${sql(event.eventType)}, ${sql(JSON.stringify({ ...event, createdAt }))}, ${sql(createdAt)})`,
      `INSERT INTO sync_queue (event_id, job_id, sequence, status, attempts, retryable, last_error, server_job_status, next_retry_at, updated_at) VALUES (${sql(event.eventId)}, ${sql(event.jobId)}, ${sql(event.sequence)}, ${sql(syncStatus)}, ${sql(attempts)}, ${sql(retryable)}, ${sql(lastError)}, ${sql(serverJobStatus)}, ${sql(nextRetryAt)}, ${sql(updatedAt)})`,
    ]);
  }

  async listQueue(): Promise<QueueItem[]> {
    const rows = await this.select<QueueRow>(
      `SELECT e.data, q.status, q.attempts, q.retryable, q.last_error, q.server_job_status, q.next_retry_at, q.updated_at
       FROM sync_queue q JOIN local_job_events e ON e.event_id = q.event_id
       ORDER BY q.job_id, q.sequence`,
    );
    return rows.map((r) => ({
      ...(JSON.parse(r.data) as Omit<QueueItem, 'syncStatus'>),
      syncStatus: r.status,
      attempts: Number(r.attempts),
      retryable: Number(r.retryable) === 1,
      lastError: r.last_error,
      serverJobStatus: r.server_job_status,
      nextRetryAt: r.next_retry_at === null ? null : Number(r.next_retry_at),
      updatedAt: r.updated_at,
    }));
  }

  async updateQueue(patches: QueuePatch[]): Promise<void> {
    const COLUMN: Record<Exclude<keyof QueuePatch, 'eventId'>, string> = {
      syncStatus: 'status',
      attempts: 'attempts',
      retryable: 'retryable',
      lastError: 'last_error',
      serverJobStatus: 'server_job_status',
      nextRetryAt: 'next_retry_at',
    };
    const now = new Date().toISOString();
    const statements = patches.map(({ eventId, ...patch }) => {
      const sets = Object.entries(patch).map(([k, v]) => `${COLUMN[k as keyof typeof COLUMN]} = ${sql(v as string | number | boolean | null)}`);
      sets.push(`updated_at = ${sql(now)}`);
      return `UPDATE sync_queue SET ${sets.join(', ')} WHERE event_id = ${sql(eventId)}`;
    });
    if (statements.length) await this.tx(statements);
  }

  async pruneSynced(keep: number): Promise<number> {
    const k = Math.max(0, Math.floor(keep));
    const old = `SELECT q.event_id FROM sync_queue q JOIN local_job_events e ON e.event_id = q.event_id
      WHERE q.status = 'SYNCED' ORDER BY e.created_at DESC LIMIT -1 OFFSET ${k}`;
    const rows = await this.select<{ event_id: string }>(old);
    if (rows.length === 0) return 0;
    const ids = rows.map((r) => sql(r.event_id)).join(', ');
    await this.tx([`DELETE FROM sync_queue WHERE event_id IN (${ids})`, `DELETE FROM local_job_events WHERE event_id IN (${ids})`]);
    return rows.length;
  }

  async resetSyncing(): Promise<number> {
    const rows = await this.select<{ n: number }>(`SELECT COUNT(*) AS n FROM sync_queue WHERE status = 'SYNCING'`);
    await this.tx([`UPDATE sync_queue SET status = 'PENDING', updated_at = ${sql(new Date().toISOString())} WHERE status = 'SYNCING'`]);
    return Number(rows[0]?.n ?? 0);
  }

  async getMeta<T>(key: string): Promise<T | null> {
    const rows = await this.select<{ value: string }>(`SELECT value FROM local_sync_metadata WHERE key = ${sql(key)}`);
    return rows[0] ? (JSON.parse(rows[0].value) as T) : null;
  }

  async setMeta(key: string, value: unknown): Promise<void> {
    await this.tx([`INSERT OR REPLACE INTO local_sync_metadata (key, value) VALUES (${sql(key)}, ${sql(JSON.stringify(value))})`]);
  }
}
