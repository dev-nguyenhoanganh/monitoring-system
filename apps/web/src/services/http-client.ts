import type { ApiError, RefreshRequest, RefreshResponse, TokenPair } from '@factory-pulse/contracts';
import axios, { isAxiosError, type AxiosAdapter, type AxiosInstance, type InternalAxiosRequestConfig } from 'axios';
import { AppError, toAppError } from './errors';

declare module 'axios' {
  interface AxiosRequestConfig {
    /** Không gắn Bearer token và không xử lý 401 (dùng cho /auth/login). */
    skipAuth?: boolean;
    /** Vẫn gắn token, nhưng 401 không làm hết phiên (dùng cho /auth/logout). */
    ignoreAuthErrors?: boolean;
    /** Đánh dấu nội bộ: request đã được retry sau khi refresh token. */
    _authRetried?: boolean;
    /** Đánh dấu nội bộ: GET đã được retry sau lỗi mạng / 5xx. */
    _netRetried?: boolean;
  }
}

/** Cầu nối tới nơi giữ session (Pinia store). Tách ra để http client không phụ thuộc Pinia/Router → test được. */
export interface AuthBridge {
  getAccessToken(): string | null;
  getRefreshToken(): string | null;
  saveTokens(pair: TokenPair): void;
  /** Refresh thất bại / token không hợp lệ: xoá session và đưa về trang login. */
  onSessionExpired(): void;
}

export interface HttpClientOptions {
  baseURL: string;
  auth: AuthBridge;
  /** Cho test thay transport. */
  adapter?: AxiosAdapter;
  /** Thời gian chờ trước khi retry GET lỗi mạng / 5xx. */
  retryDelayMs?: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const bearerOf = (config: InternalAxiosRequestConfig) =>
  String(config.headers.get('Authorization') ?? '').replace(/^Bearer /, '') || null;

export type HttpClient = AxiosInstance & {
  /** Refresh access token chủ động (dùng chung promise single-flight với interceptor), ví dụ khi WebSocket bị đóng 4402. */
  refreshAccessToken(): Promise<string>;
};

export function createHttpClient({ baseURL, auth, adapter, retryDelayMs = 300 }: HttpClientOptions): HttpClient {
  const base = { baseURL, timeout: 15_000, ...(adapter ? { adapter } : {}) };
  const instance = axios.create(base);
  // Instance riêng cho refresh, không có interceptor → không thể tự gọi đệ quy.
  const refreshClient = axios.create(base);

  // ---------- single-flight refresh ----------
  // Mọi request bị 401 TOKEN_EXPIRED trong cùng thời điểm dùng chung MỘT promise này.
  let refreshing: Promise<string> | null = null;

  async function doRefresh(): Promise<string> {
    const refreshToken = auth.getRefreshToken();
    if (!refreshToken) {
      auth.onSessionExpired();
      throw new AppError({ code: 'INVALID_REFRESH_TOKEN', message: 'Phiên đăng nhập đã hết, vui lòng đăng nhập lại', status: 401 });
    }
    const body: RefreshRequest = { refreshToken };
    for (let attempt = 1; ; attempt++) {
      try {
        const { data } = await refreshClient.post<RefreshResponse>('/auth/refresh', body);
        auth.saveTokens(data);
        return data.accessToken;
      } catch (err) {
        const appErr = toAppError(err);
        // 401 = refresh token sai/hết hạn/đã bị xoay vòng → bắt buộc login lại.
        if (appErr.status === 401) {
          auth.onSessionExpired();
          throw appErr;
        }
        // Lỗi tạm thời (mạng, 5xx do chaos): server chưa xử lý token nên thử lại 1 lần là an toàn.
        if (attempt >= 2) throw appErr;
        await sleep(retryDelayMs);
      }
    }
  }

  function refreshAccessToken(): Promise<string> {
    refreshing ??= doRefresh().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  instance.interceptors.request.use((config) => {
    if (!config.skipAuth) {
      const token = auth.getAccessToken();
      if (token) config.headers.set('Authorization', `Bearer ${token}`);
    }
    return config;
  });

  instance.interceptors.response.use(undefined, async (error: unknown) => {
    if (!isAxiosError(error) || !error.config) throw toAppError(error);
    const config = error.config;
    const status = error.response?.status ?? 0;
    const code = (error.response?.data as Partial<ApiError> | undefined)?.code;

    if (status === 401 && (config.skipAuth || config.ignoreAuthErrors)) throw toAppError(error);
    if (status === 401) {
      if (code === 'TOKEN_EXPIRED' && !config._authRetried) {
        config._authRetried = true;
        // Nếu request khác đã refresh xong trong lúc request này đang bay thì chỉ cần gửi lại với token mới.
        const current = auth.getAccessToken();
        if (!current || current === bearerOf(config)) await refreshAccessToken();
        return instance(config); // request interceptor gắn token mới
      }
      auth.onSessionExpired();
      throw toAppError(error);
    }

    // GET idempotent: retry 1 lần khi lỗi mạng hoặc 5xx (chaos mode trả 500 ngẫu nhiên).
    const method = (config.method ?? 'get').toLowerCase();
    if (method === 'get' && !config._netRetried && (status === 0 || status >= 500) && !axios.isCancel(error)) {
      config._netRetried = true;
      await sleep(retryDelayMs);
      return instance(config);
    }

    throw toAppError(error);
  });

  return Object.assign(instance, { refreshAccessToken });
}
