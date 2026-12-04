<script setup lang="ts">
import { ref, watch } from 'vue';
import type { EChartsCoreOption, SetOptionOpts } from './echarts';
import { useECharts } from './useECharts';

const props = withDefaults(
  defineProps<{
    option: EChartsCoreOption;
    /** Chiều cao vùng vẽ (CSS). */
    height?: string;
    /** Xem `useECharts`: 0 = theo animation frame. */
    throttleMs?: number;
    /** Ghi đè hoàn toàn thay vì merge (dùng khi số series thay đổi). */
    notMerge?: boolean;
    loading?: boolean;
    /** Nhãn cho trình đọc màn hình. */
    ariaLabel?: string;
  }>(),
  { height: '280px', throttleMs: 0, notMerge: false, loading: false, ariaLabel: undefined },
);

const el = ref<HTMLDivElement | null>(null);
const { setOption } = useECharts(el, { throttleMs: props.throttleMs });

watch(
  () => props.option,
  (option) => setOption(option, { notMerge: props.notMerge, lazyUpdate: true } satisfies SetOptionOpts),
  { immediate: true },
);
</script>

<template>
  <div
    v-loading="loading"
    class="base-chart"
    :style="{ height }"
  >
    <div
      ref="el"
      class="canvas"
      role="img"
      :aria-label="ariaLabel"
    />
  </div>
</template>

<style scoped>
.base-chart {
  position: relative;
  width: 100%;
}

.canvas {
  position: absolute;
  inset: 0;
}
</style>
