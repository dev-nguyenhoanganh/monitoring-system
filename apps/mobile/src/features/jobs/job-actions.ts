import { JOB_ACTIONS, nextJobStatus, type Job, type JobAction, type JobStatus } from '@factory-pulse/contracts';

/** Thao tác hợp lệ với Job ở trạng thái `status`, theo state machine dùng chung (contracts). */
export function availableActions(status: JobStatus): JobAction[] {
  return JOB_ACTIONS.filter((a) => nextJobStatus(status, a) !== null);
}

export const ACTION_LABEL: Record<JobAction, string> = {
  START: 'Bắt đầu',
  PAUSE: 'Tạm dừng',
  RESUME: 'Tiếp tục',
  STOP: 'Kết thúc',
};

/**
 * Nhãn + ký hiệu cho trạng thái Job. Ký hiệu đi kèm màu để phân biệt được cả khi
 * màn hình chói nắng hoặc người dùng mù màu (ROADMAP bài UX 4).
 */
export const STATUS_META: Record<JobStatus, { label: string; symbol: string; tone: string }> = {
  PENDING: { label: 'Chờ', symbol: '○', tone: 'neutral' },
  RUNNING: { label: 'Đang chạy', symbol: '▶', tone: 'success' },
  PAUSED: { label: 'Tạm dừng', symbol: '❚❚', tone: 'warning' },
  COMPLETED: { label: 'Hoàn thành', symbol: '✓', tone: 'done' },
};

export type JobFilter = 'ACTIVE' | 'PENDING' | 'COMPLETED';

export const JOB_FILTERS: { value: JobFilter; label: string }[] = [
  { value: 'ACTIVE', label: 'Đang làm' },
  { value: 'PENDING', label: 'Chờ làm' },
  { value: 'COMPLETED', label: 'Đã xong' },
];

export function matchesFilter(job: Job, filter: JobFilter): boolean {
  if (filter === 'ACTIVE') return job.status === 'RUNNING' || job.status === 'PAUSED';
  return job.status === filter;
}

/** Sắp xếp: đang chạy → tạm dừng → chờ → xong; cùng nhóm thì mới cập nhật lên trước. */
const ORDER: Record<JobStatus, number> = { RUNNING: 0, PAUSED: 1, PENDING: 2, COMPLETED: 3 };
export function sortJobs(jobs: Job[]): Job[] {
  return [...jobs].sort((a, b) => ORDER[a.status] - ORDER[b.status] || b.updatedAt.localeCompare(a.updatedAt));
}

export function progressPercent(job: Pick<Job, 'actualQuantity' | 'plannedQuantity'>): number {
  if (job.plannedQuantity <= 0) return 0;
  return Math.min(100, Math.round((job.actualQuantity / job.plannedQuantity) * 100));
}
