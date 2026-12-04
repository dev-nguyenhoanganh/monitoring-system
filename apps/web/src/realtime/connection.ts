import { WS_PATH } from '@factory-pulse/contracts';
import { readonly, shallowReactive, watch } from 'vue';
import { RealtimeClient, type WebSocketFactory, type WebSocketLike } from './client';
import type { RealtimeState } from './types';

/** Cầu nối tới auth store, gắn trong `installRealtime` (giống `bindAuth` của http client) để tránh import vòng. */
interface RealtimeAuthBridge {
  getAccessToken(): string | null;
  refresh(): Promise<unknown>;
}
let bridge: RealtimeAuthBridge | null = null;

function wsUrl(token: string): string {
  const base = import.meta.env.VITE_WS_URL || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${WS_PATH}`;
  return `${base}?token=${encodeURIComponent(token)}`;
}

let socketFactory: WebSocketFactory | null = null;

/** Thay WebSocket thật (bản demo dùng socket giả trong tab). Gọi trước `installRealtime`. */
export function setSocketFactory(factory: WebSocketFactory): void {
  socketFactory = factory;
}

/** Kết nối WebSocket DUY NHẤT của app. Chỉ mở khi `start()` (sau login). */
export const realtime = new RealtimeClient({
  buildUrl: wsUrl,
  createSocket: (url) => (socketFactory ? socketFactory(url) : (new WebSocket(url) as unknown as WebSocketLike)),
  getToken: () => bridge?.getAccessToken() ?? null,
  refreshToken: () => bridge?.refresh() ?? Promise.resolve(),
});

const state = shallowReactive<RealtimeState>({ ...realtime.getState() });
realtime.onState((s) => Object.assign(state, s));

/** State reactive (readonly) cho UI: status, attempt, lastMessageAt, nextRetryAt. */
export const realtimeState = readonly(state);

/**
 * Gắn vòng đời kết nối vào session: đăng nhập → mở, đăng xuất/hết phiên → đóng.
 * `refresh`: làm mới access token (http client `refreshAccessToken`, single-flight với interceptor 401).
 */
export function installRealtime(options: RealtimeAuthBridge & { isAuthenticated: () => boolean }): void {
  bridge = options;
  watch(options.isAuthenticated, (authed) => (authed ? realtime.start() : realtime.stop()), { immediate: true });
  window.addEventListener('online', () => realtime.reconnectNow());
}
