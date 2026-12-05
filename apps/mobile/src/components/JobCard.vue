<template>
  <view
    class="card job"
    hover-class="pressed"
    :data-testid="`job-card-${job.id}`"
    @tap="$emit('open', job)"
  >
    <view class="row">
      <text class="code">
        {{ job.code }}
      </text>
      <JobStatusBadge :status="job.status" />
    </view>
    <view class="row muted small">
      <text>{{ job.productCode }}</text>
      <text>Máy {{ job.machineId }}</text>
    </view>
    <view class="bar">
      <view
        class="fill"
        :style="{ width: `${pct}%` }"
      />
    </view>
    <view class="row muted small">
      <text>{{ job.actualQuantity }} / {{ job.plannedQuantity }}</text>
      <text>{{ pct }}%</text>
    </view>
  </view>
</template>

<script setup lang="ts">
import type { Job } from '@factory-pulse/contracts';
import { computed } from 'vue';
import { progressPercent } from '@/features/jobs/job-actions';
import JobStatusBadge from './JobStatusBadge.vue';

const props = defineProps<{ job: Job }>();
defineEmits<{ open: [job: Job] }>();
const pct = computed(() => progressPercent(props.job));
</script>

<style lang="scss" scoped>
.job {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}
.pressed {
  background: #f4f7fb;
}
.row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.code {
  font-size: 36rpx;
  font-weight: 700;
}
.small {
  font-size: 26rpx;
}
.bar {
  height: 12rpx;
  background: $fp-bg;
  border-radius: 6rpx;
  overflow: hidden;
}
.fill {
  height: 100%;
  background: $fp-blue;
}
</style>
