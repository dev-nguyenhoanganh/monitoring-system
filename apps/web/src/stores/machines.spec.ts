import type { Machine, Page } from '@factory-pulse/contracts';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isReactive } from 'vue';
import { useMachineStore } from './machines';

const { list } = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock('@/services/api/machines', () => ({ machinesApi: { list } }));

function machine(id: string, sequence: number, status: Machine['status'] = 'RUNNING'): Machine {
  return {
    id,
    code: id,
    name: `Máy ${id}`,
    factoryId: 'FAC-001',
    lineId: 'LINE-01',
    location: 'A',
    type: 'CNC',
    status,
    currentJobId: null,
    updatedAt: '2026-12-04T00:00:00Z',
    latestTelemetry: {
      eventId: `e-${id}-${sequence}`,
      factoryId: 'FAC-001',
      machineId: id,
      timestamp: '2026-12-04T00:00:00Z',
      sequence,
      status,
      temperature: 50,
      speed: 1000,
      productionCount: 100,
      defectCount: 1,
    },
  };
}

const page = (items: Machine[]): Page<Machine> => ({ items, page: 1, size: 200, total: items.length });
const tm = (id: string, sequence: number, status: Machine['status'] = 'RUNNING') => machine(id, sequence, status).latestTelemetry!;

describe('machine store', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    list.mockReset();
  });

  it('loadSnapshot tạo entry shallowReactive riêng cho từng máy', async () => {
    list.mockResolvedValue(page([machine('M1', 10), machine('M2', 3)]));
    const store = useMachineStore();
    await store.loadSnapshot();
    expect(list).toHaveBeenCalledWith({ size: 200 });
    expect(store.ids).toEqual(['M1', 'M2']);
    expect(isReactive(store.get('M1'))).toBe(true);
    expect(store.get('M1')!.sequence).toBe(10);
  });

  it('áp dụng telemetry mới, bỏ telemetry cũ hơn state', async () => {
    list.mockResolvedValue(page([machine('M1', 10)]));
    const store = useMachineStore();
    await store.loadSnapshot();

    expect(store.applyTelemetry({ ...tm('M1', 11, 'IDLE'), temperature: 77 })).toBe(true);
    expect(store.get('M1')).toMatchObject({ status: 'IDLE', sequence: 11 });
    expect(store.get('M1')!.latestTelemetry!.temperature).toBe(77);

    expect(store.applyTelemetry({ ...tm('M1', 9), temperature: 1 })).toBe(false);
    expect(store.get('M1')!.latestTelemetry!.temperature).toBe(77);
    expect(store.applyTelemetry(tm('UNKNOWN', 1))).toBe(false);
  });

  it('status change: cùng sequence được nhận, cũ hơn bị bỏ', async () => {
    list.mockResolvedValue(page([machine('M1', 10)]));
    const store = useMachineStore();
    await store.loadSnapshot();
    const change = { machineId: 'M1', factoryId: 'FAC-001', previousStatus: 'RUNNING' as const, sequence: 10, changedAt: '2026-12-04T00:01:00Z' };
    expect(store.applyStatusChange({ ...change, status: 'STOPPED' })).toBe(true);
    expect(store.get('M1')!.status).toBe('STOPPED');
    expect(store.applyStatusChange({ ...change, status: 'IDLE', sequence: 8 })).toBe(false);
    expect(store.get('M1')!.status).toBe('STOPPED');
  });

  it('delta đến trong lúc tải snapshot được phát lại sau snapshot (delta cũ hơn snapshot bị bỏ)', async () => {
    let resolve!: (p: Page<Machine>) => void;
    list.mockReturnValue(new Promise((r) => (resolve = r)));
    const store = useMachineStore();
    const loading = store.loadSnapshot();

    store.applyTelemetry({ ...tm('M1', 12), temperature: 88 }); // mới hơn snapshot
    store.applyTelemetry({ ...tm('M1', 8), temperature: 11 }); // cũ hơn snapshot
    resolve(page([machine('M1', 10)]));
    await loading;

    expect(store.get('M1')).toMatchObject({ sequence: 12 });
    expect(store.get('M1')!.latestTelemetry!.temperature).toBe(88);
  });

  it('snapshot sau reconnect ghi đè cả khi sequence nhỏ hơn (server restart) và giữ nguyên object', async () => {
    list.mockResolvedValueOnce(page([machine('M1', 500)]));
    const store = useMachineStore();
    await store.loadSnapshot();
    const entry = store.get('M1');

    list.mockResolvedValueOnce(page([machine('M1', 2, 'OFFLINE')]));
    await store.loadSnapshot();
    expect(store.get('M1')).toBe(entry);
    expect(entry).toMatchObject({ sequence: 2, status: 'OFFLINE' });
  });

  it('loadSnapshot single-flight: gọi đồng thời chỉ một request', async () => {
    list.mockResolvedValue(page([machine('M1', 1)]));
    const store = useMachineStore();
    await Promise.all([store.loadSnapshot(), store.loadSnapshot()]);
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('snapshot lỗi vẫn áp dụng delta đã giữ và ghi nhận error', async () => {
    list.mockResolvedValueOnce(page([machine('M1', 1)]));
    const store = useMachineStore();
    await store.loadSnapshot();
    let reject!: (e: unknown) => void;
    list.mockReturnValueOnce(new Promise((_, r) => (reject = r)));
    const loading = store.loadSnapshot();
    store.applyTelemetry(tm('M1', 2));
    reject(new Error('network'));
    await loading;
    expect(store.get('M1')!.sequence).toBe(2);
    expect(store.error).not.toBeNull();
  });
});
