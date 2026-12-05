import type { TokenPair } from '@factory-pulse/contracts';
import { createMockCore } from '@factory-pulse/mock-server/core';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createCoreTransport } from '@/demo/core-transport';
import { createApi } from './api';
import { AppError } from './errors';
import { buildUrl, createHttpClient, type AuthBridge } from './http';
import type { Transport, TransportRequest } from './transport';

function memoryAuth(initial: Partial<TokenPair> = {}) {
  const state = { access: initial.accessToken ?? null, refresh: initial.refreshToken ?? null, expired: 0 };
  const bridge: AuthBridge = {
    getAccessToken: () => state.access,
    getRefreshToken: () => state.refresh,
    saveTokens: (p) => {
      state.access = p.accessToken;
      state.refresh = p.refreshToken;
    },
    onSessionExpired: () => {
      state.expired++;
      state.access = null;
      state.refresh = null;
    },
  };
  return { state, bridge };
}

const pair = (n: number): TokenPair => ({
  accessToken: `a${n}`,
  refreshToken: `r${n}`,
  tokenType: 'Bearer',
  expiresIn: 60,
  expiresAt: '2026-12-05T00:00:00Z',
});

describe('buildUrl', () => {
  it('bỏ tham số rỗng và encode giá trị', () => {
    expect(buildUrl('/api/v1/', '/jobs', { mine: true, status: undefined, q: 'a b' })).toBe('/api/v1/jobs?mine=true&q=a%20b');
  });
});

describe('createHttpClient', () => {
  it('401 TOKEN_EXPIRED: nhiều request cùng lúc chỉ refresh một lần rồi gửi lại', async () => {
    const { state, bridge } = memoryAuth(pair(1));
    const refreshCalls: TransportRequest[] = [];
    const transport: Transport = async (req) => {
      if (req.url.endsWith('/auth/refresh')) {
        refreshCalls.push(req);
        await new Promise((r) => setTimeout(r, 5));
        return { status: 200, data: pair(2) };
      }
      return req.headers.Authorization === 'Bearer a2'
        ? { status: 200, data: { ok: req.url } }
        : { status: 401, data: { code: 'TOKEN_EXPIRED', message: 'expired' } };
    };
    const http = createHttpClient({ baseUrl: '/api/v1', transport, auth: bridge });
    const results = await Promise.all([http.get('/a'), http.get('/b'), http.post('/c', {})]);
    expect(results).toHaveLength(3);
    expect(refreshCalls).toHaveLength(1);
    expect(state.access).toBe('a2');
  });

  it('refresh bị 401 → hết phiên và ném lỗi', async () => {
    const { state, bridge } = memoryAuth(pair(1));
    const transport: Transport = async (req) =>
      req.url.endsWith('/auth/refresh')
        ? { status: 401, data: { code: 'INVALID_REFRESH_TOKEN', message: 'bad' } }
        : { status: 401, data: { code: 'TOKEN_EXPIRED', message: 'expired' } };
    const http = createHttpClient({ baseUrl: '', transport, auth: bridge });
    await expect(http.get('/x')).rejects.toMatchObject({ code: 'INVALID_REFRESH_TOKEN', status: 401 });
    expect(state.expired).toBe(1);
  });

  it('GET lỗi mạng retry 1 lần; POST không tự retry', async () => {
    const { bridge } = memoryAuth(pair(1));
    const transport = vi.fn<Transport>().mockResolvedValue({ status: 0, data: null });
    const http = createHttpClient({ baseUrl: '', transport, auth: bridge, retryDelayMs: 0 });
    await expect(http.get('/x')).rejects.toBeInstanceOf(AppError);
    expect(transport).toHaveBeenCalledTimes(2);
    transport.mockClear();
    const err = await http.post('/y', {}).catch((e: AppError) => e);
    expect(transport).toHaveBeenCalledTimes(1);
    expect((err as AppError).isNetwork).toBe(true);
  });
});

describe('API mobile chạy với mock-server core', () => {
  const core = createMockCore({ simulate: false });
  afterAll(() => core.close());

  const setup = () => {
    const { state, bridge } = memoryAuth();
    const http = createHttpClient({
      baseUrl: '/api/v1',
      transport: createCoreTransport((req) => core.api.dispatch(req)),
      auth: bridge,
      defaultHeaders: () => ({ 'X-Device-Id': 'MOB-TEST' }),
    });
    return { api: createApi(http), state, bridge };
  };

  it('Operator: login → Job của tôi → Start → Pause cần lý do → Pause → Resume → Stop', async () => {
    const { api, bridge } = setup();
    const login = await api.auth.login({ username: 'operator', password: 'password', deviceId: 'MOB-TEST' });
    bridge.saveTokens(login);
    expect(login.user.roles).toContain('OPERATOR');

    const page = await api.jobs.list({ mine: true, size: 100 });
    const pending = page.items.find((j) => j.status === 'PENDING')!;
    expect(pending).toBeDefined();

    const ts = () => new Date().toISOString();
    const started = await api.jobs.action(pending.id, 'START', { eventId: 'e1', timestamp: ts(), sequence: 1 });
    expect(started.status).toBe('RUNNING');

    await expect(api.jobs.action(pending.id, 'PAUSE', { eventId: 'e2', timestamp: ts(), sequence: 2 })).rejects.toMatchObject({
      status: 400,
    });
    const paused = await api.jobs.action(pending.id, 'PAUSE', { eventId: 'e3', timestamp: ts(), sequence: 2, reasonCode: 'BREAK' });
    expect(paused).toMatchObject({ status: 'PAUSED', pauseReasonCode: 'BREAK' });

    // Thao tác sai trạng thái → lỗi có mã ổn định để UI hiển thị.
    await expect(api.jobs.action(pending.id, 'START', { eventId: 'e4', timestamp: ts() })).rejects.toMatchObject({
      code: 'INVALID_STATE_TRANSITION',
    });

    await api.jobs.action(pending.id, 'RESUME', { eventId: 'e5', timestamp: ts(), sequence: 3 });
    const done = await api.jobs.action(pending.id, 'STOP', { eventId: 'e6', timestamp: ts(), sequence: 4, actualQuantity: 42 });
    expect(done).toMatchObject({ status: 'COMPLETED', actualQuantity: 42 });
  });

  it('máy không được giao → 404 có message', async () => {
    const { api, bridge } = setup();
    bridge.saveTokens(await api.auth.login({ username: 'operator', password: 'password' }));
    await expect(api.machines.get('MCH-050')).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
  });
});
