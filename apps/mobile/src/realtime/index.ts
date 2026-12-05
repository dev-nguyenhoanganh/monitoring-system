// Một kết nối WebSocket cho cả app mobile, dùng chung RealtimeClient với web (@factory-pulse/realtime).
import { RealtimeClient, type WebSocketFactory } from '@factory-pulse/realtime';
import { IS_DEMO } from '@/config';
import { http } from '@/services/client';
import { createUniSocket } from './uni-socket';
import { wsBaseUrl } from './ws-url';

let socketFactory: WebSocketFactory = createUniSocket;
let tokenGetter: () => string | null = () => null;

export const realtime = new RealtimeClient({
  buildUrl: (token) => {
    const loc = typeof location === 'undefined' ? undefined : location;
    return `${wsBaseUrl(import.meta.env.VITE_API_ORIGIN, loc)}?token=${encodeURIComponent(token)}`;
  },
  getToken: () => tokenGetter(),
  refreshToken: () => http.refreshAccessToken(),
  createSocket: (url) => socketFactory(url),
});

/** Gọi sau khi đăng nhập. Bản demo nạp socket giả trước (module demo chỉ có trong build demo). */
export async function startRealtime(getToken: () => string | null): Promise<void> {
  tokenGetter = getToken;
  if (IS_DEMO) socketFactory = (await import('@/demo')).createDemoSocket;
  realtime.start();
}

export function stopRealtime(): void {
  realtime.stop();
}
