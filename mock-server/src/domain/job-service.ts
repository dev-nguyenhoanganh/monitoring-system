import type { ApiErrorCode, Job, JobAction, JobEvent } from '@factory-pulse/contracts';
import { nowIso } from '../util';
import type { EventBus } from './events';
import { transition } from './job-state';
import type { Store } from './store';

export interface JobActionInput {
  jobId: string;
  action: JobAction;
  eventId: string;
  timestamp: string;
  operatorId: string;
  deviceId: string | null;
  reasonCode?: string;
  actualQuantity?: number;
}

export type JobActionOutcome =
  | { ok: true; job: Job; event: JobEvent; duplicate: boolean }
  | { ok: false; code: ApiErrorCode; message: string; job?: Job };

/**
 * Áp dụng một thao tác lên Job. Dùng chung cho REST (online) và /sync/events (offline).
 * Idempotent theo eventId: gửi lại cùng eventId trả về kết quả cũ, không tạo thao tác mới.
 */
export function applyJobAction(store: Store, bus: EventBus, input: JobActionInput): JobActionOutcome {
  const previous = store.jobEvents.get(input.eventId);
  if (previous) {
    if (previous.jobId !== input.jobId || previous.action !== input.action) {
      return { ok: false, code: 'CONFLICT', message: `eventId ${input.eventId} đã được dùng cho thao tác khác` };
    }
    return { ok: true, job: store.jobs.get(input.jobId)!, event: previous, duplicate: true };
  }

  const job = store.jobs.get(input.jobId);
  if (!job) return { ok: false, code: 'NOT_FOUND', message: `Không tìm thấy Job ${input.jobId}` };

  const result = transition(job.status, input.action);
  if (!result.ok) return { ok: false, code: 'INVALID_STATE_TRANSITION', message: result.reason, job };

  if (input.action === 'PAUSE') {
    if (!input.reasonCode) return { ok: false, code: 'VALIDATION_ERROR', message: 'Pause phải có reasonCode', job };
    if (!store.downtimeReasons.some((r) => r.code === input.reasonCode)) {
      return { ok: false, code: 'VALIDATION_ERROR', message: `reasonCode không hợp lệ: ${input.reasonCode}`, job };
    }
  }

  const machine = store.machines.get(job.machineId);
  if (input.action === 'START' || input.action === 'RESUME') {
    // FR-06: một machine không có hai Job RUNNING cùng lúc.
    for (const other of store.jobs.values()) {
      if (other.id !== job.id && other.machineId === job.machineId && other.status === 'RUNNING') {
        return {
          ok: false,
          code: 'CONFLICT',
          message: `Máy ${job.machineId} đang chạy Job ${other.code}`,
          job,
        };
      }
    }
  }

  const recordedAt = nowIso();
  job.status = result.next;
  job.updatedAt = recordedAt;
  switch (input.action) {
    case 'START':
      job.startTime = input.timestamp;
      job.operatorId = input.operatorId;
      if (machine) machine.currentJobId = job.id;
      break;
    case 'PAUSE':
      job.pauseReasonCode = input.reasonCode ?? null;
      break;
    case 'RESUME':
      job.pauseReasonCode = null;
      if (machine) machine.currentJobId = job.id;
      break;
    case 'STOP':
      job.endTime = input.timestamp;
      job.pauseReasonCode = null;
      if (typeof input.actualQuantity === 'number') job.actualQuantity = input.actualQuantity;
      if (machine?.currentJobId === job.id) machine.currentJobId = null;
      break;
  }

  const event: JobEvent = {
    eventId: input.eventId,
    jobId: job.id,
    machineId: job.machineId,
    operatorId: input.operatorId,
    deviceId: input.deviceId,
    action: input.action,
    reasonCode: input.reasonCode ?? null,
    timestamp: input.timestamp,
    recordedAt,
  };
  store.jobEvents.set(event.eventId, event);

  const channels = machine ? (['jobs', `machine:${machine.id}`] as const) : (['jobs'] as const);
  bus.publish('JOB_STATUS_CHANGED', { ...job }, [...channels]);
  return { ok: true, job, event, duplicate: false };
}
