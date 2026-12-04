import { markRaw, onBeforeUnmount, onMounted, shallowRef, type Ref } from 'vue';
import { echarts, type EChartsCoreOption, type EChartsType, type SetOptionOpts } from './echarts';

export interface UseEChartsOptions {
  /**
   * Gom các lần cập nhật trong khoảng này thành một lần `setOption` (leading + trailing).
   * 0 = gom theo `requestAnimationFrame`. Dùng ~500ms cho chart cập nhật theo WebSocket.
   */
  throttleMs?: number;
}

/**
 * Vòng đời một ECharts instance gắn với một element:
 * - tạo đúng 1 instance khi mount (`markRaw` để Vue không biến nó thành reactive proxy — rất chậm và dễ lỗi),
 * - `setOption` incremental (merge) có throttle,
 * - `ResizeObserver` → `resize()`,
 * - `dispose()` khi unmount (tránh rò rỉ canvas/listener khi vào/ra trang nhiều lần).
 */
export function useECharts(el: Ref<HTMLElement | null | undefined>, { throttleMs = 0 }: UseEChartsOptions = {}) {
  const chart = shallowRef<EChartsType | null>(null);
  let pending: { option: EChartsCoreOption; opts?: SetOptionOpts } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let frame: number | null = null;
  let lastFlush = 0;
  let observer: ResizeObserver | null = null;

  function flush() {
    timer = null;
    frame = null;
    if (!chart.value || !pending) return;
    const { option, opts } = pending;
    pending = null;
    lastFlush = Date.now();
    chart.value.setOption(option, opts);
  }

  /** Lên lịch cập nhật. Option mới thay option đang chờ (chỉ giữ bản mới nhất). */
  function setOption(option: EChartsCoreOption, opts?: SetOptionOpts) {
    // Lần cập nhật có notMerge/replaceMerge phải giữ cờ đó dù bị gộp với lần sau.
    pending = { option, opts: opts ?? pending?.opts };
    if (!chart.value) return; // flush khi mount
    if (throttleMs <= 0) {
      frame ??= requestAnimationFrame(flush);
      return;
    }
    if (timer) return;
    const wait = Math.max(0, throttleMs - (Date.now() - lastFlush));
    timer = setTimeout(flush, wait);
  }

  onMounted(() => {
    if (!el.value) return;
    chart.value = markRaw(echarts.init(el.value, undefined, { renderer: 'canvas' }));
    flush();
    observer = new ResizeObserver(() => chart.value?.resize());
    observer.observe(el.value);
  });

  onBeforeUnmount(() => {
    observer?.disconnect();
    if (timer) clearTimeout(timer);
    if (frame !== null) cancelAnimationFrame(frame);
    chart.value?.dispose();
    chart.value = null;
    pending = null;
  });

  return { chart, setOption };
}
