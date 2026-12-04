import type { IsoDateTime, PageQuery } from './common';

export type JobStatus = 'PENDING' | 'RUNNING' | 'PAUSED' | 'COMPLETED';

/** Các thao tác Operator (FR-06), cũng là eventType của sync event. */
export type JobAction = 'START' | 'PAUSE' | 'RESUME' | 'STOP';

export const JOB_STATUSES: readonly JobStatus[] = ['PENDING', 'RUNNING', 'PAUSED', 'COMPLETED'];
export const JOB_ACTIONS: readonly JobAction[] = ['START', 'PAUSE', 'RESUME', 'STOP'];

/**
 * State machine của Job (FR-06), nguồn duy nhất cho mock-server, web và (sau này) mobile:
 *   PENDING --START--> RUNNING --PAUSE--> PAUSED --RESUME--> RUNNING --STOP--> COMPLETED
 *   PAUSED --STOP--> COMPLETED
 * Server vẫn kiểm tra thêm ràng buộc client không biết (ví dụ máy đã có Job RUNNING khác).
 */
export const JOB_TRANSITIONS: Readonly<Record<JobAction, { readonly from: readonly JobStatus[]; readonly to: JobStatus }>> = {
  START: { from: ['PENDING'], to: 'RUNNING' },
  PAUSE: { from: ['RUNNING'], to: 'PAUSED' },
  RESUME: { from: ['PAUSED'], to: 'RUNNING' },
  STOP: { from: ['RUNNING', 'PAUSED'], to: 'COMPLETED' },
};

/** Trạng thái kế tiếp khi áp `action` lên Job đang `status`; `null` nếu không hợp lệ. */
export function nextJobStatus(status: JobStatus, action: JobAction): JobStatus | null {
  const rule = JOB_TRANSITIONS[action];
  return rule.from.includes(status) ? rule.to : null;
}

export interface Job {
  id: string;
  code: string;
  machineId: string;
  operatorId: string | null;
  productCode: string;
  plannedQuantity: number;
  actualQuantity: number;
  status: JobStatus;
  startTime: IsoDateTime | null;
  endTime: IsoDateTime | null;
  /** Lý do pause hiện tại, chỉ có khi status = PAUSED. */
  pauseReasonCode: string | null;
  updatedAt: IsoDateTime;
}

export interface JobListQuery extends PageQuery {
  machineId?: string;
  status?: JobStatus;
  /** true: chỉ Job của operator đang đăng nhập. */
  mine?: boolean;
}

/**
 * Body chung cho POST /jobs/{id}/start|pause|resume|stop.
 * `eventId` do client sinh (UUID) để server xử lý idempotent.
 */
export interface JobActionRequest {
  eventId: string;
  /** Thời điểm thao tác xảy ra trên thiết bị. */
  timestamp: IsoDateTime;
  /** Bắt buộc với PAUSE (FR-06: Pause phải có lý do). */
  reasonCode?: string;
  /** Có thể gửi kèm khi STOP. */
  actualQuantity?: number;
  /**
   * Sequence của thao tác trong stream (deviceId, jobId), dùng chung bộ đếm với sync offline.
   * Gửi kèm (cùng header `X-Device-Id`) khi client vừa có thể thao tác online vừa offline,
   * để event offline tiếp theo không bị server coi là "thiếu sequence".
   */
  sequence?: number;
}

export interface JobEvent {
  eventId: string;
  jobId: string;
  machineId: string;
  operatorId: string;
  deviceId: string | null;
  action: JobAction;
  reasonCode: string | null;
  timestamp: IsoDateTime;
  /** Thời điểm server ghi nhận. */
  recordedAt: IsoDateTime;
}

export interface DowntimeReason {
  code: string;
  label: string;
}
