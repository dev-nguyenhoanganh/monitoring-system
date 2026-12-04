<script setup lang="ts">
import { VideoPause, VideoPlay } from '@element-plus/icons-vue';
import { computed } from 'vue';
import { useBackgroundMotion } from './motion';

/**
 * Nút tạm dừng / chạy lại nền động. taste-skill: animation chạy quá 5 giây phải có nút dừng.
 * `variant="dark"` cho header tối, `light` cho nền sáng (trang login).
 */
withDefaults(defineProps<{ variant?: 'dark' | 'light' }>(), { variant: 'dark' });

const { animating, reducedMotion, toggle } = useBackgroundMotion();

const label = computed(() => {
  if (reducedMotion.value) return 'Nền đứng yên vì hệ thống đang bật giảm chuyển động';
  return animating.value ? 'Tạm dừng nền động' : 'Chạy nền động';
});
</script>

<template>
  <el-tooltip
    :content="label"
    placement="bottom"
  >
    <button
      type="button"
      class="motion-toggle"
      :class="variant"
      :aria-label="label"
      :aria-pressed="!animating"
      :disabled="reducedMotion"
      data-testid="motion-toggle"
      @click="toggle"
    >
      <el-icon :size="18">
        <VideoPause v-if="animating" />
        <VideoPlay v-else />
      </el-icon>
    </button>
  </el-tooltip>
</template>

<style scoped lang="scss">
@use '@/styles/tokens' as *;

.motion-toggle {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  cursor: pointer;
  transition:
    background 0.15s,
    color 0.15s;

  &:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }

  &.dark {
    color: $sidebar-text;

    &:hover:not(:disabled) {
      background: rgb(255 255 255 / 10%);
      color: #fff;
    }
  }

  &.light {
    @include glass-surface(0.55);
    color: $text;

    &:hover:not(:disabled) {
      background-color: rgb(255 255 255 / 80%);
    }
  }

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }
}
</style>
