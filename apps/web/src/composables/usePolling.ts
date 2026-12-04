import { onScopeDispose } from 'vue';

/**
 * Gọi `fn` mỗi `ms` khi tab đang hiển thị. Tab ẩn thì dừng; hiện lại thì gọi ngay một lần rồi chạy tiếp.
 * Interval tự huỷ khi component/scope unmount. Dùng tạm cho tới khi có realtime (WebSocket).
 */
export function usePolling(fn: () => unknown, ms: number, opts: { immediate?: boolean } = {}) {
  let timer: ReturnType<typeof setInterval> | undefined;

  const stop = () => {
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
  };
  const start = () => {
    stop();
    timer = setInterval(() => void fn(), ms);
  };
  const onVisibility = () => {
    if (document.visibilityState === 'visible') {
      void fn();
      start();
    } else {
      stop();
    }
  };

  document.addEventListener('visibilitychange', onVisibility);
  if (opts.immediate) void fn();
  if (document.visibilityState !== 'hidden') start();

  onScopeDispose(() => {
    stop();
    document.removeEventListener('visibilitychange', onVisibility);
  });

  return { stop };
}
