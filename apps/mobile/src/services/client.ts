import type { TokenPair } from '@factory-pulse/contracts';
import { API_BASE_URL, IS_DEMO } from '@/config';
import { createApi } from './api';
import { getDeviceId } from './device';
import { createHttpClient, type AuthBridge } from './http';
import { isSimulatedOffline } from '@/demo/network';
import { uniTransport, type Transport } from './transport';

// Bridge được gắn khi session store khởi tạo (tránh import vòng http ↔ Pinia).
let bridge: AuthBridge | null = null;

export function bindAuth(next: AuthBridge): void {
  bridge = next;
}

// Bản demo: request được trả lời bởi mock chạy trong app. `IS_DEMO` là hằng lúc build
// → ở build thường nhánh import động này bị loại bỏ, không kéo mock-server vào bundle.
const baseTransport: Transport = IS_DEMO
  ? (req) => import('@/demo').then(({ demoTransport }) => demoTransport(req))
  : uniTransport;

// "Giả lập mất mạng" (màn Tài khoản, chỉ bản demo): request thất bại như khi rớt mạng thật.
const transport: Transport = (req) =>
  isSimulatedOffline() ? Promise.resolve({ status: 0, data: null }) : baseTransport(req);

export const http = createHttpClient({
  baseUrl: API_BASE_URL,
  transport,
  defaultHeaders: () => ({ 'X-Device-Id': getDeviceId() }),
  auth: {
    getAccessToken: () => bridge?.getAccessToken() ?? null,
    getRefreshToken: () => bridge?.getRefreshToken() ?? null,
    saveTokens: (pair: TokenPair) => bridge?.saveTokens(pair),
    onSessionExpired: () => bridge?.onSessionExpired(),
  },
});

export const api = createApi(http);
