import type { WebSocketLike } from '@factory-pulse/realtime';

const CONNECTING = 0;
const OPEN = 1;
const CLOSED = 3;

/**
 * Bọc `uni.connectSocket` (SocketTask) thành `WebSocketLike` mà RealtimeClient dùng chung với web.
 * Trên App không có `WebSocket` của trình duyệt; SocketTask có API dạng callback riêng (onOpen/onMessage/...).
 */
export function createUniSocket(url: string): WebSocketLike {
  const socket: WebSocketLike & { readyState: number } = {
    readyState: CONNECTING,
    onopen: null,
    onmessage: null,
    onclose: null,
    onerror: null,
    send: (data) => {
      if (socket.readyState === OPEN) task.send({ data });
    },
    close: (code = 1000, reason = '') => {
      if (socket.readyState === CLOSED) return;
      task.close({ code, reason });
    },
  };

  // `complete` bắt buộc để uni trả về SocketTask (không phải Promise).
  const task = uni.connectSocket({ url, complete: () => undefined });
  task.onOpen(() => {
    socket.readyState = OPEN;
    socket.onopen?.({});
  });
  task.onMessage((res) => socket.onmessage?.({ data: res.data }));
  // Phát onclose đúng một lần: có nền tảng chỉ bắn onError (không bắn onClose) khi kết nối thất bại,
  // khi đó RealtimeClient vẫn phải nhận onclose để lên lịch reconnect.
  const closeOnce = (code: number, reason: string) => {
    if (socket.readyState === CLOSED) return;
    socket.readyState = CLOSED;
    socket.onclose?.({ code, reason });
  };
  task.onError((err) => {
    socket.onerror?.(err);
    if (socket.readyState === CONNECTING) closeOnce(1006, 'connect failed');
  });
  task.onClose((res) => {
    const r = res as { code?: number; reason?: string };
    closeOnce(r.code ?? 1006, r.reason ?? '');
  });
  return socket;
}
