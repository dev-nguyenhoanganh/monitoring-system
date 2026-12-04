import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApiError, Job, Machine, MachineTimelineRow, Page, ProductionWaterfall, TokenPair } from '@factory-pulse/contracts';
import { startTestServer, type TestServer } from './helpers';

let t: TestServer;
beforeAll(async () => (t = await startTestServer()));
afterAll(async () => t.app.close());

describe('REST API', () => {
  it('chặn request không có token', async () => {
    const res = await t.call<ApiError>('GET', '/api/v1/machines');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHENTICATED');
  });

  it('login sai password → 401', async () => {
    const res = await t.call('POST', '/api/v1/auth/login', { body: { username: 'admin', password: 'x' } });
    expect(res.status).toBe(401);
  });

  it('refresh token xoay vòng: dùng lại token cũ bị từ chối', async () => {
    const { refreshToken } = await t.login('admin');
    const first = await t.call<TokenPair>('POST', '/api/v1/auth/refresh', { body: { refreshToken } });
    expect(first.status).toBe(200);
    const reused = await t.call<ApiError>('POST', '/api/v1/auth/refresh', { body: { refreshToken } });
    expect(reused.status).toBe(401);
    expect(reused.body.code).toBe('INVALID_REFRESH_TOKEN');
  });

  it('supervisor thấy 50 máy, operator chỉ thấy máy được phân công', async () => {
    const sup = await t.login('supervisor');
    const op = await t.login('operator');
    const all = await t.call<Page<Machine>>('GET', '/api/v1/machines?size=200', { token: sup.accessToken });
    const mine = await t.call<Page<Machine>>('GET', '/api/v1/machines?size=200', { token: op.accessToken });
    expect(all.body.total).toBe(50);
    expect(mine.body.total).toBe(10);
  });

  it('operator không được xem dashboard', async () => {
    const op = await t.login('operator');
    const res = await t.call<ApiError>('GET', '/api/v1/dashboard/summary', { token: op.accessToken });
    expect(res.status).toBe(403);
  });

  it('dashboard timeline: mỗi máy một hàng, đoạn đã cắt theo khoảng thời gian, lọc được theo line', async () => {
    const sup = await t.login('supervisor');
    const from = new Date(Date.now() - 3_600_000).toISOString();
    const all = await t.call<MachineTimelineRow[]>('GET', `/api/v1/dashboard/timeline?from=${from}`, { token: sup.accessToken });
    expect(all.status).toBe(200);
    expect(all.body).toHaveLength(50);
    for (const row of all.body) {
      expect(row.segments.length).toBeGreaterThan(0);
      expect(Date.parse(row.segments[0]!.from)).toBeGreaterThanOrEqual(Date.parse(from));
      expect(row.segments.at(-1)!.to).toBeNull(); // đoạn hiện tại
    }
    const line = await t.call<MachineTimelineRow[]>('GET', '/api/v1/dashboard/timeline?lineId=LINE-01', { token: sup.accessToken });
    expect(line.body.length).toBeGreaterThan(0);
    expect(line.body.every((r) => r.lineId === 'LINE-01')).toBe(true);
    const op = await t.login('operator');
    expect((await t.call('GET', '/api/v1/dashboard/timeline', { token: op.accessToken })).status).toBe(403);
  });

  it('dashboard waterfall: kế hoạch trừ các tổn thất bằng đúng sản phẩm đạt', async () => {
    const sup = await t.login('supervisor');
    const res = await t.call<ProductionWaterfall>('GET', '/api/v1/dashboard/waterfall', { token: sup.accessToken });
    expect(res.status).toBe(200);
    const w = res.body;
    expect(w.simulated).toBe(true);
    expect(w.plannedOutput).toBeGreaterThanOrEqual(0);
    expect(w.plannedOutput - w.availabilityLoss - w.performanceLoss - w.qualityLoss).toBe(w.goodOutput);
    expect(Math.min(w.availabilityLoss, w.performanceLoss, w.qualityLoss, w.goodOutput)).toBeGreaterThanOrEqual(0);
  });

  it('start Job idempotent theo eventId, pause thiếu lý do bị từ chối', async () => {
    const op = await t.login('operator', 'DEVICE-TEST');
    const body = { eventId: 'evt-http-1', timestamp: new Date().toISOString() };
    const first = await t.call<Job>('POST', '/api/v1/jobs/JOB-002/start', { token: op.accessToken, body });
    const again = await t.call<Job>('POST', '/api/v1/jobs/JOB-002/start', { token: op.accessToken, body });
    expect(first.status).toBe(200);
    expect(first.body.status).toBe('RUNNING');
    expect(again.status).toBe(200);

    const pause = await t.call<ApiError>('POST', '/api/v1/jobs/JOB-002/pause', {
      token: op.accessToken,
      body: { eventId: 'evt-http-2', timestamp: new Date().toISOString() },
    });
    expect(pause.status).toBe(400);
    expect(pause.body.code).toBe('VALIDATION_ERROR');
  });

  it('START online kèm sequence đẩy stream sync, PAUSE offline sequence 2 không bị chặn', async () => {
    const op = await t.login('operator', 'DEVICE-MIX');
    const start = await t.call<Job>('POST', '/api/v1/jobs/JOB-003/start', {
      token: op.accessToken,
      body: { eventId: 'evt-mix-1', timestamp: new Date().toISOString(), sequence: 1 },
    });
    expect(start.status).toBe(200);
    const sync = await t.call<{ results: Array<{ status: string }> }>('POST', '/api/v1/sync/events', {
      token: op.accessToken,
      body: {
        deviceId: 'DEVICE-MIX',
        events: [
          {
            eventId: 'evt-mix-2',
            deviceId: 'DEVICE-MIX',
            operatorId: op.user.id,
            jobId: 'JOB-003',
            machineId: 'MCH-003',
            eventType: 'PAUSE',
            reasonCode: 'BREAK',
            timestamp: new Date().toISOString(),
            sequence: 2,
          },
        ],
      },
    });
    expect(sync.body.results[0]!.status).toBe('SYNCED');
  });

  it('operator chỉ thấy cảnh báo của máy được giao', async () => {
    const op = await t.login('operator');
    const res = await t.call<Page<{ machineId: string }>>('GET', '/api/v1/andon/alerts?size=200', { token: op.accessToken });
    expect(res.body.items.every((a) => op.user.assignedMachineIds!.includes(a.machineId))).toBe(true);
  });

  it('URL sai encoding → 400 thay vì 500', async () => {
    const sup = await t.login('supervisor');
    const res = await t.call<ApiError>('GET', '/api/v1/jobs/%E0', { token: sup.accessToken });
    expect(res.status).toBe(400);
  });
});

