import { onScopeDispose } from 'vue';

/**
 * Gọi `fn` mỗi `ms` khi tab đang hiển thị. Tab ẩn thì dừng; hiện lại thì gọi ngay một lần rồi chạy tiếp.
 * Interval tự huỷ khi component/scope unmount. Dùng tạm cho tới khi có realtime (WebSocket).
 * Lần gọi trước chưa xong (request chậm hơn `ms`) thì bỏ qua tick, tránh request chồng nhau.
 */
export function usePolling(fn: () => unknown, ms: number, opts: { immediate?: boolean } = {}) {
  let timer: ReturnType<typeof setInterval> | undefined;
  let inFlight = false;

  const tick = () => {
    if (inFlight) return;
    inFlight = true;
    void Promise.resolve()
      .then(fn)
      .catch(() => undefined)
      .finally(() => {
        inFlight = false;
      });
  };

  const stop = () => {
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
  };
  const start = () => {
    stop();
    timer = setInterval(tick, ms);
  };
  const onVisibility = () => {
    if (document.visibilityState === 'visible') {
      tick();
      start();
    } else {
      stop();
    }
  };

  document.addEventListener('visibilitychange', onVisibility);
  if (opts.immediate) tick();
  if (document.visibilityState !== 'hidden') start();

  onScopeDispose(() => {
    stop();
    document.removeEventListener('visibilitychange', onVisibility);
  });

  return { stop };
}
