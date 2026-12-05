import type { WebSocketLike } from './client';

// Khai báo lại tối thiểu phía Hub (cùng shape với `@factory-pulse/mock-server/core`, TypeScript so theo cấu trúc)
// thay vì import type: kéo type của mock-server vào sẽ kéo cả type Node, trong khi package này phải chạy được trên UniApp.
export interface HubSocket {
  isOpen(): boolean;
  send(data: string): void;
  close(code: number, reason: string): void;
  terminate(): void;
  ping(): void;
}

export interface HubConnection {
  receive(raw: string): void;
  pong(): void;
  closed(): void;
}

export interface HubLike {
  connect(ws: HubSocket, token: string | null): HubConnection | null;
}

const CONNECTING = 0;
const OPEN = 1;
const CLOSED = 3;

/** Mọi "gói tin" đi qua hàng đợi task → bất đồng bộ và giữ thứ tự, giống WebSocket thật. */
const later = (fn: () => void) => setTimeout(fn, 0);

/**
 * WebSocket giả nối thẳng realtime client với Hub của mock-server trong cùng tab.
 * Hub vẫn xác thực `?token=`, gửi WELCOME/HEARTBEAT, kiểm tra quyền kênh như server thật,
 * nên realtime client (reconnect, resync, dedupe) chạy y nguyên.
 */
export class DemoSocket implements WebSocketLike {
  readyState = CONNECTING;
  onopen: WebSocketLike['onopen'] = null;
  onmessage: WebSocketLike['onmessage'] = null;
  onclose: WebSocketLike['onclose'] = null;
  onerror: WebSocketLike['onerror'] = null;
  private connection: HubConnection | null = null;

  constructor(url: string, hub: HubLike) {
    const token = new URL(url, 'http://localhost').searchParams.get('token');
    later(() => {
      if (this.readyState !== CONNECTING) return; // client đã close() trước khi "kết nối" xong
      this.readyState = OPEN;
      this.onopen?.({});
      this.connection = hub.connect(this.serverSide(), token);
    });
  }

  send(data: string): void {
    if (this.readyState === OPEN) later(() => this.connection?.receive(data));
  }

  close(code = 1000, reason = ''): void {
    this.finish(code, reason);
  }

  /** Đầu bên kia của "dây": Hub gửi/đóng qua đây. */
  private serverSide(): HubSocket {
    return {
      isOpen: () => this.readyState === OPEN,
      send: (data) =>
        later(() => {
          if (this.readyState === OPEN) this.onmessage?.({ data });
        }),
      close: (code, reason) => this.finish(code, reason),
      terminate: () => this.finish(1006, ''),
      ping: () => this.connection?.pong(),
    };
  }

  private finish(code: number, reason: string): void {
    if (this.readyState === CLOSED) return;
    this.readyState = CLOSED;
    this.connection?.closed();
    later(() => this.onclose?.({ code, reason }));
  }
}
