import type { IsoDateTime, Job, Machine, SyncEvent, SyncStatus } from '@factory-pulse/contracts';

/**
 * Một dòng outbox = event (bảng `local_job_events`, bất biến) + trạng thái đồng bộ (bảng `sync_queue`).
 * `SyncEvent` là phần gửi lên server; các field còn lại chỉ tồn tại ở local.
 */
export interface QueueItem extends SyncEvent {
  syncStatus: SyncStatus;
  /** Số lần gửi thất bại (để tính backoff). */
  attempts: number;
  /** false: lỗi dữ liệu/quyền, gửi lại vô ích → chờ người xem. */
  retryable: boolean;
  lastError: string | null;
  /** Trạng thái Job trên server khi CONFLICT, để hiển thị. */
  serverJobStatus: string | null;
  /** Epoch ms: chưa tới thời điểm này thì chưa retry (backoff). */
  nextRetryAt: number | null;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

export type QueuePatch = Pick<QueueItem, 'eventId'> &
  Partial<Pick<QueueItem, 'syncStatus' | 'attempts' | 'retryable' | 'lastError' | 'serverJobStatus' | 'nextRetryAt'>>;

/**
 * Lưu trữ local của FR-08, 5 bảng theo SRS:
 * `local_jobs`, `local_job_events`, `sync_queue`, `local_machine_cache`, `local_sync_metadata`.
 * Hai bản cài đặt cùng interface: SQLite (App) và key-value (H5). Test chạy chung một bộ cho cả hai.
 */
export interface LocalStore {
  init(): Promise<void>;

  listJobs(): Promise<Job[]>;
  getJob(id: string): Promise<Job | null>;
  /** Upsert theo id. */
  saveJobs(jobs: Job[]): Promise<void>;

  getMachine(id: string): Promise<Machine | null>;
  saveMachine(machine: Machine): Promise<void>;

  /**
   * **Outbox**: cập nhật Job local + ghi event + thêm vào sync_queue trong CÙNG một transaction.
   * Hoặc cả ba cùng được lưu, hoặc không gì cả → không bao giờ có UI đã đổi mà event bị mất (hoặc ngược lại).
   */
  recordAction(job: Job, item: QueueItem): Promise<void>;
  /** Sắp xếp theo (jobId, sequence). */
  listQueue(): Promise<QueueItem[]>;
  /** Cập nhật nhiều dòng trong một transaction. */
  updateQueue(patches: QueuePatch[]): Promise<void>;
  /** Xoá event SYNCED cũ, chỉ giữ `keep` event SYNCED mới nhất (theo thời điểm thao tác). */
  pruneSynced(keep: number): Promise<number>;
  /** Mở lại app: dòng đang SYNCING (app bị tắt giữa chừng) quay về PENDING. Trả về số dòng. */
  resetSyncing(): Promise<number>;

  getMeta<T>(key: string): Promise<T | null>;
  setMeta(key: string, value: unknown): Promise<void>;
}

export const UNSYNCED: readonly SyncStatus[] = ['PENDING', 'SYNCING', 'FAILED'];
