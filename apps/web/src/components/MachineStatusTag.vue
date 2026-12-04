<script setup lang="ts">
import type { MachineStatus } from '@factory-pulse/contracts';
import { computed } from 'vue';
import { MACHINE_STATUS_META } from '@/features/machines/status';

const props = withDefaults(defineProps<{ status: MachineStatus; size?: 'default' | 'large' }>(), { size: 'default' });
const meta = computed(() => MACHINE_STATUS_META[props.status]);
</script>

<template>
  <span
    class="status-tag"
    :class="`is-${size}`"
    :style="{ '--c': meta.color }"
    :title="status"
  >
    <span class="dot" />{{ meta.label }}
  </span>
</template>

<style scoped lang="scss">
.status-tag {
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
</style>
