import type { JobAction, JobStatus } from '@factory-pulse/contracts';

export type TransitionResult = { ok: true; next: JobStatus } | { ok: false; reason: string };

/**
 * State machine của Job (FR-06):
 *   PENDING --START--> RUNNING --PAUSE--> PAUSED --RESUME--> RUNNING --STOP--> COMPLETED
 *   PAUSED --STOP--> COMPLETED
 */
const TRANSITIONS: Record<JobAction, { from: JobStatus[]; to: JobStatus }> = {
  START: { from: ['PENDING'], to: 'RUNNING' },
  PAUSE: { from: ['RUNNING'], to: 'PAUSED' },
  RESUME: { from: ['PAUSED'], to: 'RUNNING' },
  STOP: { from: ['RUNNING', 'PAUSED'], to: 'COMPLETED' },
};

export function transition(current: JobStatus, action: JobAction): TransitionResult {
  const rule = TRANSITIONS[action];
  if (rule.from.includes(current)) return { ok: true, next: rule.to };
  return { ok: false, reason: `Không thể ${action} khi Job đang ${current}` };
}
