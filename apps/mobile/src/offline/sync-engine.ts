import type { Job, JobAction, SyncBatchRequest, SyncBatchResponse, SyncStatus } from '@factory-pulse/contracts';
import { toAppError } from '@/services/errors';
import { backoffMs } from './backoff';
import { applyLocalAction } from './local-apply';
import { UNSYNCED, type LocalStore, type QueueItem, type QueuePatch } from './types';

export interface SyncEngineDeps {
  store: LocalStore;
  sendBatch(req: SyncBatchRequest): Promise<SyncBatchResponse>;
  fetchJob(id: string): Promise<Job>;
  deviceId(): string;
  operatorId(): string | null;
  isOnline(): boolean;
  newId(): string;
  now?: () => number;
  backoff?: (attempt: number) => number;
  /** Hẹn giờ retry; trả về hàm huỷ. Test truyền bản giả để không phụ thuộc đồng hồ thật. */
  schedule?: (fn: () => void, ms: number) => () => void;
  /** Gọi sau mỗi thay đổi của outbox (UI cập nhật badge / màn Đồng bộ). */
  onChange?: () => void;
  batchSize?: number;
  /** Bộ đếm sequence cũ (nếu có) để migrate khi khởi động. */
  legacySequences?: () => Record<string, number> | null;
  /** Số event SYNCED giữ lại để xem trên màn Đồng bộ (cũ hơn thì xoá). */
  keepSynced?: number;
}

export interface SyncReport {
  skipped?: 'offline' | 'empty' | 'no-session';
  sent: number;
  synced: number;
  conflicts: number;
  failed: number;
}

export type SyncCounts = Record<SyncStatus, number>;

const SEQ_KEY = 'sequenceByJob';
export const LAST_SYNC_KEY = 'lastSyncedAt';

/**
 * Sync worker của FR-08 (outbox pattern).
 *
 * enqueue: validate local → (Job mới + event + dòng sync_queue) trong 1 transaction → UI đổi ngay → thử sync.
 * syncNow: lấy event cần gửi theo từng stream (jobId, sequence), đánh dấu SYNCING, gửi batch,
 *          áp kết quả TỪNG event (SYNCED / CONFLICT / FAILED). Lỗi mạng → FAILED retryable + backoff.
 *
 * Thứ tự trong stream: chỉ gửi "đoạn đầu liên tục" các event chưa xong của mỗi Job; nếu event đầu
 * chưa tới giờ retry thì cả stream chờ (gửi event sau trước sẽ bị server trả "thiếu sequence").
 */
export class SyncEngine {
  private running: Promise<SyncReport> | null = null;
  /** enqueue chạy tuần tự: đọc–tăng–ghi sequence không được xen nhau (bấm 2 lần liên tiếp). */
  private enqueueChain: Promise<unknown> = Promise.resolve();
  private rerun = false;
  private cancelTimer: (() => void) | null = null;
  private readonly now: () => number;

  constructor(private readonly deps: SyncEngineDeps) {
    this.now = deps.now ?? Date.now;
  }

  /** Mở app: event SYNCING (app bị tắt khi đang gửi) → PENDING. Server idempotent theo eventId nên gửi lại an toàn. */
  async start(): Promise<number> {
    await this.deps.store.init();
    // Bộ đếm sequence của bản trước (#37, gọi REST trực tiếp) → gộp vào bộ đếm mới, không bắt đầu lại từ 1.
    const legacy = this.deps.legacySequences?.();
    if (legacy) await this.seedSequences(legacy);
    const reset = await this.deps.store.resetSyncing();
    this.deps.onChange?.();
    void this.syncNow();
    return reset;
  }

  stop(): void {
    this.cancelTimer?.();
    this.cancelTimer = null;
  }

  /** Server có thể đã biết sequence lớn hơn (cài lại app, xoá dữ liệu) → lấy max để event mới không trùng sequence. */
  async seedSequences(serverLastByJob: Record<string, number>): Promise<void> {
    const local = (await this.deps.store.getMeta<Record<string, number>>(SEQ_KEY)) ?? {};
    const merged = { ...local };
    for (const [jobId, seq] of Object.entries(serverLastByJob)) merged[jobId] = Math.max(merged[jobId] ?? 0, seq);
    await this.deps.store.setMeta(SEQ_KEY, merged);
  }

  enqueue(jobId: string, action: JobAction, extra: { reasonCode?: string; actualQuantity?: number } = {}): Promise<Job> {
    const run = this.enqueueChain.then(() => this.enqueueNow(jobId, action, extra));
    this.enqueueChain = run.catch(() => undefined);
    return run;
  }

  private async enqueueNow(jobId: string, action: JobAction, extra: { reasonCode?: string; actualQuantity?: number }): Promise<Job> {
    const operatorId = this.deps.operatorId();
    if (!operatorId) throw new Error('Chưa đăng nhập');
    const store = this.deps.store;
    const job = await store.getJob(jobId);
    if (!job) throw new Error(`Không có Job ${jobId} trong bộ nhớ máy`);

    const timestamp = new Date(this.now()).toISOString();
    const updated = applyLocalAction(job, { action, timestamp, operatorId, ...extra }, await store.listJobs());

    // sequence = max(bộ đếm, sequence lớn nhất còn trong outbox) + 1, và chỉ tăng bộ đếm SAU khi ghi event thành công:
    // - ghi event lỗi → không tạo "lỗ" sequence (server bắt sequence liên tục, lỗ sẽ chặn cả stream);
    // - ghi bộ đếm lỗi → lần sau vẫn thấy event trong outbox nên không dùng lại số cũ.
    // enqueue chạy tuần tự nên không có hai lần đọc cùng lúc.
    const sequences = (await store.getMeta<Record<string, number>>(SEQ_KEY)) ?? {};
    const inOutbox = (await store.listQueue()).filter((i) => i.jobId === jobId).reduce((max, i) => Math.max(max, i.sequence), 0);
    const sequence = Math.max(sequences[jobId] ?? 0, inOutbox) + 1;
    const item: QueueItem = {
      eventId: this.deps.newId(),
      deviceId: this.deps.deviceId(),
      operatorId,
      jobId,
      machineId: job.machineId,
      eventType: action,
      timestamp,
      sequence,
      ...(extra.reasonCode ? { reasonCode: extra.reasonCode } : {}),
      ...(typeof extra.actualQuantity === 'number' ? { actualQuantity: extra.actualQuantity } : {}),
      syncStatus: 'PENDING',
      attempts: 0,
      retryable: true,
      lastError: null,
      serverJobStatus: null,
      nextRetryAt: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    await store.recordAction(updated, item);
    await store.setMeta(SEQ_KEY, { ...sequences, [jobId]: sequence }).catch(() => undefined);
    this.deps.onChange?.();
    void this.syncNow();
    return updated;
  }

  async counts(): Promise<SyncCounts> {
    const counts: SyncCounts = { PENDING: 0, SYNCING: 0, SYNCED: 0, FAILED: 0, CONFLICT: 0 };
    for (const item of await this.deps.store.listQueue()) counts[item.syncStatus]++;
    return counts;
  }

  /**
   * Có mạng lại: event FAILED do lỗi mạng (retryable) đến hạn ngay, không đợi hết backoff.
   * Event FAILED không retryable vẫn chờ người dùng bấm "Thử lại lỗi".
   */
  async resumeOnline(): Promise<SyncReport> {
    const now = this.now();
    const waiting = (await this.deps.store.listQueue()).filter(
      (i) => i.syncStatus === 'FAILED' && i.retryable && (i.nextRetryAt ?? 0) > now,
    );
    if (waiting.length > 0) await this.deps.store.updateQueue(waiting.map((i) => ({ eventId: i.eventId, nextRetryAt: now })));
    return this.syncNow();
  }

  /** Đưa FAILED về PENDING (nút "Thử lại" trên màn Đồng bộ) rồi sync ngay. */
  async retryFailed(): Promise<SyncReport> {
    const failed = (await this.deps.store.listQueue()).filter((i) => i.syncStatus === 'FAILED');
    await this.deps.store.updateQueue(failed.map((i) => ({ eventId: i.eventId, syncStatus: 'PENDING', nextRetryAt: null, retryable: true })));
    this.deps.onChange?.();
    return this.syncNow();
  }

  /** Single-flight: gọi trong lúc đang sync thì chạy thêm một lượt ngay sau khi lượt hiện tại xong. */
  syncNow(): Promise<SyncReport> {
    if (this.running) {
      this.rerun = true;
      return this.running;
    }
    this.running = this.runGuarded().finally(() => {
      this.running = null;
      if (this.rerun) {
        this.rerun = false;
        void this.syncNow();
      }
    });
    return this.running;
  }

  /**
   * Lỗi bất ngờ (ví dụ ghi storage thất bại sau khi server đã xử lý) không được để event kẹt ở SYNCING
   * tới lần mở app sau: đưa về PENDING (gửi lại an toàn nhờ idempotency) và hẹn lượt kế tiếp.
   */
  private async runGuarded(): Promise<SyncReport> {
    try {
      return await this.runOnce();
    } catch (err) {
      try {
        const stuck = (await this.deps.store.listQueue()).filter((i) => i.syncStatus === 'SYNCING');
        await this.deps.store.updateQueue(stuck.map((i) => this.failPatch(i, toAppError(err).message, true)));
      } catch {
        /* storage hỏng hẳn: resetSyncing() khi mở app sẽ xử lý */
      }
      this.deps.onChange?.();
      this.scheduleNextRetry();
      return { sent: 0, synced: 0, conflicts: 0, failed: 0 };
    }
  }

  /** Event cần gửi lượt này, theo từng stream Job. */
  private pickBatch(queue: QueueItem[], operatorId: string): QueueItem[] {
    const now = this.now();
    const byJob = new Map<string, QueueItem[]>();
    for (const item of queue) {
      if (!UNSYNCED.includes(item.syncStatus)) continue;
      // PDA dùng chung theo ca: event của người khác chờ chính họ đăng nhập lại, không gửi bằng token của người đang dùng.
      if (item.operatorId !== operatorId) continue;
      const list = byJob.get(item.jobId) ?? [];
      list.push(item);
      byJob.set(item.jobId, list);
    }
    const picked: QueueItem[] = [];
    for (const items of byJob.values()) {
      const head = items[0]!;
      const due = head.syncStatus === 'PENDING' || (head.syncStatus === 'FAILED' && head.retryable && (head.nextRetryAt ?? 0) <= now);
      if (!due) continue;
      for (const item of items) {
        if (item.syncStatus === 'FAILED' && !item.retryable) break;
        picked.push(item);
      }
    }
    return picked;
  }

  private async runOnce(): Promise<SyncReport> {
    const report: SyncReport = { sent: 0, synced: 0, conflicts: 0, failed: 0 };
    const { store } = this.deps;
    const operatorId = this.deps.operatorId();
    if (!operatorId) return { ...report, skipped: 'no-session' };
    if (!this.deps.isOnline()) return { ...report, skipped: 'offline' };

    const batchSize = this.deps.batchSize ?? 50;
    const candidates = this.pickBatch(await store.listQueue(), operatorId);
    const batch = candidates.slice(0, batchSize);
    // Còn event chưa vào batch này → chạy thêm lượt ngay sau.
    if (candidates.length > batchSize) this.rerun = true;
    if (batch.length === 0) {
      this.scheduleNextRetry();
      return { ...report, skipped: 'empty' };
    }

    await store.updateQueue(batch.map((i) => ({ eventId: i.eventId, syncStatus: 'SYNCING' })));
    this.deps.onChange?.();
    report.sent = batch.length;

    const toEvent = (i: QueueItem) => ({
      eventId: i.eventId,
      deviceId: i.deviceId,
      operatorId: i.operatorId,
      jobId: i.jobId,
      machineId: i.machineId,
      eventType: i.eventType,
      timestamp: i.timestamp,
      sequence: i.sequence,
      ...(i.reasonCode ? { reasonCode: i.reasonCode } : {}),
      ...(typeof i.actualQuantity === 'number' ? { actualQuantity: i.actualQuantity } : {}),
    });

    let response: SyncBatchResponse;
    try {
      response = await this.deps.sendBatch({ deviceId: this.deps.deviceId(), events: batch.map(toEvent) });
    } catch (err) {
      const e = toAppError(err);
      // 401 (hết phiên): không phải lỗi của event → trả về PENDING, gửi lại sau khi đăng nhập.
      if (e.status === 401) {
        await store.updateQueue(batch.map((i) => ({ eventId: i.eventId, syncStatus: 'PENDING' })));
      } else {
        // Mạng / 5xx / 408 / 429: lỗi tạm thời, không biết server đã xử lý chưa → FAILED retryable;
        // gửi lại an toàn nhờ idempotency. 4xx khác là lỗi dữ liệu/quyền, gửi lại vẫn lỗi.
        const retryable = isTransientStatus(e.status);
        await store.updateQueue(batch.map((i) => this.failPatch(i, e.message, retryable)));
        report.failed = batch.length;
      }
      this.deps.onChange?.();
      this.scheduleNextRetry();
      return report;
    }

    const byId = new Map(batch.map((i) => [i.eventId, i]));
    const patches: QueuePatch[] = [];
    const conflictJobs = new Set<string>();
    for (const r of response.results) {
      const item = byId.get(r.eventId);
      if (!item) continue;
      byId.delete(r.eventId);
      if (r.status === 'SYNCED') {
        patches.push({ eventId: r.eventId, syncStatus: 'SYNCED', lastError: null, nextRetryAt: null });
        report.synced++;
      } else if (r.status === 'CONFLICT') {
        patches.push({ eventId: r.eventId, syncStatus: 'CONFLICT', lastError: r.reason, serverJobStatus: r.serverJobStatus ?? null, nextRetryAt: null });
        conflictJobs.add(item.jobId);
        report.conflicts++;
      } else {
        patches.push(this.failPatch(item, r.reason, r.retryable));
        report.failed++;
      }
    }
    // Server không trả kết quả cho event nào đó (không nên xảy ra) → coi như lỗi tạm thời.
    for (const item of byId.values()) {
      patches.push(this.failPatch(item, 'Server không trả kết quả cho event này', true));
      report.failed++;
    }
    await store.updateQueue(patches);
    await store.setMeta(LAST_SYNC_KEY, response.serverTime);
    // Giữ lịch sử SYNCED vừa đủ để xem lại; outbox không phình theo thời gian dùng app.
    // Trước khi xoá, chốt bộ đếm sequence ≥ sequence lớn nhất trong outbox (phòng lần ghi bộ đếm trước bị lỗi).
    const maxByJob: Record<string, number> = {};
    for (const i of await store.listQueue()) maxByJob[i.jobId] = Math.max(maxByJob[i.jobId] ?? 0, i.sequence);
    await this.seedSequences(maxByJob);
    await store.pruneSynced(this.deps.keepSynced ?? 100);

    // CONFLICT: state local đã lệch → lấy lại Job thật từ server (không âm thầm bỏ qua: event vẫn hiện ở màn Đồng bộ).
    for (const jobId of conflictJobs) {
      try {
        await store.saveJobs([await this.deps.fetchJob(jobId)]);
      } catch {
        /* offline lần nữa: lần sau tải danh sách Job sẽ sửa */
      }
    }
    this.deps.onChange?.();
    this.scheduleNextRetry();
    return report;
  }

  private failPatch(item: QueueItem, reason: string, retryable: boolean): QueuePatch {
    const attempts = item.attempts + 1;
    const backoff = this.deps.backoff ?? backoffMs;
    return {
      eventId: item.eventId,
      syncStatus: 'FAILED',
      attempts,
      retryable,
      lastError: reason,
      nextRetryAt: retryable ? this.now() + backoff(attempts) : null,
    };
  }

  /** Hẹn lượt sync kế tiếp vào thời điểm retry sớm nhất (nếu có). */
  private scheduleNextRetry(): void {
    void this.deps.store.listQueue().then((queue) => {
      this.cancelTimer?.();
      this.cancelTimer = null;
      const next = queue
        .filter((i) => i.syncStatus === 'FAILED' && i.retryable && i.nextRetryAt !== null)
        .reduce<number | null>((min, i) => (min === null || i.nextRetryAt! < min ? i.nextRetryAt! : min), null);
      if (next === null) return;
      const schedule = this.deps.schedule ?? ((fn, ms) => {
        const t = setTimeout(fn, ms);
        return () => clearTimeout(t);
      });
      this.cancelTimer = schedule(() => void this.syncNow(), Math.max(0, next - this.now()));
    }).catch((e: unknown) => {
      // Không hẹn được lượt retry (lỗi đọc storage): lượt sync kế tiếp (thao tác mới, có mạng lại) sẽ thử lại.
      console.warn('[sync] cannot schedule retry', e);
    });
  }
}

/** Lỗi gửi lại có thể thành công: mất mạng (0), timeout (408), bị giới hạn tần suất (429), lỗi server (5xx). */
export function isTransientStatus(status: number): boolean {
  return status === 0 || status === 408 || status === 429 || status >= 500;
}

/**
 * Gộp danh sách Job từ server với bản local: Job còn event chưa đồng bộ thì GIỮ bản local
 * (server chưa biết thao tác offline, ghi đè sẽ làm UI "nhảy ngược").
 */
export function mergeServerJobs(server: Job[], local: Job[], queue: QueueItem[]): Job[] {
  const dirty = new Set(queue.filter((i) => UNSYNCED.includes(i.syncStatus)).map((i) => i.jobId));
  const localById = new Map(local.map((j) => [j.id, j]));
  return server.map((j) => (dirty.has(j.id) && localById.has(j.id) ? localById.get(j.id)! : j));
}
