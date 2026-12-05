import type { Job, Machine } from '@factory-pulse/contracts';
import type { LocalStore, QueueItem, QueuePatch } from './types';

/** Backend key-value đồng bộ: `uni.getStorageSync` trên H5, Map trong test. */
export interface KvBackend {
  read(): string | null;
  write(value: string): void;
  /** Cất bản dữ liệu không đọc được sang chỗ khác trước khi ghi đè (không mất event chưa sync). */
  backup?(raw: string): void;
}

interface Doc {
  version: 1;
  local_jobs: Record<string, Job>;
  local_job_events: Record<string, QueueItem>;
  /** Trạng thái sync theo eventId; dữ liệu event nằm ở local_job_events. */
  sync_queue: Record<string, Pick<QueueItem, 'syncStatus' | 'attempts' | 'retryable' | 'lastError' | 'serverJobStatus' | 'nextRetryAt' | 'updatedAt'>>;
  local_machine_cache: Record<string, Machine>;
  local_sync_metadata: Record<string, unknown>;
}

const empty = (): Doc => ({
  version: 1,
  local_jobs: {},
  local_job_events: {},
  sync_queue: {},
  local_machine_cache: {},
  local_sync_metadata: {},
});

/**
 * Bản H5 của LocalStore (trình duyệt không có SQLite của plus runtime).
 * Cả 5 "bảng" nằm trong MỘT document JSON dưới MỘT key → mỗi lần ghi là thay cả document,
 * nên `recordAction` tự nhiên là atomic (không có trạng thái ghi dở).
 * Trade-off: mỗi lần ghi serialize toàn bộ → chỉ hợp với dữ liệu nhỏ (vài trăm Job/event).
 */
export class KvLocalStore implements LocalStore {
  constructor(private readonly backend: KvBackend) {}

  private load(): Doc {
    const raw = this.backend.read();
    if (!raw) return empty();
    try {
      const doc = JSON.parse(raw) as Doc;
      if (doc.version === 1) return doc;
    } catch {
      /* hỏng JSON: xử lý chung bên dưới */
    }
    // Không đọc được: giữ bản gốc ở key backup để còn cứu dữ liệu bằng tay, rồi mới bắt đầu document mới.
    this.backend.backup?.(raw);
    return empty();
  }

  private mutate<T>(fn: (doc: Doc) => T): T {
    const doc = this.load();
    const out = fn(doc);
    this.backend.write(JSON.stringify(doc));
    return out;
  }

  async init(): Promise<void> {}

  async listJobs(): Promise<Job[]> {
    return Object.values(this.load().local_jobs);
  }

  async getJob(id: string): Promise<Job | null> {
    return this.load().local_jobs[id] ?? null;
  }

  async saveJobs(jobs: Job[]): Promise<void> {
    this.mutate((doc) => jobs.forEach((j) => (doc.local_jobs[j.id] = j)));
  }

  async getMachine(id: string): Promise<Machine | null> {
    return this.load().local_machine_cache[id] ?? null;
  }

  async saveMachine(machine: Machine): Promise<void> {
    this.mutate((doc) => (doc.local_machine_cache[machine.id] = machine));
  }

  async recordAction(job: Job, item: QueueItem): Promise<void> {
    this.mutate((doc) => {
      if (doc.local_job_events[item.eventId]) throw new Error(`eventId ${item.eventId} đã tồn tại`);
      doc.local_jobs[job.id] = job;
      doc.local_job_events[item.eventId] = item;
      const { syncStatus, attempts, retryable, lastError, serverJobStatus, nextRetryAt, updatedAt } = item;
      doc.sync_queue[item.eventId] = { syncStatus, attempts, retryable, lastError, serverJobStatus, nextRetryAt, updatedAt };
    });
  }

  async listQueue(): Promise<QueueItem[]> {
    const doc = this.load();
    return Object.values(doc.local_job_events)
      .filter((e) => doc.sync_queue[e.eventId])
      .map((e) => ({ ...e, ...doc.sync_queue[e.eventId]! }))
      .sort((a, b) => a.jobId.localeCompare(b.jobId) || a.sequence - b.sequence);
  }

  async updateQueue(patches: QueuePatch[]): Promise<void> {
    const now = new Date().toISOString();
    this.mutate((doc) => {
      for (const { eventId, ...patch } of patches) {
        const row = doc.sync_queue[eventId];
        if (row) Object.assign(row, patch, { updatedAt: now });
      }
    });
  }

  async pruneSynced(keep: number): Promise<number> {
    return this.mutate((doc) => {
      const synced = Object.values(doc.local_job_events)
        .filter((e) => doc.sync_queue[e.eventId]?.syncStatus === 'SYNCED')
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      const drop = synced.slice(keep);
      for (const e of drop) {
        delete doc.sync_queue[e.eventId];
        delete doc.local_job_events[e.eventId];
      }
      return drop.length;
    });
  }

  async resetSyncing(): Promise<number> {
    return this.mutate((doc) => {
      let n = 0;
      for (const row of Object.values(doc.sync_queue)) {
        if (row.syncStatus === 'SYNCING') {
          row.syncStatus = 'PENDING';
          n++;
        }
      }
      return n;
    });
  }

  async getMeta<T>(key: string): Promise<T | null> {
    return (this.load().local_sync_metadata[key] as T | undefined) ?? null;
  }

  async setMeta(key: string, value: unknown): Promise<void> {
    this.mutate((doc) => (doc.local_sync_metadata[key] = value));
  }
}
