import type { AndonAlert, Job } from '@factory-pulse/contracts';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '@/services/errors';
import { upsertIntoPage } from '@/utils/page-upsert';
import { useAndonStore } from './andon';
import { useJobsStore } from './jobs';

const andonApi = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), acknowledge: vi.fn(), resolve: vi.fn() }));
const jobsApi = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), action: vi.fn(), downtimeReasons: vi.fn() }));
vi.mock('@/services/api/andon', () => ({ andonApi }));
vi.mock('@/services/api/jobs', () => ({ jobsApi }));

const alert = (id: string, patch: Partial<AndonAlert> = {}): AndonAlert => ({
  id,
  factoryId: 'FAC-001',
  machineId: 'MCH-001',
  type: 'MACHINE_STOPPED',
  severity: 'WARNING',
  status: 'OPEN',
  message: 'm',
  createdAt: '2026-12-04T08:00:00Z',
  acknowledgedAt: null,
  acknowledgedBy: null,
  resolvedAt: null,
  resolvedBy: null,
  resolutionNote: null,
  ...patch,
});

const job = (id: string, patch: Partial<Job> = {}): Job => ({
  id,
  code: id,
  machineId: 'MCH-001',
  operatorId: null,
  productCode: 'P',
  plannedQuantity: 100,
  actualQuantity: 0,
  status: 'PENDING',
  startTime: null,
  endTime: null,
  pauseReasonCode: null,
  updatedAt: '2026-12-04T08:00:00Z',
  ...patch,
});

describe('upsertIntoPage', () => {
  const page = { items: [{ id: 'a' }, { id: 'b' }], total: 5 };

  it('thay tại chỗ, bỏ khi hết khớp filter, chèn đầu khi được phép', () => {
    expect(upsertIntoPage(page, { id: 'b' }, { matches: true, prependIfNew: true, size: 2 }).items).toEqual([{ id: 'a' }, { id: 'b' }]);
    expect(upsertIntoPage(page, { id: 'a' }, { matches: false, prependIfNew: true, size: 2 })).toEqual({ items: [{ id: 'b' }], total: 4 });
    expect(upsertIntoPage(page, { id: 'c' }, { matches: true, prependIfNew: true, size: 2 })).toEqual({
      items: [{ id: 'c' }, { id: 'a' }],
      total: 6,
    });
    expect(upsertIntoPage(page, { id: 'c' }, { matches: true, prependIfNew: false, size: 2 })).toBe(page);
    expect(upsertIntoPage(page, { id: 'c' }, { matches: false, prependIfNew: true, size: 2 })).toBe(page);
  });
});

describe('andon store', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(andonApi).forEach((f) => f.mockReset());
  });

  it('upsertAlert cập nhật row, drawer và badge OPEN', async () => {
    andonApi.list.mockResolvedValue({ items: [alert('A1'), alert('A2')], page: 1, size: 20, total: 2 });
    const store = useAndonStore();
    await store.reload();
    store.openCount = 2;
    store.open(store.items[0]!);

    store.upsertAlert(alert('A1', { status: 'ACKNOWLEDGED', acknowledgedBy: 'USER-002' }));
    expect(store.items[0]!.status).toBe('ACKNOWLEDGED');
    expect(store.current?.acknowledgedBy).toBe('USER-002');
    expect(store.openCount).toBe(1);

    store.upsertAlert(alert('A9', { severity: 'CRITICAL' })); // alert mới (WS CREATED)
    expect(store.items.map((a) => a.id)).toEqual(['A9', 'A1', 'A2']);
    expect(store.total).toBe(3);
    expect(store.openCount).toBe(2);
  });

  it('đang lọc OPEN: alert được acknowledge thì rời khỏi list', async () => {
    andonApi.list.mockResolvedValue({ items: [alert('A1')], page: 1, size: 20, total: 1 });
    const store = useAndonStore();
    await store.setFilters({ status: 'OPEN', severity: '', page: 1, size: 20 });
    andonApi.acknowledge.mockResolvedValue(alert('A1', { status: 'ACKNOWLEDGED' }));
    await store.acknowledge('A1');
    expect(store.items).toEqual([]);
    expect(store.total).toBe(0);
    expect(store.pending).toEqual({});
  });

  it('409 → tải lại alert rồi ném lỗi; chặn double-submit', async () => {
    andonApi.list.mockResolvedValue({ items: [alert('A1')], page: 1, size: 20, total: 1 });
    const store = useAndonStore();
    await store.reload();
    let release!: () => void;
    andonApi.acknowledge.mockReturnValue(
      new Promise((_, reject) => {
        release = () => reject(new AppError({ code: 'INVALID_STATE_TRANSITION', message: 'Cảnh báo đang RESOLVED', status: 409 }));
      }),
    );
    andonApi.get.mockResolvedValue(alert('A1', { status: 'RESOLVED' }));
    const first = store.acknowledge('A1');
    expect(await store.acknowledge('A1')).toBeNull();
    release();
    await expect(first).rejects.toMatchObject({ status: 409 });
    expect(andonApi.acknowledge).toHaveBeenCalledTimes(1);
    expect(store.items[0]!.status).toBe('RESOLVED');
  });

  it('poll reload về muộn không ghi đè alert vừa acknowledge', async () => {
    const store = useAndonStore();
    andonApi.list.mockResolvedValueOnce({ items: [alert('A1')], page: 1, size: 20, total: 1 });
    await store.reload();
    store.openCount = 1;
    let respond!: () => void;
    andonApi.list.mockReturnValueOnce(
      new Promise((r) => {
        respond = () => r({ items: [alert('A1')], page: 1, size: 20, total: 1 }); // snapshot cũ: vẫn OPEN
      }),
    );
    const poll = store.reload({ silent: true });
    andonApi.acknowledge.mockResolvedValue(alert('A1', { status: 'ACKNOWLEDGED' }));
    await store.acknowledge('A1');
    respond();
    await poll;
    expect(store.items[0]!.status).toBe('ACKNOWLEDGED');
    expect(store.openCount).toBe(0);
    store.upsertAlert(alert('A1', { status: 'RESOLVED' })); // knownStatus không bị snapshot cũ làm sai
    expect(store.openCount).toBe(0);
  });
});

describe('jobs store', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.values(jobsApi).forEach((f) => f.mockReset());
  });

  it('runAction gửi body có eventId, cập nhật list + drawer', async () => {
    jobsApi.list.mockResolvedValue({ items: [job('J1')], page: 1, size: 20, total: 1 });
    jobsApi.get.mockResolvedValue(job('J1'));
    const store = useJobsStore();
    await store.reload();
    await store.openById('J1');
    jobsApi.action.mockResolvedValue(job('J1', { status: 'RUNNING' }));

    await store.runAction('J1', 'START');
    const [id, action, body] = jobsApi.action.mock.calls[0]!;
    expect([id, action]).toEqual(['J1', 'START']);
    expect(body).toMatchObject({ eventId: expect.any(String), timestamp: expect.any(String) });
    expect(store.items[0]!.status).toBe('RUNNING');
    expect(store.current?.status).toBe('RUNNING');
  });

  it('409 → reload Job để hiện trạng thái server', async () => {
    jobsApi.list.mockResolvedValue({ items: [job('J1')], page: 1, size: 20, total: 1 });
    const store = useJobsStore();
    await store.reload();
    jobsApi.action.mockRejectedValue(new AppError({ code: 'CONFLICT', message: 'Máy MCH-001 đang chạy Job JOB-011', status: 409 }));
    jobsApi.get.mockResolvedValue(job('J1', { status: 'COMPLETED' }));
    await expect(store.runAction('J1', 'START')).rejects.toThrow(/đang chạy/);
    expect(store.items[0]!.status).toBe('COMPLETED');
    expect(store.pending).toEqual({});
  });

  it('upsertJob bỏ Job khỏi list khi không còn khớp filter status', async () => {
    jobsApi.list.mockResolvedValue({ items: [job('J1', { status: 'RUNNING' })], page: 1, size: 20, total: 1 });
    const store = useJobsStore();
    await store.setFilters({ status: 'RUNNING', machineId: '', mine: false, page: 1, size: 20 });
    store.upsertJob(job('J1', { status: 'PAUSED' }));
    expect(store.items).toEqual([]);
  });
  it('poll reload về muộn không ghi đè Job vừa START', async () => {
    const store = useJobsStore();
    jobsApi.list.mockResolvedValueOnce({ items: [job('J1')], page: 1, size: 20, total: 1 });
    await store.reload();
    let respond!: () => void;
    jobsApi.list.mockReturnValueOnce(
      new Promise((r) => {
        respond = () => r({ items: [job('J1')], page: 1, size: 20, total: 1 });
      }),
    );
    const poll = store.reload({ silent: true });
    jobsApi.action.mockResolvedValue(job('J1', { status: 'RUNNING', updatedAt: '2026-12-04T08:02:00Z' }));
    await store.runAction('J1', 'START');
    respond();
    await poll;
    expect(store.items[0]!.status).toBe('RUNNING');
    expect(store.loading).toBe(false);
  });
  it('bỏ qua bản Job cũ hơn (GET chậm về sau action)', async () => {
    const store = useJobsStore();
    jobsApi.list.mockResolvedValueOnce({ items: [job('J1')], page: 1, size: 20, total: 1 });
    await store.reload();
    store.upsertJob(job('J1', { status: 'RUNNING', updatedAt: '2026-12-04T08:05:00Z' }));
    store.upsertJob(job('J1', { status: 'PENDING', updatedAt: '2026-12-04T08:01:00Z' }));
    expect(store.items[0]!.status).toBe('RUNNING');
  });
  it('andon: bỏ qua bản cũ hơn và không đè snapshot server mới hơn', async () => {
    const store = useAndonStore();
    andonApi.list.mockResolvedValueOnce({ items: [alert('A1')], page: 1, size: 20, total: 1 });
    await store.reload();
    let respond!: () => void;
    andonApi.list.mockReturnValueOnce(
      new Promise((r) => {
        respond = () => r({ items: [alert('A1', { status: 'RESOLVED' })], page: 1, size: 20, total: 1 });
      }),
    );
    const poll = store.reload({ silent: true });
    store.upsertAlert(alert('A1', { status: 'ACKNOWLEDGED' }));
    respond();
    await poll;
    expect(store.items[0]!.status).toBe('RESOLVED');
    store.upsertAlert(alert('A1', { status: 'ACKNOWLEDGED' })); // GET 409 về muộn
    expect(store.items[0]!.status).toBe('RESOLVED');
  });
});
