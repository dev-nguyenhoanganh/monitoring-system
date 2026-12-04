import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApiError, Job, Machine, Page, TokenPair } from '@factory-pulse/contracts';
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
});
