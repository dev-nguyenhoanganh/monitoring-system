import type { Job } from '@factory-pulse/contracts';
import { describe, expect, it } from 'vitest';
import { openNodeSqlite } from '@/test/node-sqlite-driver';
import { KvLocalStore } from './kv-store';
import { SqliteLocalStore, sql } from './sqlite-store';
import type { LocalStore, QueueItem } from './types';

const job = (id: string, status: Job['status'] = 'PENDING'): Job => ({
  id, code: id, machineId: 'MCH-001', operatorId: null, productCode: "P'1", plannedQuantity: 10, actualQuantity: 0,
  status, startTime: null, endTime: null, pauseReasonCode: null, updatedAt: '2026-12-05T00:00:00Z',
});

const item = (eventId: string, jobId: string, sequence: number): QueueItem => ({
  eventId, deviceId: 'D', operatorId: 'U', jobId, machineId: 'MCH-001', eventType: 'START', timestamp: '2026-12-05T00:00:00Z',
  sequence, syncStatus: 'PENDING', attempts: 0, retryable: true, lastError: null, serverJobStatus: null, nextRetryAt: null,
  createdAt: '2026-12-05T00:00:00Z', updatedAt: '2026-12-05T00:00:00Z',
});

// Cùng một bộ test cho cả hai bản cài đặt: hành vi phải giống nhau, chỉ khác nơi lưu.
const implementations: Array<[string, () => Promise<LocalStore>]> = [
  ['KvLocalStore', async () => {
    let doc: string | null = null;
    return new KvLocalStore({ read: () => doc, write: (v) => (doc = v) });
  }],
  ['SqliteLocalStore', async () => new SqliteLocalStore(await openNodeSqlite())],
];

describe.each(implementations)('%s', (_name, create) => {
  it('recordAction lưu Job + event + sync_queue cùng lúc; listQueue sắp theo (jobId, sequence)', async () => {
    const store = await create();
    await store.init();
    await store.recordAction(job('JOB-002', 'RUNNING'), item('e3', 'JOB-002', 1));
    await store.recordAction(job('JOB-001', 'RUNNING'), item('e2', 'JOB-001', 2));
    await store.recordAction(job('JOB-001', 'PAUSED'), item('e1', 'JOB-001', 1));
    expect((await store.listQueue()).map((i) => i.eventId)).toEqual(['e1', 'e2', 'e3']);
    expect(await store.getJob('JOB-001')).toMatchObject({ status: 'PAUSED', productCode: "P'1" });
  });

  it('trùng eventId → lỗi và KHÔNG đổi Job (transaction rollback)', async () => {
    const store = await create();
    await store.init();
    await store.recordAction(job('JOB-001', 'RUNNING'), item('e1', 'JOB-001', 1));
    await expect(store.recordAction(job('JOB-001', 'PAUSED'), item('e1', 'JOB-001', 2))).rejects.toThrow();
    expect((await store.getJob('JOB-001'))?.status).toBe('RUNNING');
    expect(await store.listQueue()).toHaveLength(1);
  });

  it('updateQueue, resetSyncing, meta, machine cache', async () => {
    const store = await create();
    await store.init();
    await store.recordAction(job('JOB-001'), item('e1', 'JOB-001', 1));
    await store.recordAction(job('JOB-001'), item('e2', 'JOB-001', 2));
    await store.updateQueue([
      { eventId: 'e1', syncStatus: 'SYNCING' },
      { eventId: 'e2', syncStatus: 'FAILED', attempts: 2, retryable: false, lastError: "it's bad", nextRetryAt: 123 },
    ]);
    expect(await store.resetSyncing()).toBe(1);
    const [a, b] = await store.listQueue();
    expect(a).toMatchObject({ syncStatus: 'PENDING' });
    expect(b).toMatchObject({ syncStatus: 'FAILED', attempts: 2, retryable: false, lastError: "it's bad", nextRetryAt: 123 });

    await store.setMeta('seq', { 'JOB-001': 2 });
    expect(await store.getMeta('seq')).toEqual({ 'JOB-001': 2 });
    expect(await store.getMeta('none')).toBeNull();

    await store.saveJobs([job('JOB-009')]);
    expect((await store.listJobs()).map((j) => j.id).sort()).toEqual(['JOB-001', 'JOB-009']);
    expect(await store.getMachine('MCH-001')).toBeNull();
  });

  it('pruneSynced chỉ xoá SYNCED cũ, giữ event chưa đồng bộ', async () => {
    const store = await create();
    await store.init();
    for (let i = 1; i <= 4; i++) {
      await store.recordAction(job('JOB-001'), { ...item(`e${i}`, 'JOB-001', i), timestamp: `2026-12-05T00:0${i}:00Z`, createdAt: `2026-12-05T00:0${i}:00Z` });
    }
    await store.updateQueue(['e1', 'e2', 'e3'].map((eventId) => ({ eventId, syncStatus: 'SYNCED' as const })));
    expect(await store.pruneSynced(1)).toBe(2);
    expect((await store.listQueue()).map((i) => i.eventId)).toEqual(['e3', 'e4']);
  });
});

describe('KvLocalStore dữ liệu hỏng', () => {
  it('cất bản gốc sang backup trước khi bắt đầu document mới', async () => {
    let doc: string | null = '{not json';
    const backups: string[] = [];
    const store = new KvLocalStore({ read: () => doc, write: (v) => (doc = v), backup: (raw) => backups.push(raw) });
    await store.setMeta('k', 1);
    expect(backups).toEqual(['{not json']);
    expect(await store.getMeta('k')).toBe(1);
  });
});

describe('sql literal', () => {
  it('escape nháy đơn, NULL, boolean; từ chối số không hữu hạn', () => {
    expect(sql("O'Reilly")).toBe("'O''Reilly'");
    expect(sql(null)).toBe('NULL');
    expect(sql(true)).toBe('1');
    expect(() => sql(Number.NaN)).toThrow();
  });
});
