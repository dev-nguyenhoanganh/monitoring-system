import type { Job, SyncBatchRequest, SyncBatchResponse, SyncEventResult } from '@factory-pulse/contracts';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '@/services/errors';
import { backoffMs } from './backoff';
import { KvLocalStore } from './kv-store';
import { LocalActionError } from './local-apply';
import { SyncEngine, isTransientStatus, mergeServerJobs, type SyncEngineDeps } from './sync-engine';

const job = (id: string, status: Job['status'] = 'PENDING', machineId = 'MCH-001'): Job => ({
  id, code: id, machineId, operatorId: null, productCode: 'P', plannedQuantity: 10, actualQuantity: 0,
  status, startTime: null, endTime: null, pauseReasonCode: null, updatedAt: '2026-12-05T00:00:00Z',
});

function setup(send: (req: SyncBatchRequest) => Promise<SyncBatchResponse> | SyncBatchResponse, over: Partial<SyncEngineDeps> = {}) {
  let doc: string | null = null;
  const store = new KvLocalStore({ read: () => doc, write: (v) => (doc = v) });
  let n = 0;
  let clock = 1_000_000;
  const sendBatch = vi.fn(async (req: SyncBatchRequest) => send(req));
  const engine = new SyncEngine({
    store,
    sendBatch,
    fetchJob: async (id) => job(id, 'COMPLETED'),
    deviceId: () => 'DEV',
    operatorId: () => 'USER-003',
    isOnline: () => true,
    newId: () => `e${++n}`,
    now: () => clock,
    backoff: () => 5000,
    schedule: () => () => undefined,
    ...over,
  });
  return { store, engine, sendBatch, tick: (ms: number) => (clock += ms) };
}

const ok = (req: SyncBatchRequest): SyncBatchResponse => ({
  results: req.events.map((e): SyncEventResult => ({ eventId: e.eventId, status: 'SYNCED', duplicate: false })),
  serverTime: '2026-12-05T00:00:00Z',
});

describe('SyncEngine.enqueue', () => {
  it('validate local trước khi ghi: sai trạng thái, Pause thiếu lý do, máy đã có Job RUNNING', async () => {
    const { store, engine } = setup(ok, { isOnline: () => false });
    await store.saveJobs([job('J1'), job('J2', 'RUNNING'), job('J3', 'PAUSED')]);
    await expect(engine.enqueue('J1', 'PAUSE')).rejects.toBeInstanceOf(LocalActionError);
    await expect(engine.enqueue('J2', 'PAUSE')).rejects.toThrow('lý do');
    await expect(engine.enqueue('J1', 'START')).rejects.toThrow('đang chạy Job J2');
    await expect(engine.enqueue('J3', 'RESUME')).rejects.toThrow('đang chạy Job J2');
    expect(await store.listQueue()).toHaveLength(0);
  });

  it('sequence tăng dần theo từng Job; Job local đổi ngay (optimistic)', async () => {
    const { store, engine } = setup(ok, { isOnline: () => false });
    await store.saveJobs([job('J1'), job('J2', 'PENDING', 'MCH-002')]);
    await engine.enqueue('J1', 'START');
    await engine.enqueue('J2', 'START');
    const paused = await engine.enqueue('J1', 'PAUSE', { reasonCode: 'BREAK' });
    expect(paused).toMatchObject({ status: 'PAUSED', pauseReasonCode: 'BREAK', operatorId: 'USER-003' });
    expect((await store.listQueue()).map((i) => `${i.jobId}#${i.sequence}`)).toEqual(['J1#1', 'J1#2', 'J2#1']);
  });

  it('enqueue gọi chồng nhau (bấm 2 lần) vẫn cấp sequence khác nhau', async () => {
    const { store, engine } = setup(ok, { isOnline: () => false });
    await store.saveJobs([job('J1', 'RUNNING')]);
    const results = await Promise.allSettled([engine.enqueue('J1', 'PAUSE', { reasonCode: 'BREAK' }), engine.enqueue('J1', 'STOP')]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled']);
    expect((await store.listQueue()).map((i) => `${i.eventType}#${i.sequence}`)).toEqual(['PAUSE#1', 'STOP#2']);
  });

  it('ghi event lỗi không tạo lỗ sequence; ghi bộ đếm lỗi không làm dùng lại sequence', async () => {
    const { store, engine } = setup(ok, { isOnline: () => false });
    await store.saveJobs([job('J1', 'RUNNING')]);
    const recordAction = store.recordAction.bind(store);
    store.recordAction = async () => {
      throw new Error('disk full');
    };
    await expect(engine.enqueue('J1', 'PAUSE', { reasonCode: 'BREAK' })).rejects.toThrow('disk full');
    store.recordAction = recordAction;
    const setMeta = store.setMeta.bind(store);
    store.setMeta = async () => {
      throw new Error('disk full');
    };
    await engine.enqueue('J1', 'PAUSE', { reasonCode: 'BREAK' });
    store.setMeta = setMeta;
    await engine.enqueue('J1', 'RESUME');
    expect((await store.listQueue()).map((i) => i.sequence)).toEqual([1, 2]);
  });

  it('seedSequences lấy max(local, server) để không dùng lại sequence server đã thấy', async () => {
    const { store, engine } = setup(ok, { isOnline: () => false });
    await store.saveJobs([job('J1')]);
    await engine.seedSequences({ J1: 7 });
    await engine.enqueue('J1', 'START');
    expect((await store.listQueue())[0]!.sequence).toBe(8);
  });
});

describe('SyncEngine.syncNow', () => {
  it('lỗi mạng → FAILED retryable có hẹn giờ; chưa tới giờ thì cả stream chờ; tới giờ thì gửi lại', async () => {
    let down = true;
    const { store, engine, sendBatch, tick } = setup((req) => {
      if (down) throw new AppError({ code: 'INTERNAL_ERROR', message: 'offline', status: 0 });
      return ok(req);
    });
    await store.saveJobs([job('J1')]);
    await engine.enqueue('J1', 'START');
    await engine.syncNow();
    await engine.enqueue('J1', 'PAUSE', { reasonCode: 'BREAK' });
    await engine.syncNow();

    const [first, second] = await store.listQueue();
    expect(first).toMatchObject({ syncStatus: 'FAILED', retryable: true, attempts: 1, lastError: 'offline' });
    expect(first!.nextRetryAt).toBeGreaterThan(0);
    // Event #2 KHÔNG được gửi một mình khi #1 còn chờ backoff (server sẽ báo thiếu sequence).
    expect(second).toMatchObject({ syncStatus: 'PENDING' });

    down = false;
    sendBatch.mockClear();
    tick(5000);
    const report = await engine.syncNow();
    expect(report).toMatchObject({ sent: 2, synced: 2 });
    expect(sendBatch.mock.calls[0]![0].events.map((e) => e.sequence)).toEqual([1, 2]);
  });

  it('401 (hết phiên) → trả về PENDING, không tính là lỗi của event', async () => {
    const { store, engine } = setup(() => {
      throw new AppError({ code: 'UNAUTHENTICATED', message: 'x', status: 401 });
    });
    await store.saveJobs([job('J1')]);
    await engine.enqueue('J1', 'START');
    await engine.syncNow();
    expect((await store.listQueue())[0]).toMatchObject({ syncStatus: 'PENDING', attempts: 0 });
  });

  it('kết quả từng event: SYNCED / CONFLICT / FAILED không retry; FAILED không retry chặn các event sau', async () => {
    let online = false; // ghi offline trước để cả 3 event đi chung một batch
    const { store, engine } = setup((req) => ({
      serverTime: '2026-12-05T00:00:00Z',
      results: req.events.map((e): SyncEventResult => {
        if (e.jobId === 'J2') return { eventId: e.eventId, status: 'CONFLICT', reason: 'đã xong', serverJobStatus: 'COMPLETED' };
        if (e.jobId === 'J3') return { eventId: e.eventId, status: 'FAILED', reason: 'sai quyền', retryable: false };
        return { eventId: e.eventId, status: 'SYNCED', duplicate: false };
      }),
    }), { isOnline: () => online });
    await store.saveJobs([job('J1'), job('J2', 'PENDING', 'MCH-002'), job('J3', 'PENDING', 'MCH-003')]);
    for (const id of ['J1', 'J2', 'J3']) await engine.enqueue(id, 'START');
    online = true;
    const report = await engine.syncNow();
    expect(report).toMatchObject({ synced: 1, conflicts: 1, failed: 1 });
    expect(await engine.counts()).toMatchObject({ SYNCED: 1, CONFLICT: 1, FAILED: 1 });
    expect((await store.getJob('J2'))?.status).toBe('COMPLETED'); // tải lại từ server khi CONFLICT

    // Event sau một FAILED không retry trong cùng stream không được gửi.
    await engine.enqueue('J3', 'PAUSE', { reasonCode: 'BREAK' });
    const again = await engine.syncNow();
    expect(again.skipped).toBe('empty');
  });

  it('lỗi bất ngờ sau khi gửi (ghi storage hỏng) không để event kẹt ở SYNCING', async () => {
    let online = false;
    const { store, engine } = setup(ok, { isOnline: () => online });
    await store.saveJobs([job('J1')]);
    await engine.enqueue('J1', 'START');
    // Server đã xử lý xong nhưng ghi kết quả SYNCED xuống máy thì lỗi.
    const updateQueue = store.updateQueue.bind(store);
    store.updateQueue = async (patches) => {
      if (patches.some((p) => p.syncStatus === 'SYNCED')) throw new Error('disk full');
      return updateQueue(patches);
    };
    online = true;
    await engine.syncNow();
    expect((await store.listQueue())[0]).toMatchObject({ syncStatus: 'FAILED', retryable: true, lastError: 'disk full' });
  });

  it('dọn outbox không làm dùng lại sequence khi lần ghi bộ đếm trước bị lỗi', async () => {
    let online = false;
    const { store, engine } = setup(ok, { isOnline: () => online, keepSynced: 0 });
    await store.saveJobs([job('J1')]);
    const setMeta = store.setMeta.bind(store);
    store.setMeta = async (k, v) => {
      if (k === 'sequenceByJob') throw new Error('disk full');
      return setMeta(k, v);
    };
    await engine.enqueue('J1', 'START'); // bộ đếm không ghi được
    store.setMeta = setMeta;
    online = true;
    await engine.syncNow(); // SYNCED rồi bị dọn (keepSynced = 0)
    expect(await store.listQueue()).toHaveLength(0);
    online = false;
    await engine.enqueue('J1', 'PAUSE', { reasonCode: 'BREAK' });
    expect((await store.listQueue())[0]!.sequence).toBe(2);
  });

  it('chỉ giữ N event SYNCED mới nhất', async () => {
    let online = false;
    const { store, engine, tick } = setup(ok, { isOnline: () => online, keepSynced: 2 });
    await store.saveJobs([job('J1'), job('J2', 'PENDING', 'MCH-002'), job('J3', 'PENDING', 'MCH-003')]);
    for (const id of ['J1', 'J2', 'J3']) {
      await engine.enqueue(id, 'START');
      tick(1000);
    }
    online = true;
    await engine.syncNow();
    expect((await store.listQueue()).map((i) => i.jobId)).toEqual(['J2', 'J3']);
  });

  it('không gửi event của operator khác (PDA dùng chung theo ca)', async () => {
    let user = 'USER-003';
    let online = false;
    const { store, engine, sendBatch } = setup(ok, { operatorId: () => user, isOnline: () => online });
    await store.saveJobs([job('J1')]);
    await engine.enqueue('J1', 'START');
    user = 'USER-999';
    online = true;
    expect(await engine.syncNow()).toMatchObject({ skipped: 'empty' });
    expect(sendBatch).not.toHaveBeenCalled();
    user = 'USER-003';
    expect(await engine.syncNow()).toMatchObject({ synced: 1 });
  });

  it('migrate bộ đếm sequence của bản cũ khi khởi động', async () => {
    const { store, engine } = setup(ok, { isOnline: () => false, legacySequences: () => ({ J1: 4 }) });
    await engine.start();
    await store.saveJobs([job('J1')]);
    await engine.enqueue('J1', 'START');
    expect((await store.listQueue())[0]!.sequence).toBe(5);
  });

  it('resumeOnline (có mạng lại) gửi ngay event lỗi mạng, không đợi hết backoff; lỗi dữ liệu vẫn chờ', async () => {
    let down = true;
    const { store, engine } = setup((req) => {
      if (down) throw new AppError({ code: 'INTERNAL_ERROR', message: 'offline', status: 0 });
      return {
        serverTime: 'x',
        results: req.events.map((e): SyncEventResult =>
          e.jobId === 'J2' ? { eventId: e.eventId, status: 'FAILED', reason: 'bad', retryable: false } : { eventId: e.eventId, status: 'SYNCED', duplicate: false },
        ),
      };
    });
    await store.saveJobs([job('J1'), job('J2', 'PENDING', 'MCH-002')]);
    await engine.enqueue('J1', 'START');
    await engine.syncNow();
    expect((await store.listQueue())[0]).toMatchObject({ syncStatus: 'FAILED', retryable: true });

    down = false;
    expect(await engine.syncNow()).toMatchObject({ sent: 0 }); // chưa tới giờ retry
    expect(await engine.resumeOnline()).toMatchObject({ sent: 1, synced: 1 });

    await engine.enqueue('J2', 'START');
    await engine.syncNow();
    expect(await engine.resumeOnline()).toMatchObject({ sent: 0 }); // FAILED không retryable chờ người dùng
  });

  it('lỗi đọc outbox khi hẹn retry không thành unhandled rejection', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { store, engine } = setup(() => {
      throw new AppError({ code: 'INTERNAL_ERROR', message: 'offline', status: 0 });
    });
    await store.saveJobs([job('J1')]);
    await engine.enqueue('J1', 'START');
    const original = store.listQueue.bind(store);
    let calls = 0;
    vi.spyOn(store, 'listQueue').mockImplementation(async () => {
      // Lượt đọc sau khi gửi lỗi (để hẹn retry) hỏng.
      if (++calls > 2) throw new Error('disk');
      return original();
    });
    await engine.syncNow();
    await new Promise((r) => setTimeout(r, 0));
    expect(warn).toHaveBeenCalledWith('[sync] cannot schedule retry', expect.any(Error));
    warn.mockRestore();
  });

  it('retryFailed đưa FAILED về PENDING và gửi lại', async () => {
    let fail = true;
    const { store, engine } = setup((req) =>
      fail
        ? { serverTime: 'x', results: req.events.map((e): SyncEventResult => ({ eventId: e.eventId, status: 'FAILED', reason: 'x', retryable: false })) }
        : ok(req),
    );
    await store.saveJobs([job('J1')]);
    await engine.enqueue('J1', 'START');
    await engine.syncNow();
    fail = false;
    expect(await engine.retryFailed()).toMatchObject({ synced: 1 });
  });

  it('single-flight: gọi syncNow chồng nhau chỉ có một batch bay cùng lúc', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { store, engine, sendBatch } = setup(async (req) => {
      await gate;
      return ok(req);
    });
    await store.saveJobs([job('J1')]);
    await engine.enqueue('J1', 'START'); // tự gọi syncNow
    const p = engine.syncNow();
    release();
    await p;
    await new Promise((r) => setTimeout(r, 0));
    expect(sendBatch.mock.calls.flatMap((c) => c[0].events)).toHaveLength(1);
  });
});

describe('isTransientStatus', () => {
  it('mạng, 408, 429, 5xx là tạm thời; 400/403/404/409 thì không', () => {
    expect([0, 408, 429, 500, 503].map(isTransientStatus)).toEqual([true, true, true, true, true]);
    expect([400, 403, 404, 409, 422].map(isTransientStatus)).toEqual([false, false, false, false, false]);
  });

  it('429 khi gửi batch → FAILED retryable, tự gửi lại khi tới giờ', async () => {
    let limited = true;
    const { store, engine, tick } = setup((req) => {
      if (limited) throw new AppError({ code: 'INTERNAL_ERROR', message: 'too many', status: 429 });
      return ok(req);
    });
    await store.saveJobs([job('J1')]);
    await engine.enqueue('J1', 'START');
    await engine.syncNow();
    expect((await store.listQueue())[0]).toMatchObject({ syncStatus: 'FAILED', retryable: true });
    limited = false;
    tick(5000);
    expect(await engine.syncNow()).toMatchObject({ synced: 1 });
  });
});

describe('mergeServerJobs', () => {
  it('giữ bản local cho Job còn event chưa sync, còn lại lấy server', async () => {
    const { store, engine } = setup(ok, { isOnline: () => false });
    await store.saveJobs([job('J1'), job('J2', 'PENDING', 'MCH-002')]);
    await engine.enqueue('J1', 'START');
    const merged = mergeServerJobs([job('J1'), job('J2', 'RUNNING', 'MCH-002')], await store.listJobs(), await store.listQueue());
    expect(merged.map((j) => j.status)).toEqual(['RUNNING', 'RUNNING']);
    expect(merged[0]!.operatorId).toBe('USER-003');
  });
});

describe('backoffMs', () => {
  it('tăng gấp đôi, có trần, jitter ±20%', () => {
    expect(backoffMs(1, { random: () => 0.5 })).toBe(2000);
    expect(backoffMs(3, { random: () => 0.5 })).toBe(8000);
    expect(backoffMs(20, { random: () => 0.5 })).toBe(60_000);
    expect(backoffMs(1, { random: () => 0 })).toBe(1600);
  });
});
