<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { createGradientRenderer, type GradientRenderer } from './gradient-renderer';
import { useBackgroundMotion } from './motion';
import { BACKGROUND_PALETTE } from './palette';

/**
 * Nền gradient động phủ toàn màn hình, nằm sau mọi nội dung (z-index -1, không nhận click).
 *
 * Chi phí được giữ thấp vì nền này chạy suốt phiên làm việc của dashboard:
 * - Render ở 1/2 độ phân giải CSS (gradient mềm, phóng to không thấy khác), tối đa 30 FPS.
 * - Dừng hẳn vòng lặp khi tạm dừng, khi tab bị ẩn, hoặc khi hệ điều hành bật giảm chuyển động.
 * - Đứng yên thì vẫn giữ khung hình cuối (không màn hình trống).
 * - Không có WebGL / mất context → ẩn canvas, nền CSS tĩnh của <html> hiện ra (main.scss).
 */

const RENDER_SCALE = 0.5;
const FRAME_INTERVAL_MS = 1000 / 30;
// Khung hình đầu tiên ở thời điểm "đẹp" thay vì t=0, để nền tĩnh cũng có đủ các mảng màu.
const START_TIME_SEC = 12;

const canvas = ref<HTMLCanvasElement>();
const failed = ref(false);
const { animating } = useBackgroundMotion();

let renderer: GradientRenderer | null = null;
let rafId = 0;
let elapsedSec = START_TIME_SEC;
let lastTs = 0;
let lastFrameTs = 0;
let resizeRaf = 0;

function draw() {
  renderer?.draw(elapsedSec);
}

function frame(ts: number) {
  rafId = requestAnimationFrame(frame);
  if (ts - lastFrameTs < FRAME_INTERVAL_MS) return;
  // Chỉ cộng thời gian lúc đang chạy → tạm dừng rồi chạy tiếp không bị "nhảy cóc".
  elapsedSec += Math.min(ts - lastTs, 100) / 1000;
  lastTs = ts;
  lastFrameTs = ts;
  draw();
}

function start() {
  if (rafId || !renderer || document.hidden) return;
  lastTs = performance.now();
  lastFrameTs = 0;
  rafId = requestAnimationFrame(frame);
}

function stop() {
  if (!rafId) return;
  cancelAnimationFrame(rafId);
  rafId = 0;
}

function sync() {
  if (animating.value && !document.hidden) start();
  else stop();
}

function resize() {
  if (!renderer) return;
  renderer.resize(window.innerWidth, window.innerHeight, RENDER_SCALE);
  // Đổi kích thước canvas sẽ xóa buffer → vẽ lại ngay, kể cả khi đang đứng yên.
  draw();
}

// Kéo cửa sổ bắn rất nhiều sự kiện resize → gộp lại, tối đa một lần mỗi frame.
function scheduleResize() {
  if (resizeRaf) return;
  resizeRaf = requestAnimationFrame(() => {
    resizeRaf = 0;
    resize();
  });
}

/** Tạo renderer và vẽ khung đầu tiên. Dùng lúc mount và khi trình duyệt khôi phục context. */
function init(): boolean {
  if (!canvas.value) return false;
  renderer = createGradientRenderer(canvas.value, BACKGROUND_PALETTE);
  failed.value = !renderer;
  if (!renderer) return false;
  resize();
  sync();
  return true;
}

// GPU reset, driver cập nhật, quá nhiều context... → trình duyệt thu hồi context.
// preventDefault() báo là app muốn khôi phục; trong lúc chờ thì hiện nền CSS tĩnh.
// Tài nguyên GL cũ đã mất cùng context nên không gọi destroy() (loseContext sẽ chặn khôi phục).
function onContextLost(e: Event) {
  e.preventDefault();
  stop();
  renderer = null;
  failed.value = true;
}

function onContextRestored() {
  init();
}

onMounted(() => {
  if (!init() || !canvas.value) return;
  canvas.value.addEventListener('webglcontextlost', onContextLost);
  canvas.value.addEventListener('webglcontextrestored', onContextRestored);
  window.addEventListener('resize', scheduleResize);
  document.addEventListener('visibilitychange', sync);
});

watch(animating, sync);

onBeforeUnmount(() => {
  stop();
  cancelAnimationFrame(resizeRaf);
  window.removeEventListener('resize', scheduleResize);
  document.removeEventListener('visibilitychange', sync);
  canvas.value?.removeEventListener('webglcontextlost', onContextLost);
  canvas.value?.removeEventListener('webglcontextrestored', onContextRestored);
  renderer?.destroy();
  renderer = null;
});
</script>

<template>
  <canvas
    v-show="!failed"
    ref="canvas"
    class="shader-bg"
    aria-hidden="true"
    data-testid="shader-background"
  />
</template>

<style scoped lang="scss">
.shader-bg {
  position: fixed;
  inset: 0;
  z-index: -1;
  // Kích thước do inset quyết định (khớp window.innerWidth/Height dùng cho buffer),
  // không dùng 100vw/100vh vốn lệch khi có scrollbar hoặc thanh địa chỉ mobile co giãn.
  width: 100%;
  height: 100%;
  display: block;
  pointer-events: none;
}
</style>
