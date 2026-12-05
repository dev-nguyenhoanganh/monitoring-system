import type { RefreshRequest, RefreshResponse, TokenPair } from '@factory-pulse/contracts';
import { AppError, fromResponse } from './errors';
import type { Transport, TransportRequest } from './transport';

/** Cầu nối tới nơi giữ session (Pinia store), tách ra để http không phụ thuộc Pinia → test được. */
export interface AuthBridge {
  getAccessToken(): string | null;
  getRefreshToken(): string | null;
  saveTokens(pair: TokenPair): void;
  /** Refresh thất bại: xoá session, về màn Login. */
  onSessionExpired(): void;
}

export interface RequestOptions {
  params?: Record<string, string | number | boolean | undefined>;
  data?: unknown;
  /** Không gắn token, không xử lý 401 (login). */
  skipAuth?: boolean;
  /** Gắn token nhưng 401 không làm hết phiên (logout). */
  ignoreAuthErrors?: boolean;
}

export interface HttpClientOptions {
  /** Ví dụ `http://192.168.1.10:4000/api/v1` hoặc `/api/v1`. */
  baseUrl: string;
  transport: Transport;
  auth: AuthBridge;
  /** Header gửi kèm mọi request (X-Device-Id). */
  defaultHeaders?: () => Record<string, string>;
  retryDelayMs?: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function buildUrl(base: string, path: string, params?: RequestOptions['params']): string {
  const query = Object.entries(params ?? {})
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return `${base.replace(/\/$/, '')}${path}${query ? `?${query}` : ''}`;
}

export type HttpClient = ReturnType<typeof createHttpClient>;

/**
 * HTTP client cho mobile, cùng hành vi với http-client của web (axios) nhưng chạy trên `uni.request`:
 * - Gắn Bearer token; 401 TOKEN_EXPIRED → refresh **single-flight** (nhiều request cùng hết hạn chỉ refresh 1 lần) rồi gửi lại.
 * - Refresh bị 401 → hết phiên. Lỗi mạng/5xx khi refresh → thử lại 1 lần (server chưa xoay token).
 * - GET lỗi mạng/5xx → retry 1 lần (idempotent). POST không tự retry: thao tác Job có eventId,
 *   nhưng quyết định gửi lại thuộc về tầng sync (issue offline), không phải tầng HTTP.
 */
export function createHttpClient({ baseUrl, transport, auth, defaultHeaders, retryDelayMs = 300 }: HttpClientOptions) {
  let refreshing: Promise<string> | null = null;

  const send = (method: TransportRequest['method'], path: string, opts: RequestOptions, token: string | null) =>
    transport({
      method,
      url: buildUrl(baseUrl, path, opts.params),
      headers: {
        'Content-Type': 'application/json',
        ...defaultHeaders?.(),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(opts.data === undefined ? {} : { data: opts.data }),
    });

  async function doRefresh(): Promise<string> {
    const refreshToken = auth.getRefreshToken();
    if (!refreshToken) {
      auth.onSessionExpired();
      throw new AppError({ code: 'INVALID_REFRESH_TOKEN', message: 'Phiên đăng nhập đã hết, vui lòng đăng nhập lại', status: 401 });
    }
    const body: RefreshRequest = { refreshToken };
    for (let attempt = 1; ; attempt++) {
      const res = await send('POST', '/auth/refresh', { data: body }, null);
      if (res.status >= 200 && res.status < 300) {
        const pair = res.data as RefreshResponse;
        auth.saveTokens(pair);
        return pair.accessToken;
      }
      if (res.status === 401) {
        auth.onSessionExpired();
        throw fromResponse(res.status, res.data);
      }
      if (attempt >= 2) throw fromResponse(res.status, res.data);
      await sleep(retryDelayMs);
    }
  }

  function refreshAccessToken(): Promise<string> {
    refreshing ??= doRefresh().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  async function request<T>(method: TransportRequest['method'], path: string, opts: RequestOptions = {}): Promise<T> {
    let token = opts.skipAuth ? null : auth.getAccessToken();
    let authRetried = false;
    let netRetried = false;

    for (;;) {
      const res = await send(method, path, opts, token);
      if (res.status >= 200 && res.status < 300) return res.data as T;

      const code = (res.data as { code?: string } | null)?.code;
      if (res.status === 401 && !opts.skipAuth && !opts.ignoreAuthErrors) {
        if (code === 'TOKEN_EXPIRED' && !authRetried) {
          authRetried = true;
          // Request khác có thể đã refresh xong trong lúc request này đang bay.
          const current = auth.getAccessToken();
          token = current && current !== token ? current : await refreshAccessToken();
          continue;
        }
        auth.onSessionExpired();
        throw fromResponse(res.status, res.data);
      }
      if (method === 'GET' && !netRetried && (res.status === 0 || res.status >= 500)) {
        netRetried = true;
        await sleep(retryDelayMs);
        continue;
      }
      throw fromResponse(res.status, res.data);
    }
  }

  return {
    get: <T>(path: string, opts?: RequestOptions) => request<T>('GET', path, opts),
    post: <T>(path: string, data?: unknown, opts: RequestOptions = {}) => request<T>('POST', path, { ...opts, data }),
    refreshAccessToken,
  };
}
