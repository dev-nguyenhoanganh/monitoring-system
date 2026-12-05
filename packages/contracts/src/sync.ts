import type { IsoDateTime } from './common';
import type { JobAction } from './job';

/** Trạng thái của một event trong sync_queue phía mobile (FR-08). */
export type SyncStatus = 'PENDING' | 'SYNCING' | 'SYNCED' | 'FAILED' | 'CONFLICT';

/** Event offline gửi lên server. `syncStatus` chỉ tồn tại ở local, không gửi lên. */
export interface SyncEvent {
  /** UUID do thiết bị sinh, khoá idempotency. */
  eventId: string;
  deviceId: string;
  operatorId: string;
  jobId: string;
  machineId: string;
  eventType: JobAction;
  timestamp: IsoDateTime;
  /** Thứ tự trong stream (jobId, deviceId), bắt đầu từ 1. */
  sequence: number;
  reasonCode?: string;
  /** Có thể gửi kèm khi STOP (giống JobActionRequest.actualQuantity). */
  actualQuantity?: number;
}

export interface SyncBatchRequest {
  deviceId: string;
  events: SyncEvent[];
}

/** Kết quả từng event. Batch có thể thành công một phần. */
export type SyncEventResult =
  | {
      eventId: string;
      status: 'SYNCED';
      /** true nếu server đã xử lý eventId này trước đó (retry an toàn). */
      duplicate: boolean;
    }
  | {
      eventId: string;
      status: 'CONFLICT';
      reason: string;
      /** Trạng thái server hiện tại để client hiển thị / giải quyết conflict. */
      serverJobStatus?: string;
    }
  | {
      eventId: string;
      /** Lỗi tạm thời: client giữ event và retry sau. */
      status: 'FAILED';
      reason: string;
      retryable: boolean;
    };

export interface SyncBatchResponse {
  results: SyncEventResult[];
  serverTime: IsoDateTime;
}

export interface SyncStatusResponse {
  deviceId: string;
  lastSyncedAt: IsoDateTime | null;
  processedEventCount: number;
  /** sequence lớn nhất server đã nhận, theo từng jobId. */
  lastSequenceByJob: Record<string, number>;
}
