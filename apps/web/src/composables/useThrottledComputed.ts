import { onScopeDispose, shallowRef, watch, type Ref } from 'vue';

/**
 * Giống `computed` nhưng giá trị hiển thị chỉ cập nhật tối đa 1 lần mỗi `ms` (leading + trailing).
 * Dùng cho số liệu tính từ dòng WebSocket (50 máy × 1 bản tin/giây): phép tính rẻ, còn re-render thì gom lại.
 */
export function useThrottledComputed<T>(getter: () => T, ms: number): Readonly<Ref<T>> {
  const out = shallowRef(getter());
  let timer: ReturnType<typeof setTimeout> | null = null;
  let last = 0;
  let latest = out.value;

  const flush = () => {
    timer = null;
    last = Date.now();
    out.value = latest;
  };

  watch(getter, (value) => {
    latest = value;
    if (timer) return;
    const wait = ms - (Date.now() - last);
    if (wait <= 0) flush();
    else timer = setTimeout(flush, wait);
  });

  onScopeDispose(() => {
    if (timer) clearTimeout(timer);
  });
  return out;
}
