import {
  WS_CLOSE_CODES,
  type ClientMessage,
  type ClientMessageMap,
  type ClientMessageType,
  type ServerEventType,
  type ServerMessage,
  type WsChannel,
} from '@factory-pulse/contracts';
import { computeBackoff, DEFAULT_BACKOFF, type BackoffOptions } from './backoff';
import { messageMatchesChannel } from './channels';
import { RecentIds, SequenceGuard } from './dedupe';
import type { EventMessageOf, RealtimeState, RealtimeStatus, ServerEventMessage } from './types';

/** Phần tối thiểu của WebSocket mà client dùng → test thay bằng fake. */
export interface WebSocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: { code: number; reason?: string }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

export type WebSocketFactory = (url: string) => WebSocketLike;

const WS_OPEN = 1;

export interface RealtimeClientOptions {
  /** Ghép URL kết nối từ access token (token đi qua `?token=`, ADR-0002). */
  buildUrl(token: string): string;
  /** Đọc access token hiện tại lúc mở kết nối → sau khi refresh, lần reconnect kế tiếp dùng token mới. */
  getToken(): string | null;
  /** Server đóng 4401/4402: làm mới access token (qua http client) trước khi kết nối lại. */
  refreshToken(): Promise<unknown>;
  createSocket?: WebSocketFactory;
  backoff?: BackoffOptions;
  random?: () => number;
  /** Chu kỳ HEARTBEAT giả định trước khi nhận WELCOME. */
  defaultHeartbeatMs?: number;
  /** Không nhận message nào trong `heartbeatTolerance × heartbeatIntervalMs` → coi là "chết im". */
  heartbeatTolerance?: number;
  /** Kết nối mở liên tục bao lâu thì coi là ổn định và reset bộ đếm backoff. */
  stableAfterMs?: number;
  dedupeCapacity?: number;
  /** Mặc định console.warn; test có thể tắt. */
  log?: (message: string, detail?: unknown) => void;
}

type Listener<T> = (value: T) => void;

/** Đóng chủ động (heartbeat timeout…) bằng mã riêng để log phía server dễ đọc. */
const CLIENT_RECONNECT_CODE = 4000;

/**
 * Một kết nối WebSocket dùng chung cho cả app (ADR-0002, ROADMAP Phase 2).
 * TypeScript thuần, không phụ thuộc Vue → test được bằng fake WebSocket + fake timers.
 *
 * - Reconnect: exponential backoff + full jitter (1s → 30s), reset khi kết nối ổn định.
 * - Watchdog: không nhận được gì trong ~2 chu kỳ HEARTBEAT → đóng và kết nối lại (phát hiện "chết im").
 * - Subscription đếm tham chiếu: SUBSCRIBE khi có người đầu tiên, UNSUBSCRIBE khi người cuối rời đi; gửi lại sau reconnect.
 * - Dedupe theo envelope `id`, bỏ telemetry/status có `sequence` cũ.
 * - Sau mỗi lần (re)connect phát sự kiện `resync` để store gọi REST lấy snapshot.
 */
export class RealtimeClient {
  private readonly opts: Required<Omit<RealtimeClientOptions, 'createSocket'>> & { createSocket: WebSocketFactory };
  private ws: WebSocketLike | null = null;
  private started = false;
  private heartbeatMs: number;

  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private stableTimer: ReturnType<typeof setTimeout> | null = null;
  private watchdogTimer: ReturnType<typeof setInterval> | null = null;
  /** Mốc hoạt động gần nhất của kết nối hiện tại (mở socket hoặc nhận message). */
  private lastActivity = 0;
  private lastStateEmit = 0;
  private msgSeq = 0;
  /** Tăng mỗi lần start()/stop(): callback async của phiên cũ (ví dụ refresh token) tự bỏ qua. */
  private session = 0;

  private readonly refCounts = new Map<WsChannel, number>();
  private readonly channelHandlers = new Map<WsChannel, Set<Listener<ServerEventMessage>>>();
  private readonly typeHandlers = new Map<ServerEventType, Set<Listener<ServerEventMessage>>>();
  private readonly resyncHandlers = new Set<() => void>();
  private readonly stateListeners = new Set<Listener<RealtimeState>>();

  private readonly recentIds: RecentIds;
  private readonly sequenceGuard = new SequenceGuard();

  private state: RealtimeState = { status: 'closed', attempt: 0, lastMessageAt: null, nextRetryAt: null, lastCloseCode: null };

  constructor(options: RealtimeClientOptions) {
    this.opts = {
      backoff: DEFAULT_BACKOFF,
      random: Math.random,
      defaultHeartbeatMs: 15_000,
      heartbeatTolerance: 2,
      stableAfterMs: 10_000,
      dedupeCapacity: 2_000,
      log: (message, detail) => console.warn(`[realtime] ${message}`, detail ?? ''),
      createSocket: (url) => new WebSocket(url) as unknown as WebSocketLike,
      ...options,
    };
    this.heartbeatMs = this.opts.defaultHeartbeatMs;
    this.recentIds = new RecentIds(this.opts.dedupeCapacity);
  }

  // ---------------------------------------------------------------- vòng đời

  /** Mở kết nối (gọi sau khi login). Gọi lại khi đã chạy thì không làm gì. */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.session++;
    this.setState({ status: 'connecting', attempt: 0, nextRetryAt: null });
    this.connect();
  }

  /** Đóng hẳn (logout). Giữ nguyên danh sách subscription để lần start sau gửi lại. */
  stop(): void {
    this.started = false;
    this.session++;
    this.clearTimers();
    this.teardownSocket(1000, 'client stop');
    this.setState({ status: 'closed', attempt: 0, nextRetryAt: null });
  }

  /** Bỏ qua thời gian chờ backoff và kết nối lại ngay (ví dụ trình duyệt vừa online trở lại). */
  reconnectNow(): void {
    if (!this.started || this.state.status === 'open' || this.state.status === 'connecting') return;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.connect();
  }

  getState(): Readonly<RealtimeState> {
    return this.state;
  }

  get heartbeatIntervalMs(): number {
    return this.heartbeatMs;
  }

  // ---------------------------------------------------------------- API cho consumer

  /**
   * Đăng ký nhận message của một kênh. Trả về hàm huỷ.
   * Nhiều nơi cùng subscribe một kênh chỉ gửi một SUBSCRIBE; UNSUBSCRIBE khi nơi cuối cùng huỷ.
   */
  subscribe(channel: WsChannel, handler?: Listener<ServerEventMessage>): () => void {
    const count = this.refCounts.get(channel) ?? 0;
    this.refCounts.set(channel, count + 1);
    if (handler) addTo(this.channelHandlers, channel, handler);
    if (count === 0) this.sendIfOpen('SUBSCRIBE', { channels: [channel] });

    let active = true;
    return () => {
      if (!active) return; // gọi hai lần không làm lệch bộ đếm
      active = false;
      if (handler) removeFrom(this.channelHandlers, channel, handler);
      const left = (this.refCounts.get(channel) ?? 1) - 1;
      if (left > 0) {
        this.refCounts.set(channel, left);
        return;
      }
      this.refCounts.delete(channel);
      this.sendIfOpen('UNSUBSCRIBE', { channels: [channel] });
    };
  }

  /** Nghe một loại event bất kể kênh (vẫn phải có ai đó subscribe kênh tương ứng). */
  on<K extends ServerEventType>(type: K, handler: Listener<EventMessageOf<K>>): () => void {
    const h = handler as Listener<ServerEventMessage>;
    addTo(this.typeHandlers, type, h);
    return () => removeFrom(this.typeHandlers, type, h);
  }

  /** Gọi sau mỗi lần kết nối (lần đầu và mọi lần reconnect) đã xác thực xong và gửi lại subscription. */
  onResync(handler: () => void): () => void {
    this.resyncHandlers.add(handler);
    return () => this.resyncHandlers.delete(handler);
  }

  onState(listener: Listener<RealtimeState>): () => void {
    this.stateListeners.add(listener);
    listener(this.state);
    return () => this.stateListeners.delete(listener);
  }

  /** Các kênh đang có ít nhất một subscriber (debug/test). */
  activeChannels(): WsChannel[] {
    return [...this.refCounts.keys()];
  }

  // ---------------------------------------------------------------- kết nối

  private connect(): void {
    this.reconnectTimer = null;
    if (!this.started) return;
    const token = this.opts.getToken();
    if (!token) {
      // Chưa/không còn đăng nhập: chờ auth gọi stop()/start().
      this.setState({ status: 'closed', nextRetryAt: null });
      return;
    }
    this.setState({ status: this.state.attempt === 0 && this.state.lastCloseCode === null ? 'connecting' : 'reconnecting', nextRetryAt: null });

    let socket: WebSocketLike;
    try {
      socket = this.opts.createSocket(this.opts.buildUrl(token));
    } catch (err) {
      this.opts.log('không tạo được WebSocket', err);
      this.scheduleReconnect();
      return;
    }
    this.ws = socket;
    this.lastActivity = Date.now();
    this.startWatchdog();

    socket.onmessage = (ev) => {
      if (socket === this.ws) this.handleRaw(ev.data);
    };
    socket.onclose = (ev) => {
      if (socket === this.ws) this.handleClose(ev.code);
    };
    // Lỗi luôn đi kèm close → xử lý ở onclose.
    socket.onerror = () => undefined;
  }

  private handleClose(code: number): void {
    this.ws = null;
    this.clearConnectionTimers();
    this.setState({ lastCloseCode: code });
    if (!this.started) {
      this.setState({ status: 'closed' });
      return;
    }
    if (code === WS_CLOSE_CODES.TOKEN_EXPIRED || code === WS_CLOSE_CODES.UNAUTHENTICATED) {
      // Token hết hạn lúc handshake: refresh qua http client (single-flight) rồi mới kết nối lại.
      // Refresh thất bại hẳn → http client báo hết phiên → auth store clear → stop() được gọi.
      this.setState({ status: 'reconnecting', nextRetryAt: null });
      const session = this.session;
      this.opts
        .refreshToken()
        .catch((err: unknown) => this.opts.log('refresh token cho WebSocket thất bại', err))
        .finally(() => {
          if (session === this.session && this.started && !this.ws && !this.reconnectTimer) this.scheduleReconnect();
        });
      return;
    }
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (!this.started || this.reconnectTimer) return;
    const delay = computeBackoff(this.state.attempt, this.opts.backoff, this.opts.random);
    this.setState({ status: 'reconnecting', attempt: this.state.attempt + 1, nextRetryAt: Date.now() + delay });
    this.reconnectTimer = setTimeout(() => this.connect(), delay);
  }

  /** Bỏ socket hiện tại (không chờ onclose, vì half-open có thể không bao giờ gọi onclose) rồi lên lịch reconnect. */
  private forceReconnect(reason: string): void {
    this.opts.log(`kết nối lại: ${reason}`);
    this.clearConnectionTimers();
    this.teardownSocket(CLIENT_RECONNECT_CODE, reason);
    this.setState({ lastCloseCode: CLIENT_RECONNECT_CODE });
    this.scheduleReconnect();
  }

  private teardownSocket(code: number, reason: string): void {
    const socket = this.ws;
    this.ws = null;
    if (!socket) return;
    socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null;
    try {
      socket.close(code, reason);
    } catch {
      /* socket đang CONNECTING trên một số trình duyệt có thể ném lỗi */
    }
  }

  private startWatchdog(): void {
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    const checkEvery = Math.max(250, Math.min(1_000, Math.floor(this.heartbeatMs / 4)));
    this.watchdogTimer = setInterval(() => {
      const silentFor = Date.now() - this.lastActivity;
      if (silentFor > this.heartbeatMs * this.opts.heartbeatTolerance) {
        this.forceReconnect(`không nhận được message trong ${Math.round(silentFor / 1000)}s (heartbeat timeout)`);
      }
    }, checkEvery);
  }

  // ---------------------------------------------------------------- message

  private handleRaw(data: unknown): void {
    const now = Date.now();
    this.lastActivity = now;
    // lastMessageAt đổi liên tục (50 máy × 1 msg/s) → chỉ báo listener tối đa 1 lần/giây.
    this.state = { ...this.state, lastMessageAt: now };
    if (now - this.lastStateEmit >= 1_000) this.emitState();

    let msg: ServerMessage;
    try {
      msg = JSON.parse(String(data)) as ServerMessage;
    } catch {
      this.opts.log('bỏ message không phải JSON');
      return;
    }
    if (!msg || typeof msg.type !== 'string' || typeof msg.id !== 'string') return;
    // WELCOME là message điều khiển của từng kết nối: không dedupe, kẻo server đánh id theo kết nối
    // làm WELCOME của lần reconnect bị coi là trùng và client không bao giờ sang 'open'.
    if (msg.type !== 'WELCOME' && !this.recentIds.add(msg.id)) return; // trùng

    switch (msg.type) {
      case 'WELCOME':
        this.onWelcome(msg.payload.heartbeatIntervalMs);
        return;
      case 'HEARTBEAT':
      case 'PONG':
      case 'SUBSCRIBED':
      case 'UNSUBSCRIBED':
        return;
      case 'ERROR':
        this.opts.log(`server báo lỗi ${msg.payload.code}: ${msg.payload.message}`);
        return;
      default:
        this.dispatch(msg);
    }
  }

  private onWelcome(heartbeatIntervalMs: number): void {
    if (Number.isFinite(heartbeatIntervalMs) && heartbeatIntervalMs > 0 && heartbeatIntervalMs !== this.heartbeatMs) {
      this.heartbeatMs = heartbeatIntervalMs;
      this.startWatchdog();
    }
    // Kết nối mới: server có thể vừa restart và đếm lại sequence.
    this.sequenceGuard.reset();
    this.setState({ status: 'open', nextRetryAt: null });
    if (this.stableTimer) clearTimeout(this.stableTimer);
    this.stableTimer = setTimeout(() => {
      this.stableTimer = null;
      this.setState({ attempt: 0 });
    }, this.opts.stableAfterMs);

    const channels = this.activeChannels();
    if (channels.length > 0) this.sendIfOpen('SUBSCRIBE', { channels });
    for (const handler of [...this.resyncHandlers]) safeCall(handler, undefined, this.opts.log);
  }

  private dispatch(msg: ServerEventMessage): void {
    if (!this.sequenceGuard.accept(msg)) return; // sequence cũ (đến sai thứ tự)
    const byType = this.typeHandlers.get(msg.type);
    if (byType) for (const h of [...byType]) safeCall(h, msg, this.opts.log);
    for (const [channel, handlers] of this.channelHandlers) {
      if (!messageMatchesChannel(msg, channel)) continue;
      for (const h of [...handlers]) safeCall(h, msg, this.opts.log);
    }
  }

  private sendIfOpen<K extends ClientMessageType>(type: K, payload: ClientMessageMap[K]): void {
    const socket = this.ws;
    // Chưa WELCOME thì chưa gửi: onWelcome sẽ gửi toàn bộ kênh đang active.
    if (!socket || socket.readyState !== WS_OPEN || this.state.status !== 'open') return;
    const message = { type, id: `c-${++this.msgSeq}`, ts: new Date().toISOString(), payload } as ClientMessage;
    socket.send(JSON.stringify(message));
  }

  // ---------------------------------------------------------------- state & timers

  private setState(patch: Partial<RealtimeState>): void {
    this.state = { ...this.state, ...patch };
    this.emitState();
  }

  private emitState(): void {
    this.lastStateEmit = Date.now();
    for (const l of [...this.stateListeners]) safeCall(l, this.state, this.opts.log);
  }

  private clearConnectionTimers(): void {
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    if (this.stableTimer) clearTimeout(this.stableTimer);
    this.watchdogTimer = null;
    this.stableTimer = null;
  }

  private clearTimers(): void {
    this.clearConnectionTimers();
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }
}

function addTo<K, V>(map: Map<K, Set<V>>, key: K, value: V): void {
  let set = map.get(key);
  if (!set) map.set(key, (set = new Set()));
  set.add(value);
}

function removeFrom<K, V>(map: Map<K, Set<V>>, key: K, value: V): void {
  const set = map.get(key);
  if (!set) return;
  set.delete(value);
  if (set.size === 0) map.delete(key);
}

/** Một handler lỗi không được làm hỏng các handler khác hay vòng đời socket. */
function safeCall<T>(fn: (value: T) => void, value: T, log: (m: string, d?: unknown) => void): void {
  try {
    fn(value);
  } catch (err) {
    log('handler ném lỗi', err);
  }
}

export type { RealtimeState, RealtimeStatus };
