import { nextJobStatus, type Job, type JobAction } from '@factory-pulse/contracts';

export interface LocalActionInput {
  action: JobAction;
  timestamp: string;
  operatorId: string;
  reasonCode?: string;
  actualQuantity?: number;
}

export class LocalActionError extends Error {}

/**
 * Bước 2 của FR-08 "Validate the action locally" + áp kết quả lên bản Job local (optimistic).
 * Mô phỏng đúng những gì server làm (job-service của mock) để UI offline khớp với server sau khi sync.
 * Server vẫn là nơi quyết định cuối cùng: lệch → CONFLICT, client tải lại Job từ server.
 */
export function applyLocalAction(job: Job, input: LocalActionInput, otherJobs: readonly Job[]): Job {
  const next = nextJobStatus(job.status, input.action);
  if (!next) throw new LocalActionError(`Không thể ${input.action} Job đang ${job.status}`);
  if (input.action === 'PAUSE' && !input.reasonCode) throw new LocalActionError('Tạm dừng phải có lý do');
  if (next === 'RUNNING') {
    const running = otherJobs.find((j) => j.id !== job.id && j.machineId === job.machineId && j.status === 'RUNNING');
    if (running) throw new LocalActionError(`Máy ${job.machineId} đang chạy Job ${running.code}`);
  }

  const updated: Job = { ...job, status: next, updatedAt: input.timestamp };
  switch (input.action) {
    case 'START':
      updated.startTime = input.timestamp;
      updated.operatorId = input.operatorId;
      break;
    case 'PAUSE':
      updated.pauseReasonCode = input.reasonCode ?? null;
      break;
    case 'RESUME':
      updated.pauseReasonCode = null;
      break;
    case 'STOP':
      updated.endTime = input.timestamp;
      updated.pauseReasonCode = null;
      if (typeof input.actualQuantity === 'number') updated.actualQuantity = input.actualQuantity;
      break;
  }
  return updated;
}
