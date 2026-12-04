<script setup lang="ts">
import type { Component } from 'vue';

/** Tag trạng thái dạng "pill": màu + chữ (+ icon tuỳ chọn) để không chỉ dựa vào màu. */
withDefaults(defineProps<{ label: string; color: string; icon?: Component; size?: 'default' | 'large'; title?: string }>(), {
  icon: undefined,
  size: 'default',
  title: undefined,
});
</script>

<template>
  <span
    class="pill"
    :class="`is-${size}`"
    :style="{ '--c': color }"
    :title="title"
  >
    <el-icon
      v-if="icon"
      class="ico"
    ><component :is="icon" /></el-icon>
    <span
      v-else
      class="dot"
    />{{ label }}
  </span>
</template>

<style scoped lang="scss">
.pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 9px 2px 7px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  line-height: 20px;
  white-space: nowrap;
  color: var(--c);
  background: color-mix(in srgb, var(--c) 11%, white);
  border: 1px solid color-mix(in srgb, var(--c) 28%, white);

  &.is-large {
    font-size: 14px;
    padding: 4px 12px 4px 10px;
  }
}

.dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--c);
}

.ico {
  font-size: 14px;
}
</style>
