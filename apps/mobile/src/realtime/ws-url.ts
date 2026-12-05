import { WS_PATH } from '@factory-pulse/contracts';

/**
 * URL WebSocket (token qua `?token=` vì handshake không set được header, ADR-0002).
 * - App: từ `VITE_API_ORIGIN` (http → ws).
 * - H5 dev: cùng host, `/ws` đi qua proxy của Vite.
 */
export function wsBaseUrl(apiOrigin: string | undefined, location?: { protocol: string; host: string }): string {
  if (apiOrigin) return `${apiOrigin.replace(/^http/, 'ws').replace(/\/$/, '')}${WS_PATH}`;
  if (location) return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${WS_PATH}`;
  return `ws://localhost:4000${WS_PATH}`;
}
