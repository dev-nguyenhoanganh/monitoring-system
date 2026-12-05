// Lõi realtime thuần TypeScript (ADR-0002), dùng chung cho apps/web và apps/mobile.
// Không phụ thuộc Vue/DOM: nơi dùng truyền `createSocket` (WebSocket của trình duyệt, uni.connectSocket, socket giả).
export { RealtimeClient } from './client';
export type { RealtimeClientOptions, WebSocketFactory, WebSocketLike } from './client';
export { backoffCeiling, computeBackoff, DEFAULT_BACKOFF } from './backoff';
export type { BackoffOptions } from './backoff';
export { messageMatchesChannel } from './channels';
export { isFreshSequence, RecentIds, SequenceGuard } from './dedupe';
export type { EventMessageOf, RealtimeState, RealtimeStatus, ServerEventMessage } from './types';
