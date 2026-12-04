import { computed, ref } from 'vue';
import { useIsPhone, useMediaQuery } from '@/composables/useMediaQuery';
import { readJson, writeJson } from '@/utils/storage';

const PAUSED_KEY = 'fp.bgMotionPaused';
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/**
 * Lựa chọn của người dùng, dùng chung cho cả app (header và trang login cùng một nút).
 * `null` = chưa chọn lần nào → theo mặc định của thiết bị.
 */
const userPaused = ref<boolean | null>(readJson<boolean>(PAUSED_KEY));

export interface MotionInputs {
  userPaused: boolean | null;
  reducedMotion: boolean;
  phone: boolean;
}

/**
 * Nền có chạy animation không.
 * - Hệ điều hành bật giảm chuyển động → luôn đứng yên (không cho bật lại).
 * - Người dùng đã chọn → theo lựa chọn đó.
 * - Chưa chọn: desktop chạy, điện thoại đứng yên (tiết kiệm pin/GPU, taste-skill: "static fallbacks for phones").
 */
export function resolveAnimating({ userPaused, reducedMotion, phone }: MotionInputs): boolean {
  if (reducedMotion) return false;
  if (userPaused !== null) return !userPaused;
  return !phone;
}

export function useBackgroundMotion() {
  const reducedMotion = useMediaQuery(REDUCED_MOTION_QUERY);
  const phone = useIsPhone();
  const animating = computed(() =>
    resolveAnimating({ userPaused: userPaused.value, reducedMotion: reducedMotion.value, phone: phone.value }),
  );

  function toggle() {
    if (reducedMotion.value) return;
    userPaused.value = animating.value;
    writeJson(PAUSED_KEY, userPaused.value);
  }

  return { animating, reducedMotion, toggle };
}
