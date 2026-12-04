import { nextJobStatus, type JobAction, type JobStatus } from '@factory-pulse/contracts';

export type TransitionResult = { ok: true; next: JobStatus } | { ok: false; reason: string };

/** Áp state machine FR-06 (định nghĩa ở `@factory-pulse/contracts`, `JOB_TRANSITIONS`) và kèm lý do khi bị từ chối. */
export function transition(current: JobStatus, action: JobAction): TransitionResult {
  const next = nextJobStatus(current, action);
  if (next) return { ok: true, next };
  return { ok: false, reason: `Không thể ${action} khi Job đang ${current}` };
}
