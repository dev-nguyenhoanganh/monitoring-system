import type { Job, Machine, Page } from '@factory-pulse/contracts';
import { describe, expect, it, vi } from 'vitest';
import type { Api } from '@/services/api';
import { resolveScan, targetUrl } from './resolve';

const page = <T>(items: T[]): Page<T> => ({ items, page: 1, size: items.length, total: items.length });

function fakeApi(machines: Partial<Machine>[] = []) {
  return {
    jobs: { get: vi.fn(async (id: string) => ({ id }) as Job) },
    machines: { list: vi.fn(async () => page(machines as Machine[])) },
  } as unknown as Pick<Api, 'jobs' | 'machines'>;
}

describe('resolveScan', () => {
  it('Job đã có trong danh sách → mở ngay, không gọi server', async () => {
    const api = fakeApi();
    const target = await resolveScan({ kind: 'JOB', code: 'JOB-001' }, api, () => ({ id: 'JOB-001' }));
    expect(target).toEqual({ page: 'job', id: 'JOB-001' });
    expect(api.jobs.get).not.toHaveBeenCalled();
    expect(targetUrl(target)).toBe('/pages/job-detail/job-detail?id=JOB-001');
  });

  it('Máy: chỉ nhận khi code khớp chính xác (tìm kiếm q là "chứa")', async () => {
    const api = fakeApi([{ id: 'MCH-0010', code: 'MCH-0010' }]);
    await expect(resolveScan({ kind: 'MACHINE', code: 'MCH-001' }, api, () => undefined)).rejects.toMatchObject({ status: 404 });
    const ok = fakeApi([{ id: 'MCH-0010', code: 'MCH-0010' }, { id: 'MCH-001', code: 'MCH-001' }]);
    await expect(resolveScan({ kind: 'MACHINE', code: 'MCH-001' }, ok, () => undefined)).resolves.toEqual({ page: 'machine', id: 'MCH-001' });
  });
});
