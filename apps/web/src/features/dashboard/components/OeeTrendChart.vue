<script setup lang="ts">
import type { OeeResult } from '@factory-pulse/contracts';
import { computed } from 'vue';
import BaseChart from '@/charts/BaseChart.vue';
import { BASE_OPTION, CHART_INK, SERIES_COLORS, type EChartsCoreOption } from '@/charts/echarts';
import { axisTime, percentAxis } from './axes';

/** `allKeys`: toàn bộ line theo thứ tự cố định → màu đi theo line, không đổi khi lọc. */
const props = defineProps<{ results: readonly OeeResult[]; allKeys: readonly string[]; loading?: boolean }>();

const option = computed<EChartsCoreOption>(() => ({
  ...BASE_OPTION,
  grid: { left: 44, right: 16, top: 36, bottom: 28 },
  legend: { top: 0, right: 0, icon: 'roundRect', itemWidth: 12, itemHeight: 4, textStyle: { color: CHART_INK.text } },
  tooltip: {
    ...BASE_OPTION.tooltip,
    trigger: 'axis',
    axisPointer: { type: 'line', lineStyle: { color: CHART_INK.axis } },
    valueFormatter: (v: number) => `${(v * 100).toFixed(1)}%`,
  },
  xAxis: axisTime(),
  yAxis: percentAxis(),
  series: props.results.map((r) => {
    const idx = Math.max(0, props.allKeys.indexOf(r.key));
    return {
      type: 'line',
      name: r.label,
      showSymbol: false,
      symbolSize: 8,
      smooth: 0.2,
      lineStyle: { width: 2 },
      color: SERIES_COLORS[idx % SERIES_COLORS.length],
      data: r.trend.map((p) => [p.time, p.oee]),
    };
  }),
}));
</script>

<template>
  <BaseChart
    :option="option"
    :loading="loading"
    not-merge
    aria-label="Xu hướng OEE theo line"
  />
</template>
