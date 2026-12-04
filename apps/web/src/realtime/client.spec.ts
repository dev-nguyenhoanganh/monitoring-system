import type { ClientMessage, ServerMessage } from '@factory-pulse/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RealtimeClient, type RealtimeClientOptions, type WebSocketLike } from './client';
import { status, telemetry } from './test-fixtures';
import type { ServerEventMessage } from './types';

class FakeSocket implements WebSocketLike {
  readyState = 0;
  sent: ClientMessage[] = [];
  closedWith: { code?: number; reason?: string } | null = null;
  onopen: WebSocketLike['onopen'] = null;
  onmessage: WebSocketLike['onmessage'] = null;
  onclose: WebSocketLike['onclose'] = null;
  onerror: WebSocketLike['onerror'] = null;

  constructor(readonly url: string) {}

  send(data: string) {
    this.sent.push(JSON.parse(data) as ClientMessage);
  }

  close(code?: number, reason?: string) {
    this.closedWith = { code, reason };
    this.readyState = 3;
  }

  // ----- điều khiển từ test -----
  open(heartbeatIntervalMs = 15_000) {
    this.readyState = 1;
    this.onopen?.({});
    this.receive({ type: 'WELCOME', id: `w-${Math.random()}`, ts: '', payload: { userId: 'U-2', heartbeatIntervalMs, serverTime: '' } });
  }

  receive(msg: ServerMessage | ServerEventMessage) {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }

  serverClose(code = 1006) {
    this.readyState = 3;
    this.onclose?.({ code });
  }

  frames(type: ClientMessage['type']) {
    return this.sent.filter((m) => m.type === type).map((m) => (m.payload as { channels: string[] }).channels);
  }
}

let sockets: FakeSocket[];
let token: string;
let refreshToken: ReturnType<typeof vi.fn<() => Promise<void>>>;

function makeClient(extra: Partial<RealtimeClientOptions> = {}) {
  return new RealtimeClient({
    buildUrl: (t) => `ws://test/ws?token=${t}`,
    getToken: () => token,
    refreshToken,
    createSocket: (url) => {
      const s = new FakeSocket(url);
      sockets.push(s);
      return s;
    },
    random: () => 1, // delay = đúng trần → dễ tính
    log: () => undefined,
    ...extra,
  });
}

const last = () => sockets[sockets.length - 1]!;

beforeEach(() => {
  vi.useFakeTimers();
  sockets = [];
  token = 'tok-1';
  refreshToken = vi.fn(async () => {
    token = 'tok-2';
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('RealtimeClient – subscription đếm tham chiếu', () => {
  it('chỉ gửi SUBSCRIBE với người đầu tiên và UNSUBSCRIBE khi người cuối huỷ', () => {
    const c = makeClient();
    c.start();
    last().open();

    const off1 = c.subscribe('factory:FAC-001');
    const off2 = c.subscribe('factory:FAC-001');
    expect(last().frames('SUBSCRIBE')).toEqual([['factory:FAC-001']]);

    off1();
    off1(); // gọi lại không làm lệch bộ đếm
    expect(last().frames('UNSUBSCRIBE')).toEqual([]);
    off2();
    expect(last().frames('UNSUBSCRIBE')).toEqual([['factory:FAC-001']]);
    expect(c.activeChannels()).toEqual([]);
  });

  it('subscribe trước khi kết nối: gửi một SUBSCRIBE gộp sau WELCOME', () => {
    const c = makeClient();
    c.subscribe('factory:FAC-001');
    c.subscribe('machine:MCH-001');
    c.start();
    expect(last().sent).toEqual([]);
    last().open();
    expect(last().frames('SUBSCRIBE')).toEqual([['factory:FAC-001', 'machine:MCH-001']]);
  });

  it('sau reconnect gửi lại toàn bộ kênh đang active và phát resync', () => {
    const c = makeClient();
    const resync = vi.fn();
    c.onResync(resync);
    c.start();
    last().open();
    c.subscribe('factory:FAC-001');
    const offM = c.subscribe('machine:MCH-002');
    offM();
    expect(resync).toHaveBeenCalledTimes(1);

    last().serverClose(1006);
    vi.advanceTimersByTime(1_000); // attempt 0 → trần 1s
    expect(sockets).toHaveLength(2);
    last().open();
    expect(last().frames('SUBSCRIBE')).toEqual([['factory:FAC-001']]);
    expect(resync).toHaveBeenCalledTimes(2);
  });

  it('chỉ chuyển message cho handler của kênh khớp', () => {
    const c = makeClient();
    const onM1 = vi.fn();
    const onM2 = vi.fn();
    const onFactory = vi.fn();
    c.subscribe('machine:M1', onM1);
    c.subscribe('machine:M2', onM2);
    c.subscribe('factory:FAC-001', onFactory);
    c.start();
    last().open();
    last().receive(telemetry('M1', 1));
    expect(onM1).toHaveBeenCalledTimes(1);
    expect(onM2).not.toHaveBeenCalled();
    expect(onFactory).toHaveBeenCalledTimes(1);
  });
});

describe('RealtimeClient – dedupe và sequence', () => {
  it('bỏ message trùng id và telemetry có sequence cũ', () => {
    const c = makeClient();
    const handler = vi.fn();
    c.on('MACHINE_TELEMETRY_UPDATED', handler);
    c.start();
    last().open();

    last().receive(telemetry('M1', 5));
    last().receive(telemetry('M1', 5)); // trùng id
    last().receive(telemetry('M1', 4, 'other-id')); // đến muộn
    last().receive(telemetry('M1', 6));
    expect(handler.mock.calls.map(([m]) => m.payload.sequence)).toEqual([5, 6]);
  });

  it('status change cùng sequence với telemetry vẫn được giao', () => {
    const c = makeClient();
    const handler = vi.fn();
    c.on('MACHINE_STATUS_CHANGED', handler);
    c.start();
    last().open();
    last().receive(telemetry('M1', 7));
    last().receive(status('M1', 7));
    last().receive(status('M1', 3));
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('handler ném lỗi không chặn handler khác', () => {
    const c = makeClient();
    const ok = vi.fn();
    c.on('MACHINE_TELEMETRY_UPDATED', () => {
      throw new Error('boom');
    });
    c.on('MACHINE_TELEMETRY_UPDATED', ok);
    c.start();
    last().open();
    last().receive(telemetry('M1', 1));
    expect(ok).toHaveBeenCalledTimes(1);
  });
});

describe('RealtimeClient – reconnect, heartbeat, token', () => {
  it('backoff tăng dần 1s, 2s, 4s… và reset sau khi kết nối ổn định', () => {
    const c = makeClient({ stableAfterMs: 5_000 });
    c.start();
    last().serverClose();
    expect(c.getState()).toMatchObject({ status: 'reconnecting', attempt: 1 });

    vi.advanceTimersByTime(999);
    expect(sockets).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(2);

    last().serverClose();
    vi.advanceTimersByTime(1_999);
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(3);

    last().open();
    expect(c.getState().status).toBe('open');
    expect(c.getState().attempt).toBe(2); // chưa ổn định
    vi.advanceTimersByTime(5_000);
    expect(c.getState().attempt).toBe(0);
  });

  it('watchdog: không nhận gì trong 2 chu kỳ heartbeat → đóng và kết nối lại ("chết im")', () => {
    const c = makeClient();
    c.start();
    last().open(1_000); // heartbeatIntervalMs = 1s → timeout 2s
    const first = last();

    vi.advanceTimersByTime(1_500);
    first.receive({ type: 'HEARTBEAT', id: 'hb-1', ts: '', payload: { serverTime: '' } });
    vi.advanceTimersByTime(1_900);
    expect(first.closedWith).toBeNull(); // heartbeat vừa rồi giữ kết nối sống

    vi.advanceTimersByTime(500); // > 2s im lặng
    expect(first.closedWith?.code).toBe(4000);
    expect(c.getState().status).toBe('reconnecting');
    // Socket cũ (half-open) có gọi onclose muộn cũng không ảnh hưởng.
    first.onclose?.({ code: 1006 });
    vi.advanceTimersByTime(1_000);
    expect(sockets).toHaveLength(2);
  });

  it('close 4402 (token hết hạn): refresh rồi reconnect bằng token mới', async () => {
    const c = makeClient();
    c.start();
    expect(last().url).toContain('token=tok-1');
    last().serverClose(4402);
    expect(refreshToken).toHaveBeenCalledTimes(1);
    // Chờ promise refresh xong rồi tới lượt timer backoff (≤ 1s).
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sockets).toHaveLength(2);
    expect(last().url).toContain('token=tok-2');
  });

  it('refresh của phiên cũ (trước stop/start) không lên lịch reconnect', async () => {
    const releases: Array<() => void> = [];
    refreshToken.mockImplementation(() => new Promise<void>((r) => releases.push(r)));
    const c = makeClient();
    c.start();
    last().serverClose(4402); // phiên 1: refresh đang chạy
    c.stop();
    c.start();
    last().serverClose(4402); // phiên 2: refresh đang chạy
    releases[0]!();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sockets).toHaveLength(2); // refresh phiên 1 xong không mở socket nào
    releases[1]!();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sockets).toHaveLength(3);
  });

  it('WELCOME trùng id ở lần reconnect vẫn mở kết nối và gửi lại SUBSCRIBE', () => {
    const c = makeClient();
    c.subscribe('jobs');
    c.start();
    last().readyState = 1;
    const welcome = { type: 'WELCOME', id: 'w-1', ts: '', payload: { userId: 'U-2', heartbeatIntervalMs: 15_000, serverTime: '' } } as const;
    last().receive(welcome);
    expect(c.getState().status).toBe('open');
    last().serverClose(1006);
    vi.advanceTimersByTime(1_000);
    last().readyState = 1;
    last().receive(welcome);
    expect(c.getState().status).toBe('open');
    expect(last().frames('SUBSCRIBE')).toEqual([['jobs']]);
  });

  it('stop() đóng socket, huỷ timer reconnect và không kết nối lại', () => {
    const c = makeClient();
    c.start();
    last().open();
    const s = last();
    c.stop();
    expect(s.closedWith?.code).toBe(1000);
    expect(c.getState().status).toBe('closed');
    vi.advanceTimersByTime(60_000);
    expect(sockets).toHaveLength(1);
  });

  it('một client chỉ mở một socket dù start() gọi nhiều lần', () => {
    const c = makeClient();
    c.start();
    c.start();
    expect(sockets).toHaveLength(1);
  });

  it('state listener nhận chuỗi connecting → open → reconnecting', () => {
    const c = makeClient();
    const seen: string[] = [];
    c.onState((s) => {
      if (seen[seen.length - 1] !== s.status) seen.push(s.status);
    });
    c.start();
    last().open();
    last().serverClose();
    expect(seen).toEqual(['closed', 'connecting', 'open', 'reconnecting']);
  });
});
