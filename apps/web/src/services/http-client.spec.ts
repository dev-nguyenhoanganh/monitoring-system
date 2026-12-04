import type { TokenPair } from '@factory-pulse/contracts';
import { AxiosError, AxiosHeaders, type AxiosAdapter, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createHttpClient, type AuthBridge } from './http-client';
import { AppError } from './errors';

type Reply = { status: number; data?: unknown };
type Handler = (config: InternalAxiosRequestConfig) => Reply | Promise<Reply>;

/** Adapter giả: trả response theo handler, reject như axios thật khi status >= 400. */
function fakeAdapter(handler: Handler): AxiosAdapter {
  return async (config) => {
    const { status, data } = await handler(config);
    const response: AxiosResponse = { status, statusText: String(status), data, headers: {}, config };
    if (status >= 400) {
      throw new AxiosError(`HTTP ${status}`, AxiosError.ERR_BAD_RESPONSE, config, null, response);
    }
    return response;
  };
}

const pair = (n: number): TokenPair => ({
  accessToken: `access-${n}`,
  refreshToken: `refresh-${n}`,
  tokenType: 'Bearer',
  expiresIn: 60,
  expiresAt: new Date().toISOString(),
});

function makeBridge(): AuthBridge & { access: string | null; refresh: string | null } {
  const bridge = {
    access: 'access-0' as string | null,
    refresh: 'refresh-0' as string | null,
    getAccessToken: () => bridge.access,
    getRefreshToken: () => bridge.refresh,
    saveTokens: vi.fn((p: TokenPair) => {
      bridge.access = p.accessToken;
      bridge.refresh = p.refreshToken;
    }),
    onSessionExpired: vi.fn(() => {
      bridge.access = null;
      bridge.refresh = null;
    }),
  };
  return bridge;
}

const authOf = (c: InternalAxiosRequestConfig) => AxiosHeaders.from(c.headers).get('Authorization');
const expired: Reply = { status: 401, data: { code: 'TOKEN_EXPIRED', message: 'expired' } };

describe('http client – single-flight refresh', () => {
  let bridge: ReturnType<typeof makeBridge>;
  beforeEach(() => {
    bridge = makeBridge();
  });

  it('gắn Bearer token, không gắn khi skipAuth', async () => {
    const seen: unknown[] = [];
    const http = createHttpClient({
      baseURL: '/api/v1',
      auth: bridge,
      adapter: fakeAdapter((c) => {
        seen.push(authOf(c));
        return { status: 200, data: {} };
      }),
    });
    await http.get('/machines');
    await http.post('/auth/login', {}, { skipAuth: true });
    expect(seen).toEqual(['Bearer access-0', undefined]);
  });

  it('refreshAccessToken() (WebSocket 4402) dùng chung single-flight và lưu token mới', async () => {
    let refreshCalls = 0;
    const http = createHttpClient({
      baseURL: '/api/v1',
      auth: bridge,
      adapter: fakeAdapter(async (c) => {
        if (c.url === '/auth/refresh') {
          refreshCalls++;
          await new Promise((r) => setTimeout(r, 5));
          return { status: 200, data: pair(1) };
        }
        return { status: 200, data: {} };
      }),
    });
    const tokens = await Promise.all([http.refreshAccessToken(), http.refreshAccessToken()]);
    expect(tokens).toEqual(['access-1', 'access-1']);
    expect(refreshCalls).toBe(1);
    expect(bridge.access).toBe('access-1');
  });

  it('3 request cùng bị 401 TOKEN_EXPIRED → chỉ 1 lần refresh, cả 3 được retry với token mới', async () => {
    let refreshCalls = 0;
    const dataCalls: string[] = [];
    const http = createHttpClient({
      baseURL: '/api/v1',
      auth: bridge,
      adapter: fakeAdapter(async (c) => {
        if (c.url === '/auth/refresh') {
          refreshCalls++;
          expect(JSON.parse(c.data as string)).toEqual({ refreshToken: 'refresh-0' });
          await new Promise((r) => setTimeout(r, 20)); // refresh chậm để các request khác kịp chờ
          return { status: 200, data: pair(1) };
        }
        const auth = String(authOf(c));
        dataCalls.push(`${c.url} ${auth}`);
        return auth === 'Bearer access-1' ? { status: 200, data: { url: c.url } } : expired;
      }),
    });

    const results = await Promise.all([http.get('/a'), http.get('/b'), http.get('/c')]);

    expect(refreshCalls).toBe(1);
    expect(results.map((r) => (r.data as { url: string }).url)).toEqual(['/a', '/b', '/c']);
    expect(dataCalls.filter((c) => c.endsWith('access-1')).sort()).toEqual(['/a Bearer access-1', '/b Bearer access-1', '/c Bearer access-1']);
    expect(bridge.saveTokens).toHaveBeenCalledTimes(1);
    expect(bridge.access).toBe('access-1');
    expect(bridge.onSessionExpired).not.toHaveBeenCalled();
  });

  it('request cầm token cũ về muộn sau khi đã refresh xong → retry ngay, không refresh lần 2', async () => {
    let refreshCalls = 0;
    const http = createHttpClient({
      baseURL: '/api/v1',
      auth: bridge,
      adapter: fakeAdapter((c) => {
        if (c.url === '/auth/refresh') {
          refreshCalls++;
          return { status: 200, data: pair(refreshCalls) };
        }
        return authOf(c) === 'Bearer access-1' ? { status: 200, data: 'ok' } : expired;
      }),
    });
    await http.get('/a'); // refresh lần 1
    bridge.access = 'access-1';
    // Giả lập request được gửi bằng token cũ.
    const res = await http.get('/b', { headers: { Authorization: 'Bearer access-0' } }).catch((e: unknown) => e);
    expect(refreshCalls).toBe(1);
    expect((res as AxiosResponse).data).toBe('ok');
  });

  it('refresh thất bại (401 INVALID_REFRESH_TOKEN) → onSessionExpired đúng 1 lần, mọi request bị reject', async () => {
    let refreshCalls = 0;
    const http = createHttpClient({
      baseURL: '/api/v1',
      auth: bridge,
      adapter: fakeAdapter((c) => {
        if (c.url === '/auth/refresh') {
          refreshCalls++;
          return { status: 401, data: { code: 'INVALID_REFRESH_TOKEN', message: 'invalid' } };
        }
        return expired;
      }),
    });

    const results = await Promise.allSettled([http.get('/a'), http.get('/b'), http.get('/c')]);

    expect(refreshCalls).toBe(1);
    expect(bridge.onSessionExpired).toHaveBeenCalledTimes(1);
    expect(bridge.access).toBeNull();
    for (const r of results) {
      expect(r.status).toBe('rejected');
      const reason = (r as PromiseRejectedResult).reason as AppError;
      expect(reason).toBeInstanceOf(AppError);
      expect(reason.code).toBe('INVALID_REFRESH_TOKEN');
    }
  });

  it('refresh lỗi 500 tạm thời → thử lại 1 lần rồi thành công, không logout', async () => {
    let refreshCalls = 0;
    const http = createHttpClient({
      baseURL: '/api/v1',
      auth: bridge,
      retryDelayMs: 1,
      adapter: fakeAdapter((c) => {
        if (c.url === '/auth/refresh') {
          refreshCalls++;
          return refreshCalls === 1 ? { status: 500, data: { code: 'INTERNAL_ERROR', message: 'chaos' } } : { status: 200, data: pair(1) };
        }
        return authOf(c) === 'Bearer access-1' ? { status: 200, data: 'ok' } : expired;
      }),
    });
    const res = await http.get('/a');
    expect(res.data).toBe('ok');
    expect(refreshCalls).toBe(2);
    expect(bridge.onSessionExpired).not.toHaveBeenCalled();
  });

  it('401 UNAUTHENTICATED (không phải hết hạn) → onSessionExpired, không refresh', async () => {
    const adapter = vi.fn(fakeAdapter(() => ({ status: 401, data: { code: 'UNAUTHENTICATED', message: 'bad' } })));
    const http = createHttpClient({ baseURL: '/api/v1', auth: bridge, adapter });
    await expect(http.get('/a')).rejects.toMatchObject({ code: 'UNAUTHENTICATED', status: 401 });
    expect(adapter).toHaveBeenCalledTimes(1);
    expect(bridge.onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('401 khi login (skipAuth) chỉ trả lỗi, không đụng session', async () => {
    const http = createHttpClient({
      baseURL: '/api/v1',
      auth: bridge,
      adapter: fakeAdapter(() => ({ status: 401, data: { code: 'UNAUTHENTICATED', message: 'Sai username hoặc password' } })),
    });
    await expect(http.post('/auth/login', {}, { skipAuth: true })).rejects.toMatchObject({ status: 401, message: 'Sai username hoặc password' });
    expect(bridge.onSessionExpired).not.toHaveBeenCalled();
  });

  it('GET lỗi 5xx được retry 1 lần; POST thì không', async () => {
    let calls = 0;
    const http = createHttpClient({
      baseURL: '/api/v1',
      auth: bridge,
      retryDelayMs: 1,
      adapter: fakeAdapter(() => {
        calls++;
        return calls === 1 ? { status: 500, data: { code: 'INTERNAL_ERROR', message: 'x' } } : { status: 200, data: 'ok' };
      }),
    });
    expect((await http.get('/a')).data).toBe('ok');
    expect(calls).toBe(2);

    calls = 0;
    await expect(http.post('/b', {})).rejects.toMatchObject({ code: 'INTERNAL_ERROR', status: 500 });
    expect(calls).toBe(1);
  });

  it('ignoreAuthErrors: 401 khi logout không làm hết phiên', async () => {
    const http = createHttpClient({
      baseURL: '/api/v1',
      auth: bridge,
      adapter: fakeAdapter(() => ({ status: 401, data: { code: 'UNAUTHENTICATED', message: 'x' } })),
    });
    await expect(http.post('/auth/logout', {}, { ignoreAuthErrors: true })).rejects.toBeInstanceOf(AppError);
    expect(bridge.onSessionExpired).not.toHaveBeenCalled();
  });
});

