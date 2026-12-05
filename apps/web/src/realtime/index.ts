// Public API của lớp realtime (xem apps/web/README.md, mục "Realtime").
export { installRealtime, realtime, realtimeState, setSocketFactory } from './connection';
// Lõi (client, backoff, dedupe, types) nằm ở package dùng chung @factory-pulse/realtime; ở đây chỉ còn lớp Vue.
export { RealtimeClient } from '@factory-pulse/realtime';
export type {
  EventMessageOf,
  RealtimeClientOptions,
  RealtimeState,
  RealtimeStatus,
  ServerEventMessage,
  WebSocketFactory,
  WebSocketLike,
} from '@factory-pulse/realtime';
export { useRealtime, useRealtimeEvent, useRealtimeState, useResync } from './useRealtime';
