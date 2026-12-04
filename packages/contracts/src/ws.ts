import type { IsoDateTime } from './common';
import type { AndonAlert } from './andon';
import type { Job } from './job';
import type { MachineStatus, MachineTelemetry } from './machine';

/**
 * Envelope chung cho mọi message WebSocket (ADR-0002).
 * Raw WebSocket + JSON, không dùng STOMP.
 */
export interface WsEnvelope<TType extends string = string, TPayload = unknown> {
  type: TType;
  /** Id duy nhất của message, dùng để dedupe. */
  id: string;
  ts: IsoDateTime;
  payload: TPayload;
}

/**
 * Kênh subscribe:
 * - `factory:{factoryId}` – mọi sự kiện máy/andon của factory
 * - `machine:{machineId}` – sự kiện của một máy
 * - `jobs` – thay đổi trạng thái Job trong các factory được phép
 */
export type WsChannel = `factory:${string}` | `machine:${string}` | 'jobs';

// ---------- Server → Client ----------

export interface MachineStatusChangedPayload {
  machineId: string;
  factoryId: string;
  previousStatus: MachineStatus;
  status: MachineStatus;
  /** sequence của telemetry gây ra thay đổi. */
  sequence: number;
  changedAt: IsoDateTime;
}

export interface SyncCompletedPayload {
  deviceId: string;
  synced: number;
  conflicts: number;
  failed: number;
}

export interface ServerEventMap {
  MACHINE_STATUS_CHANGED: MachineStatusChangedPayload;
  MACHINE_TELEMETRY_UPDATED: MachineTelemetry;
  ANDON_ALERT_CREATED: AndonAlert;
  /** Không có trong danh sách event của SRS FR-05; thêm để các dashboard khác cập nhật khi có người acknowledge. */
  ANDON_ALERT_ACKNOWLEDGED: AndonAlert;
  ANDON_ALERT_RESOLVED: AndonAlert;
  JOB_STATUS_CHANGED: Job;
  SYNC_COMPLETED: SyncCompletedPayload;
}

export interface ServerControlMap {
  /** Gửi ngay sau khi kết nối được xác thực. */
  WELCOME: { userId: string; heartbeatIntervalMs: number; serverTime: IsoDateTime };
  /** Server gửi định kỳ; client không nhận được trong ~2 chu kỳ thì coi như kết nối chết. */
  HEARTBEAT: { serverTime: IsoDateTime };
  PONG: { nonce?: string };
  SUBSCRIBED: { channels: WsChannel[] };
  UNSUBSCRIBED: { channels: WsChannel[] };
  ERROR: { code: WsErrorCode; message: string; requestId?: string };
}

export type WsErrorCode = 'INVALID_MESSAGE' | 'FORBIDDEN_CHANNEL' | 'TOKEN_EXPIRED' | 'UNAUTHENTICATED';

export type ServerMessageMap = ServerEventMap & ServerControlMap;
export type ServerMessageType = keyof ServerMessageMap;
export type ServerEventType = keyof ServerEventMap;

/** Union có phân biệt theo `type` → `switch (msg.type)` sẽ tự thu hẹp kiểu payload. */
export type ServerMessage = {
  [K in ServerMessageType]: WsEnvelope<K, ServerMessageMap[K]>;
}[ServerMessageType];

// ---------- Client → Server ----------

export interface ClientMessageMap {
  SUBSCRIBE: { channels: WsChannel[] };
  UNSUBSCRIBE: { channels: WsChannel[] };
  PING: { nonce?: string };
}

export type ClientMessageType = keyof ClientMessageMap;

export type ClientMessage = {
  [K in ClientMessageType]: WsEnvelope<K, ClientMessageMap[K]>;
}[ClientMessageType];

/** Mã đóng kết nối tuỳ biến (4000–4999 dành cho ứng dụng). */
export const WS_CLOSE_CODES = {
  UNAUTHENTICATED: 4401,
  TOKEN_EXPIRED: 4402,
  SERVER_SHUTDOWN: 4500,
} as const;

/** Đường dẫn WS. Token truyền qua query `?token=` vì browser/UniApp không set được header khi handshake. */
export const WS_PATH = '/ws';
