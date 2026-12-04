<script setup lang="ts">
withDefaults(
  defineProps<{
    label: string;
    value: string;
    unit?: string;
    /** Dòng phụ dưới giá trị. */
    sub?: string;
    /** Màu dải bên trái + chấm (màu trạng thái hoặc accent). */
    color?: string;
    loading?: boolean;
  }>(),
  { unit: undefined, sub: undefined, color: '#2463a6', loading: false },
);
</script>

<template>
  <div
    class="panel kpi"
    :style="{ '--c': color }"
  >
    <span class="label">
      <span class="dot" />{{ label }}
      <slot name="hint" />
    </span>
    <span
      v-if="loading"
      class="value num skeleton"
    >—</span>
    <span
      v-else
      class="value num"
    >{{ value }}<small v-if="unit"> {{ unit }}</small></span>
    <span
      v-if="sub"
      class="sub"
    >{{ sub }}</span>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/tokens' as *;

.kpi {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px 12px 16px;
  overflow: hidden;

  &::before {
    content: '';
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 3px;
    background: var(--c);
  }
}

.label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: $text-muted;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--c);
  flex-shrink: 0;
}

.value {
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.01em;
  line-height: 1.15;

  small {
    font-size: 13px;
    font-weight: 500;
    color: $text-muted;
  }
}

.skeleton {
  color: $border;
}

.sub {
  font-size: 12px;
  color: $text-muted;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
