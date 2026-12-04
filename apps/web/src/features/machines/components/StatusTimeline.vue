<script setup lang="ts">
import type { MachineTimelineSegment } from '@factory-pulse/contracts';
import { computed } from 'vue';
import MachineStatusTag from '@/components/MachineStatusTag.vue';
import { formatDateTime, formatDuration, formatTime } from '@/utils/format';
import { MACHINE_STATUS_META } from '../status';
import { toTimelineBlocks } from '../timeline';

const props = defineProps<{ segments: MachineTimelineSegment[]; now: number }>();

const blocks = computed(() => toTimelineBlocks(props.segments, props.now));
const recent = computed(() => [...blocks.value].reverse().slice(0, 8));
const start = computed(() => blocks.value[0]?.from ?? null);
</script>

<template>
  <div
    v-if="blocks.length === 0"
    class="muted empty"
  >
    Chưa có dữ liệu timeline.
  </div>
  <div v-else>
    <div
      class="bar"
      role="img"
      aria-label="Timeline trạng thái máy"
    >
      <el-tooltip
        v-for="(b, i) in blocks"
        :key="i"
        placement="top"
        :show-after="80"
      >
        <template #content>
          <strong>{{ MACHINE_STATUS_META[b.status].label }}</strong><br>
          {{ formatTime(b.from) }} → {{ b.to ? formatTime(b.to) : 'hiện tại' }} · {{ formatDuration(b.durationMs) }}
        </template>
        <span
          class="seg"
          :style="{ flexGrow: b.percent, background: MACHINE_STATUS_META[b.status].color }"
        />
      </el-tooltip>
    </div>
    <div class="axis muted num">
      <span>{{ formatDateTime(start) }}</span>
      <span>Hiện tại</span>
    </div>

    <ul class="list">
      <li
        v-for="(b, i) in recent"
        :key="i"
      >
        <MachineStatusTag :status="b.status" />
        <span class="num">{{ formatTime(b.from) }} → {{ b.to ? formatTime(b.to) : 'hiện tại' }}</span>
        <span class="muted num">{{ formatDuration(b.durationMs) }}</span>
      </li>
    </ul>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/tokens' as *;

.empty {
  padding: 12px 0;
}

.bar {
  display: flex;
  height: 26px;
  border-radius: 5px;
  overflow: hidden;
  gap: 1px;
  background: $border;
}

.seg {
  flex-basis: 0;
  min-width: 3px;
  transition: filter 0.1s;

  &:hover {
    filter: brightness(1.15);
  }
}

.axis {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  margin-top: 6px;
}

.list {
  list-style: none;
  margin: 14px 0 0;
  padding: 0;

  li {
    display: grid;
    grid-template-columns: 130px 1fr auto;
    align-items: center;
    gap: 10px;
    padding: 7px 0;
    border-top: 1px solid $border;
    font-size: 13px;
  }
}
</style>
