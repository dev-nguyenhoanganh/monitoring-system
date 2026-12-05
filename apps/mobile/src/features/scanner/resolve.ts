import type { Api } from '@/services/api';
import { AppError } from '@/services/errors';
import type { ScanResult } from './parse';

export type ScanTarget = { page: 'job'; id: string } | { page: 'machine'; id: string };

/**
 * Từ mã đã parse → màn hình cần mở (FR-07 "Validate machine/Job code", "Navigate to Job Detail").
 * Server quyết định mã có tồn tại và có thuộc phạm vi Operator hay không (404 nếu không).
 */
export async function resolveScan(
  result: Exclude<ScanResult, { kind: 'INVALID' }>,
  api: Pick<Api, 'jobs' | 'machines'>,
  findJobByCode: (code: string) => { id: string } | undefined,
): Promise<ScanTarget> {
  if (result.kind === 'JOB') {
    const known = findJobByCode(result.code);
    if (known) return { page: 'job', id: known.id };
    // Chưa có trong danh sách đã tải: hỏi server. Mock dùng code làm id; backend thật nên có tìm theo code.
    const job = await api.jobs.get(result.code);
    return { page: 'job', id: job.id };
  }
  const page = await api.machines.list(result.code);
  const machine = page.items.find((m) => m.code.toUpperCase() === result.code);
  if (!machine) {
    throw new AppError({ code: 'NOT_FOUND', message: `Máy ${result.code} không tồn tại hoặc không được giao cho bạn`, status: 404 });
  }
  return { page: 'machine', id: machine.id };
}

export function targetUrl(target: ScanTarget): string {
  return target.page === 'job'
    ? `/pages/job-detail/job-detail?id=${encodeURIComponent(target.id)}`
    : `/pages/machine/machine?id=${encodeURIComponent(target.id)}`;
}
