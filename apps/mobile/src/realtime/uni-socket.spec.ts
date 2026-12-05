import { afterEach, describe, expect, it, vi } from 'vitest';
import { createUniSocket } from './uni-socket';

/** SocketTask giả: giữ callback để test bắn sự kiện theo ý muốn. */
function fakeTask() {
  const h: Record<string, (arg?: unknown) => void> = {};
  const task = {
    onOpen: (fn: () => void) => (h.open = fn),
    onMessage: (fn: (r: unknown) => void) => (h.message = fn),
    onError: (fn: (e: unknown) => void) => (h.error = fn),
    onClose: (fn: (r: unknown) => void) => (h.close = fn),
    send: vi.fn(),
    close: vi.fn(),
  };
  vi.stubGlobal('uni', { connectSocket: () => task });
  return { task, h };
}

afterEach(() => vi.unstubAllGlobals());

describe('createUniSocket', () => {
  it('chỉ gửi khi OPEN và chuyển tiếp message', () => {
    const { task, h } = fakeTask();
    const s = createUniSocket('ws://x/ws');
    const onmessage = vi.fn();
    s.onmessage = onmessage;
    s.send('early');
    expect(task.send).not.toHaveBeenCalled();
    h.open!();
    s.send('hi');
    expect(task.send).toHaveBeenCalledWith({ data: 'hi' });
    h.message!({ data: '{"a":1}' });
    expect(onmessage).toHaveBeenCalledWith({ data: '{"a":1}' });
  });

  it('lỗi lúc đang kết nối vẫn phát onclose đúng một lần', () => {
    const { h } = fakeTask();
    const s = createUniSocket('ws://x/ws');
    const onclose = vi.fn();
    s.onclose = onclose;
    h.error!({ errMsg: 'fail' });
    h.close!({ code: 1006 });
    expect(onclose).toHaveBeenCalledTimes(1);
    expect(s.readyState).toBe(3);
  });
});
