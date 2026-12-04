// Public API của lớp realtime (xem apps/web/README.md, mục "Realtime").
export { installRealtime, realtime, realtimeState, setSocketFactory } from './connection';
export { RealtimeClient } from './client';
export type { RealtimeClientOptions, WebSocketFactory, WebSocketLike } from './client';
export type { EventMessageOf, RealtimeState, RealtimeStatus, ServerEventMessage } from './types';
export { useRealtime, useRealtimeEvent, useRealtimeState, useResync } from './useRealtime';
