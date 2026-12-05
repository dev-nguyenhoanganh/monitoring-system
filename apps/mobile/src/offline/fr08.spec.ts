// Kịch bản nghiệm thu FR-08 (SRS) chạy end-to-end: SyncEngine + SQLite thật (node:sqlite, file trên đĩa)
// + HTTP client + mock-server core. "Mất mạng" = transport trả status 0, "khởi động lại" = mở lại file DB
// bằng store/engine mới.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TokenPair } from '@factory-pulse/contracts';
import { createMockCore } from '@factory-pulse/mock-server/core';
import { afterAll, describe, expect, it } from 'vitest';
import { createCoreTransport } from '@/demo/core-transport';
import { createApi } from '@/services/api';
import { createHttpClient } from '@/services/http';
import type { Transport } from '@/services/transport';
import { openNodeSqlite } from '@/test/node-sqlite-driver';
import { uuid } from '@/utils/id';
import { SqliteLocalStore } from './sqlite-store';
import { SyncEngine } from './sync-engine';

const core = createMockCore({ simulate: false });
const dir = mkdtempSync(join(tmpdir(), 'fp-fr08-'));
afterAll(() => {
  core.close();
  rmSync(dir, { recursive: true, force: true });
});

const net = { online: true, dropResponses: false };
const coreTransport = createCoreTransport((req) => core.api.dispatch(req));
const transport: Transport = async (req) => {
  if (!net.online) return { status: 0, data: null };
  const res = await coreTransport(req);
  // Server đã xử lý nhưng response không về (app bị kill / rớt mạng giữa chừng).
  return net.dropResponses ? { status: 0, data: null } : res;
};

let tokens: TokenPair | null = null;
const http = createHttpClient({
  baseUrl: '/api/v1',
  transport,
  retryDelayMs: 0,
  auth: {
    getAccessToken: () => tokens?.accessToken ?? null,
    getRefreshToken: () => tokens?.refreshToken ?? null,
    saveTokens: (p) => (tokens = p),
    onSessionExpired: () => (tokens = null),
  },
});
const api = createApi(http);

async function bootApp(dbFile: string, deviceId: string, operatorId: string) {
  const store = new SqliteLocalStore(await openNodeSqlite(join(dir, dbFile)));
  const engine = new SyncEngine({
    store,
    sendBatch: (r) => api.sync.events(r),
    fetchJob: (id) => api.jobs.get(id),
    deviceId: () => deviceId,
    operatorId: () => operatorId,
    isOnline: () => net.online,
    newId: uuid,
    schedule: () => () => undefined, // test tự gọi syncNow, không hẹn giờ thật
  });
  return { store, engine };
}

/** Event của Job trên server (lịch sử thao tác). */
const serverEvents = (jobId: string) => [...core.store.jobEvents.values()].filter((e) => e.jobId === jobId);

describe('FR-08 Offline-first', () => {
  it('Start → mất mạng → Pause → Resume → Stop → khởi động lại → có mạng: 4 event, đúng thứ tự, không trùng', async () => {
    net.online = true;
    const login = await api.auth.login({ username: 'operator', password: 'password', deviceId: 'DEV-A' });
    tokens = login;
    const userId = login.user.id;
    const jobA = (await api.jobs.list({ mine: true, size: 100 })).items.find((j) => j.status === 'PENDING')!;

    let app = await bootApp('a.db', 'DEV-A', userId);
    await app.engine.start();
    await app.store.saveJobs([jobA]);

    // 1. Start (online) → đồng bộ ngay.
    await app.engine.enqueue(jobA.id, 'START');
    await app.engine.syncNow();
    expect((await app.engine.counts()).SYNCED).toBe(1);

    // 2–5. Mất mạng, thao tác vẫn được, UI (Job local) cập nhật ngay.
    net.online = false;
    await app.engine.enqueue(jobA.id, 'PAUSE', { reasonCode: 'MATERIAL_SHORTAGE' });
    await app.engine.enqueue(jobA.id, 'RESUME');
    const stopped = await app.engine.enqueue(jobA.id, 'STOP', { actualQuantity: 120 });
    expect(stopped.status).toBe('COMPLETED');
    expect(await app.engine.syncNow()).toMatchObject({ skipped: 'offline' });
    expect((await app.engine.counts()).PENDING).toBe(3);

    // 6. Khởi động lại app: mở lại DB, không mất event.
    app.engine.stop();
    app = await bootApp('a.db', 'DEV-A', userId);
    await app.engine.start();
    expect((await app.store.getJob(jobA.id))?.status).toBe('COMPLETED');
    expect((await app.engine.counts()).PENDING).toBe(3);

    // 7–8. Có mạng lại → đồng bộ.
    net.online = true;
    const report = await app.engine.syncNow();
    expect(report).toMatchObject({ sent: 3, synced: 3, conflicts: 0, failed: 0 });

    const events = serverEvents(jobA.id);
    expect(events.map((e) => e.action)).toEqual(['START', 'PAUSE', 'RESUME', 'STOP']);
    const server = await api.jobs.get(jobA.id);
    expect(server).toMatchObject({ status: 'COMPLETED', actualQuantity: 120 });
    // Server và local nhất quán; UI báo thành công (không còn gì chờ/lỗi).
    expect((await app.store.getJob(jobA.id))?.status).toBe(server.status);
    expect(await app.engine.counts()).toMatchObject({ PENDING: 0, SYNCING: 0, FAILED: 0, CONFLICT: 0, SYNCED: 4 });
  });

  it('app bị kill khi đang SYNCING (server đã xử lý, response mất) → mở lại gửi lại, không tạo thao tác trùng', async () => {
    net.online = true;
    const login = await api.auth.login({ username: 'operator', password: 'password', deviceId: 'DEV-B' });
    tokens = login;
    const job = (await api.jobs.list({ mine: true, size: 100 })).items.find((j) => j.status === 'PENDING')!;
    let app = await bootApp('b.db', 'DEV-B', login.user.id);
    await app.engine.start();
    await app.store.saveJobs([job]);

    net.online = false;
    await app.engine.enqueue(job.id, 'START');
    // Giả lập "kill giữa chừng": đánh dấu SYNCING, server nhận được, response mất, app chết trước khi cập nhật.
    net.online = true;
    net.dropResponses = true;
    await app.engine.syncNow(); // → FAILED retryable vì không nhận được response
    const [it0] = await app.store.listQueue();
    await app.store.updateQueue([{ eventId: it0!.eventId, syncStatus: 'SYNCING' }]);
    net.dropResponses = false;
    expect(serverEvents(job.id)).toHaveLength(1);

    app = await bootApp('b.db', 'DEV-B', login.user.id);
    expect(await app.engine.start()).toBe(1); // 1 event SYNCING → PENDING
    await app.engine.syncNow();
    expect(serverEvents(job.id)).toHaveLength(1); // idempotent: không START lần 2
    expect((await app.store.listQueue())[0]).toMatchObject({ syncStatus: 'SYNCED' });
  });

  it('CONFLICT không bị bỏ qua: hiện lý do + trạng thái server, Job local được sửa theo server', async () => {
    net.online = true;
    const login = await api.auth.login({ username: 'operator', password: 'password', deviceId: 'DEV-C' });
    tokens = login;
    const job = (await api.jobs.list({ mine: true, size: 100 })).items.find((j) => j.status === 'PENDING')!;
    const app = await bootApp('c.db', 'DEV-C', login.user.id);
    await app.engine.start();
    await app.store.saveJobs([job]);

    net.online = false;
    await app.engine.enqueue(job.id, 'START');

    // Trong lúc đó, thiết bị khác (online) đã chạy và kết thúc Job này.
    net.online = true;
    const ts = () => new Date().toISOString();
    await api.jobs.action(job.id, 'START', { eventId: uuid(), timestamp: ts() });
    await api.jobs.action(job.id, 'STOP', { eventId: uuid(), timestamp: ts() });

    const report = await app.engine.syncNow();
    expect(report.conflicts).toBe(1);
    const [conflict] = await app.store.listQueue();
    expect(conflict).toMatchObject({ syncStatus: 'CONFLICT', serverJobStatus: 'COMPLETED' });
    expect(conflict!.lastError).toBeTruthy();
    expect((await app.store.getJob(job.id))?.status).toBe('COMPLETED');
  });
});
