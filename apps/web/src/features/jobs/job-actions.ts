import type { Job, JobAction, JobActionRequest, JobListQuery, JobStatus } from '@factory-pulse/contracts';
import type { LocationQuery, LocationQueryRaw } from 'vue-router';

export const JOB_STATUSES: readonly JobStatus[] = ['PENDING', 'RUNNING', 'PAUSED', 'COMPLETED'];
export const JOB_ACTIONS: readonly JobAction[] = ['START', 'PAUSE', 'RESUME', 'STOP'];

export const JOB_STATUS_META: Record<JobStatus, { label: string; color: string }> = {
  PENDING: { label: 'Chờ chạy', color: '#7b8794' },
  RUNNING: { label: 'Đang chạy', color: '#1f9d55' },
  PAUSED: { label: 'Tạm dừng', color: '#c76b00' },
  COMPLETED: { label: 'Hoàn thành', color: '#2463a6' },
};

export const JOB_ACTION_LABELS: Record<JobAction, string> = {
  START: 'Bắt đầu',
  PAUSE: 'Tạm dừng',
  RESUME: 'Tiếp tục',
  STOP: 'Kết thúc',
};

/**
 * State machine Job (FR-06), mirror `mock-server/src/domain/job-state.ts`:
 *   PENDING --START--> RUNNING --PAUSE--> PAUSED --RESUME--> RUNNING --STOP--> COMPLETED
 *   PAUSED --STOP--> COMPLETED
 * Server vẫn là nơi kiểm tra cuối cùng (ví dụ "máy đã có Job RUNNING khác" chỉ server biết).
 */
const ALLOWED_FROM: Record<JobAction, readonly JobStatus[]> = {
  START: ['PENDING'],
  PAUSE: ['RUNNING'],
  RESUME: ['PAUSED'],
  STOP: ['RUNNING', 'PAUSED'],
};

export function canApplyJobAction(status: JobStatus, action: JobAction): boolean {
  return ALLOWED_FROM[action].includes(status);
}

export function allowedJobActions(status: JobStatus): JobAction[] {
  return JOB_ACTIONS.filter((a) => canApplyJobAction(status, a));
}

/** UUID v4. `crypto.randomUUID` chỉ có trong secure context (https/localhost) → fallback khi mở qua IP LAN. */
export function newEventId(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (typeof c?.randomUUID === 'function') return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (typeof c?.getRandomValues === 'function') c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Body cho POST /jobs/{id}/<action>. Mỗi lần bấm sinh eventId mới; nếu muốn retry an toàn cùng một thao tác
 * thì caller giữ lại body cũ (server idempotent theo eventId).
 */
export function buildJobActionRequest(
  action: JobAction,
  opts: { reasonCode?: string; now?: Date; eventId?: string } = {},
): JobActionRequest {
  const reasonCode = opts.reasonCode?.trim();
  if (action === 'PAUSE' && !reasonCode) throw new Error('Pause phải có lý do (reasonCode)');
  return {
    eventId: opts.eventId ?? newEventId(),
    timestamp: (opts.now ?? new Date()).toISOString(),
    ...(action === 'PAUSE' ? { reasonCode } : {}),
  };
}

export function jobProgress(job: Pick<Job, 'actualQuantity' | 'plannedQuantity'>): number {
  return job.plannedQuantity > 0 ? Math.min(100, Math.round((job.actualQuantity / job.plannedQuantity) * 100)) : 0;
}

// ---------- filter ↔ URL ----------
export const JOB_PAGE_SIZES = [10, 20, 50] as const;
const DEFAULT_SIZE = 20;

export interface JobFilters {
  status: JobStatus | '';
  machineId: string;
  mine: boolean;
  page: number;
  size: number;
}

const first = (v: LocationQuery[string] | undefined): string => (Array.isArray(v) ? (v[0] ?? '') : (v ?? '')).trim();

export function parseJobFilters(query: LocationQuery): JobFilters {
  const status = first(query.status) as JobStatus;
  const page = Number.parseInt(first(query.page), 10);
  const size = Number.parseInt(first(query.size), 10);
  return {
    status: JOB_STATUSES.includes(status) ? status : '',
    machineId: first(query.machineId),
    mine: first(query.mine) === 'true',
    page: Number.isFinite(page) && page > 0 ? page : 1,
    size: (JOB_PAGE_SIZES as readonly number[]).includes(size) ? size : DEFAULT_SIZE,
  };
}

/** `extra` giữ các query khác (ví dụ `id` của Job đang mở). */
export function jobFiltersToQuery(f: JobFilters, extra: LocationQueryRaw = {}): LocationQueryRaw {
  const out: LocationQueryRaw = { ...extra };
  if (f.status) out.status = f.status;
  if (f.machineId) out.machineId = f.machineId;
  if (f.mine) out.mine = 'true';
  if (f.page !== 1) out.page = String(f.page);
  if (f.size !== DEFAULT_SIZE) out.size = String(f.size);
  return out;
}

export function jobFiltersToApi(f: JobFilters): JobListQuery {
  return {
    page: f.page,
    size: f.size,
    ...(f.status ? { status: f.status } : {}),
    ...(f.machineId ? { machineId: f.machineId } : {}),
    ...(f.mine ? { mine: true } : {}),
  };
}

/** `mine` không kiểm được ở client nếu không biết user → chỉ so status/machine. */
export function jobMatches(job: Job, f: Pick<JobFilters, 'status' | 'machineId'>): boolean {
  return (!f.status || job.status === f.status) && (!f.machineId || job.machineId === f.machineId);
}
