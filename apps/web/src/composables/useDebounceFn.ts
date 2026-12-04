import { onScopeDispose } from 'vue';

/** Trả về hàm chỉ chạy sau `ms` kể từ lần gọi cuối. Timer tự huỷ khi component unmount. */
export function useDebounceFn<A extends unknown[]>(fn: (...args: A) => void, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => clearTimeout(timer);
  onScopeDispose(cancel);
  const run = (...args: A) => {
    cancel();
    timer = setTimeout(() => fn(...args), ms);
  };
  return Object.assign(run, { cancel });
}
