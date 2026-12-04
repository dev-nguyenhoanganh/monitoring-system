import {
  WS_CLOSE_CODES,
  type AccessTokenClaims,
  type ClientMessage,
  type ServerMessage,
  type ServerMessageMap,
  type ServerMessageType,
  type WsChannel,
} from '@factory-pulse/contracts';
import { verifyJwt } from '../auth/jwt';
import { getChaos, roll } from '../chaos';
import { config } from '../config';
import type { EventBus } from '../domain/events';
import type { Store } from '../domain/store';
import { newId, nowIso } from '../util';

/**
 * Phần tối thiểu của một kết nối mà Hub cần. Hub không biết transport:
 * - Server Node: `ws-gateway.ts` bọc socket của thư viện `ws`.
 * - Bản demo web: socket giả trong cùng tab (apps/web/src/demo).
 */
export interface HubSocket {
  isOpen(): boolean;
  send(data: string): void;
  close(code: number, reason: string): void;
  /** Cắt ngay, không bắt tay đóng (giống mất mạng). */
  terminate(): void;
  /** Ping tầng protocol; transport gọi `HubConnection.pong()` khi nhận pong. */
  ping(): void;
}

/** Transport báo lại cho Hub những gì xảy ra trên kết nối. */
export interface HubConnection {
  receive(raw: string): void;
  pong(): void;
  closed(): void;
}

interface Client {
  id: string;
  ws: HubSocket;
  user: AccessTokenClaims;
  channels: Set<WsChannel>;
  /** Trả lời ping của ws (tầng protocol) trong chu kỳ heartbeat vừa rồi. */
  alive: boolean;
  /** Chaos "chết im": socket vẫn mở nhưng server không gửi gì nữa. */
  silenced: boolean;
}

const CHANNEL_RE = /^(factory:[\w-]+|machine:[\w-]+|jobs)$/;

/**
 * WebSocket hub:
 * - Xác thực bằng `?token=<accessToken>` lúc handshake (chỉ kiểm tra 1 lần khi kết nối).
 * - Client SUBSCRIBE/UNSUBSCRIBE theo kênh; server kiểm tra quyền factory/máy.
 * - Gửi HEARTBEAT định kỳ; dùng ping/pong của ws để dọn kết nối chết.
 * - Chaos: gửi trùng, gửi trễ (sai thứ tự), ngắt kết nối, "chết im".
 */
export class Hub {
  private readonly clients = new Map<string, Client>();
  private readonly timers: NodeJS.Timeout[] = [];
  /** Timer của message bị chaos giữ lại, cần dọn khi close(). */
  private readonly delayed = new Set<NodeJS.Timeout>();
  private lastChaosDisconnect = Date.now();

  constructor(
    private readonly store: Store,
    bus: EventBus,
  ) {
    bus.subscribe((event) => this.broadcast(event.type, event.payload, event.channels));
    this.timers.push(setInterval(() => this.heartbeat(), config.heartbeatIntervalMs));
    this.timers.push(setInterval(() => this.chaosDisconnect(), 1000));
  }

  clientCount(): number {
    return this.clients.size;
  }

  dropAll(): number {
    const n = this.clients.size;
    for (const client of this.clients.values()) client.ws.terminate();
    return n;
  }

  close(): void {
    for (const t of this.timers) clearInterval(t);
    for (const t of this.delayed) clearTimeout(t);
    this.delayed.clear();
    for (const client of this.clients.values()) client.ws.close(WS_CLOSE_CODES.SERVER_SHUTDOWN, 'server shutdown');
  }

  /**
   * Kết nối mới (token lấy từ `?token=` lúc handshake). Token không hợp lệ → đóng socket và trả `null`;
   * hợp lệ → gửi WELCOME và trả `HubConnection` để transport chuyển message/pong/close vào.
   */
  connect(ws: HubSocket, token: string | null): HubConnection | null {
    const result = token ? verifyJwt(token, config.jwtSecret) : null;
    if (!result || !result.ok) {
      const expired = result && !result.ok && result.reason === 'EXPIRED';
      ws.close(expired ? WS_CLOSE_CODES.TOKEN_EXPIRED : WS_CLOSE_CODES.UNAUTHENTICATED, expired ? 'token expired' : 'unauthenticated');
      return null;
    }

    const client: Client = { id: newId(), ws, user: result.claims, channels: new Set(), alive: true, silenced: false };
    this.clients.set(client.id, client);
    if (config.logRequests) console.log(`[ws] + ${client.user.username} (${this.clients.size} clients)`);

    this.send(client, 'WELCOME', {
      userId: client.user.sub,
      heartbeatIntervalMs: config.heartbeatIntervalMs,
      serverTime: nowIso(),
    });

    return {
      receive: (raw) => this.onMessage(client, raw),
      pong: () => (client.alive = true),
      closed: () => {
        this.clients.delete(client.id);
        if (config.logRequests) console.log(`[ws] - ${client.user.username} (${this.clients.size} clients)`);
      },
    };
  }

  private onMessage(client: Client, raw: string): void {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw) as ClientMessage;
    } catch {
      this.send(client, 'ERROR', { code: 'INVALID_MESSAGE', message: 'Message không phải JSON' });
      return;
    }
    const requestId = typeof msg?.id === 'string' ? msg.id : undefined;

    switch (msg?.type) {
      case 'PING':
        this.send(client, 'PONG', msg.payload?.nonce ? { nonce: msg.payload.nonce } : {});
        return;
      case 'SUBSCRIBE':
      case 'UNSUBSCRIBE': {
        const channels = Array.isArray(msg.payload?.channels) ? msg.payload.channels : null;
        if (!channels || channels.some((c) => typeof c !== 'string' || !CHANNEL_RE.test(c))) {
          this.send(client, 'ERROR', { code: 'INVALID_MESSAGE', message: 'payload.channels không hợp lệ', ...(requestId ? { requestId } : {}) });
          return;
        }
        if (msg.type === 'UNSUBSCRIBE') {
          for (const c of channels) client.channels.delete(c);
          this.send(client, 'UNSUBSCRIBED', { channels });
          return;
        }
        const forbidden = channels.filter((c) => !this.canSubscribe(client.user, c));
        if (forbidden.length > 0) {
          this.send(client, 'ERROR', {
            code: 'FORBIDDEN_CHANNEL',
            message: `Không có quyền: ${forbidden.join(', ')}`,
            ...(requestId ? { requestId } : {}),
          });
        }
        const allowed = channels.filter((c) => !forbidden.includes(c));
        for (const c of allowed) client.channels.add(c);
        if (allowed.length > 0) this.send(client, 'SUBSCRIBED', { channels: allowed });
        return;
      }
      default:
        this.send(client, 'ERROR', {
          code: 'INVALID_MESSAGE',
          message: `type không hỗ trợ: ${String((msg as { type?: unknown })?.type)}`,
          ...(requestId ? { requestId } : {}),
        });
    }
  }

  private canSubscribe(user: AccessTokenClaims, channel: WsChannel): boolean {
    if (channel === 'jobs') return true;
    const [kind, id] = channel.split(':') as [string, string];
    if (kind === 'factory') return user.factoryIds.includes(id);
    const machine = this.store.machines.get(id);
    return machine !== undefined && this.store.canAccessMachine(user, machine);
  }

  private broadcast<K extends ServerMessageType>(type: K, payload: ServerMessageMap[K], channels: WsChannel[]): void {
    const message = { type, id: newId(), ts: nowIso(), payload } as ServerMessage;
    for (const client of this.clients.values()) {
      if (!channels.some((c) => client.channels.has(c))) continue;
      // Kênh factory/jobs rộng hơn quyền của operator → lọc thêm theo quyền xem máy.
      const machineId = (payload as { machineId?: unknown }).machineId;
      if (typeof machineId === 'string' && !this.canSeeMachine(client, machineId)) continue;
      // Kết quả sync chỉ gửi cho đúng thiết bị đã sync (và quản lý).
      if (type === 'SYNC_COMPLETED' && !this.canSeeSync(client, (payload as ServerMessageMap['SYNC_COMPLETED']).deviceId)) continue;
      this.deliver(client, message);
    }
  }

  private canSeeSync(client: Client, deviceId: string): boolean {
    const { roles } = client.user;
    return roles.includes('ADMIN') || roles.includes('SUPERVISOR') || client.user.deviceId === deviceId;
  }

  private canSeeMachine(client: Client, machineId: string): boolean {
    const machine = this.store.machines.get(machineId);
    return machine !== undefined && this.store.canAccessMachine(client.user, machine);
  }

  private send<K extends ServerMessageType>(client: Client, type: K, payload: ServerMessageMap[K]): void {
    this.deliver(client, { type, id: newId(), ts: nowIso(), payload } as ServerMessage, false);
  }

  private deliver(client: Client, message: ServerMessage, allowChaos = true): void {
    if (client.silenced || !client.ws.isOpen()) return;
    const data = JSON.stringify(message);
    const chaos = getChaos().ws;

    if (allowChaos && roll(chaos.outOfOrderRate)) {
      const timer = setTimeout(() => {
        this.delayed.delete(timer);
        if (!client.silenced && client.ws.isOpen()) client.ws.send(data);
      }, chaos.outOfOrderDelayMs);
      this.delayed.add(timer);
      return;
    }
    client.ws.send(data);
    if (allowChaos && roll(chaos.duplicateRate)) client.ws.send(data);
  }

  private heartbeat(): void {
    for (const client of this.clients.values()) {
      if (!client.alive) {
        client.ws.terminate();
        continue;
      }
      client.alive = false;
      // Client bị "chết im": server không ping và không gửi HEARTBEAT nhưng cũng không đóng socket.
      // Client phải tự phát hiện bằng timeout heartbeat rồi chủ động reconnect.
      if (client.silenced) {
        client.alive = true;
        continue;
      }
      client.ws.ping();
      this.send(client, 'HEARTBEAT', { serverTime: nowIso() });
    }
  }

  private chaosDisconnect(): void {
    const { enabled, ws } = getChaos();
    if (!enabled || ws.disconnectEverySec <= 0) return;
    if (Date.now() - this.lastChaosDisconnect < ws.disconnectEverySec * 1000) return;
    this.lastChaosDisconnect = Date.now();
    const candidates = [...this.clients.values()].filter((c) => !c.silenced);
    const victim = candidates[Math.floor(Math.random() * candidates.length)];
    if (!victim) return;
    if (ws.disconnectMode === 'silent') {
      victim.silenced = true;
      console.log(`[ws] chaos: silence ${victim.user.username}`);
    } else {
      victim.ws.terminate();
      console.log(`[ws] chaos: terminate ${victim.user.username}`);
    }
  }
}
