import type { LoginResponse, Machine, Page, TokenPair } from '@factory-pulse/contracts';
import { createMockCore } from '@factory-pulse/mock-server/core';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { RealtimeClient, type ServerEventMessage } from '@/realtime';
import { AppError } from '@/services/errors';
import { createHttpClient } from '@/services/http-client';
import { createDemoAdapter } from './axios-adapter';
import { DemoSocket } from '@factory-pulse/realtime/demo';

// Bản demo: http client và realtime client thật, chỉ transport được thay bằng mock-server trong cùng tiến trình.
const core = createMockCore({ seed: 42, machineCount: 10, simulate: false });
afterAll(() => core.close());

const session = { access: null as string | null, refresh: null as string | null };
const http = createHttpClient({
  baseURL: '/api/v1',
  adapter: createDemoAdapter((req) => core.api.dispatch(req), { minLatencyMs: 0, maxLatencyMs: 0 }),
  auth: {
    getAccessToken: () => session.access,
    getRefreshToken: () => session.refresh,
    saveTokens: (pair: TokenPair) => Object.assign(session, { access: pair.accessToken, refresh: pair.refreshToken }),
    onSessionExpired: () => Object.assign(session, { access: null, refresh: null }),
  },
});

async function login(username: string) {
  const { data } = await http.post<LoginResponse>('/auth/login', { username, password: 'password' }, { skipAuth: true });
  Object.assign(session, { access: data.accessToken, refresh: data.refreshToken });
  return data;
}

describe('demo axios adapter', () => {
  it('đăng nhập, gọi API có token và params qua router của mock', async () => {
    const { user } = await login('supervisor');
    expect(user.username).toBe('supervisor');
    const { data } = await http.get<Page<Machine>>('/machines', { params: { size: 3 } });
    expect(data.items).toHaveLength(3);
    expect(data.total).toBe(10);
  });

  it('lỗi của mock thành AppError như server thật', async () => {
    const err = await http.post('/auth/login', { username: 'admin', password: 'sai' }, { skipAuth: true }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).status).toBe(401);
  });
});

describe('DemoSocket', () => {
  it('realtime client nhận WELCOME, subscribe và nhận telemetry từ Hub', async () => {
    const { accessToken } = await login('supervisor');
    const client = new RealtimeClient({
      buildUrl: (token) => `ws://demo/ws?token=${token}`,
      getToken: () => accessToken,
      refreshToken: () => Promise.resolve(),
      createSocket: (url) => new DemoSocket(url, core.hub),
      log: () => undefined,
    });
    const received: ServerEventMessage[] = [];
    client.subscribe('factory:FAC-001', (msg) => received.push(msg));
    client.start();
    await vi.waitFor(() => expect(client.getState().status).toBe('open'));
    // SUBSCRIBE đi qua hàng đợi task → chờ Hub ghi nhận kênh trước khi cho simulator chạy.
    await new Promise((r) => setTimeout(r, 10));

    core.simulator.tick();
    await vi.waitFor(() => expect(received.some((m) => m.type === 'MACHINE_TELEMETRY_UPDATED')).toBe(true));

    client.stop();
    await vi.waitFor(() => expect(core.hub.clientCount()).toBe(0));
  });

  it('token sai → đóng 4401 như server thật', async () => {
    const socket = new DemoSocket('ws://demo/ws?token=bad', core.hub);
    const code = await new Promise<number>((resolve) => (socket.onclose = (ev) => resolve(ev.code)));
    expect(code).toBe(4401);
  });
});
