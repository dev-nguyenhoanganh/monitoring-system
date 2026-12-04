import { API_BASE_PATH, type TokenPair } from '@factory-pulse/contracts';
import { createHttpClient, type AuthBridge } from './http-client';

// Bridge được gắn trong main.ts (sau khi có Pinia + Router) để tránh import vòng.
let bridge: AuthBridge | null = null;

export function bindAuth(next: AuthBridge): void {
  bridge = next;
}

export const http = createHttpClient({
  baseURL: import.meta.env.VITE_API_BASE || API_BASE_PATH,
  auth: {
    getAccessToken: () => bridge?.getAccessToken() ?? null,
    getRefreshToken: () => bridge?.getRefreshToken() ?? null,
    saveTokens: (pair: TokenPair) => bridge?.saveTokens(pair),
    onSessionExpired: () => bridge?.onSessionExpired(),
  },
});
