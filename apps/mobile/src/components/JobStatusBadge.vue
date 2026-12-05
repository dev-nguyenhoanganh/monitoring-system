<template>
  <view
    class="badge"
    :class="meta.tone"
    :data-testid="`job-status-${status}`"
  >
    <text class="symbol">
      {{ meta.symbol }}
    </text>
    <text>{{ meta.label }}</text>
  </view>
</template>

<script setup lang="ts">
import type { JobStatus } from '@factory-pulse/contracts';
import { computed } from 'vue';
import { STATUS_META } from '@/features/jobs/job-actions';

const props = defineProps<{ status: JobStatus }>();
const meta = computed(() => STATUS_META[props.status]);
</script>

<style lang="scss" scoped>
.badge {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  padding: 6rpx 18rpx;
  border-radius: 999rpx;
  font-size: 26rpx;
  font-weight: 600;
  border: 2rpx solid currentColor;
  white-space: nowrap;
}
.symbol {
  font-size: 22rpx;
}
.neutral {
  color: $fp-muted;
}
.success {
  color: $fp-success;
  background: rgba(18, 122, 60, 0.08);
}
.warning {
  color: $fp-warning;
  background: rgba(168, 91, 0, 0.08);
}
.done {
  color: $fp-done;
  background: rgba(68, 84, 106, 0.08);
}
</style>
