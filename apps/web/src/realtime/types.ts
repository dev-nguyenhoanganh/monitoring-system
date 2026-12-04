import type { ServerEventMap, ServerEventType, WsEnvelope } from '@factory-pulse/contracts';

/** Message sự kiện nghiệp vụ (không gồm WELCOME/HEARTBEAT/…). `switch (msg.type)` tự thu hẹp payload. */
export type ServerEventMessage = { [K in ServerEventType]: WsEnvelope<K, ServerEventMap[K]> }[ServerEventType];

export type EventMessageOf<K extends ServerEventType> = WsEnvelope<K, ServerEventMap[K]>;

export type RealtimeStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';

export interface RealtimeState {
  status: RealtimeStatus;
  /** Số lần reconnect liên tiếp chưa thành công ổn định (về 0 khi kết nối ổn định). */
  attempt: number;
  /** epoch ms của message gần nhất (mọi loại, kể cả HEARTBEAT). */
  lastMessageAt: number | null;
  /** epoch ms dự kiến thử kết nối lại (khi status = 'reconnecting'). */
  nextRetryAt: number | null;
  /** Mã close gần nhất, để debug (4402 = token hết hạn…). */
  lastCloseCode: number | null;
}
