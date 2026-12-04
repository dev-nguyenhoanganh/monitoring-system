<script setup lang="ts">
import type { ProductionPoint } from '@factory-pulse/contracts';
import { computed } from 'vue';
import BaseChart from '@/charts/BaseChart.vue';
import { BASE_OPTION, CHART_INK, type EChartsCoreOption } from '@/charts/echarts';
import { formatNumber } from '@/utils/format';
import { axisTime, valueAxis } from './axes';

const props = defineProps<{ points: readonly ProductionPoint[]; loading?: boolean }>();

const GOOD = '#257de0';
const DEFECT = '#ec4647';

const option = computed<EChartsCoreOption>(() => ({
  ...BASE_OPTION,
  grid: { left: 52, right: 16, top: 36, bottom: 28 },
  legend: { top: 0, right: 0, icon: 'roundRect', itemWidth: 10, itemHeight: 10, textStyle: { color: CHART_INK.text } },
  tooltip: {
    ...BASE_OPTION.tooltip,
    trigger: 'axis',
    axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(36,99,166,0.06)' } },
    valueFormatter: (v: number) => `${formatNumber(v)} sp`,
  },
  xAxis: axisTime(),
  yAxis: valueAxis(),
  series: [
    {
      type: 'bar',
      name: 'Đạt',
      stack: 'qty',
      color: GOOD,
      barMaxWidth: 22,
      itemStyle: { borderColor: CHART_INK.surface, borderWidth: 1 },
      data: props.points.map((p) => [p.time, p.good]),
    },
    {
      type: 'bar',
      name: 'Lỗi',
      stack: 'qty',
      color: DEFECT,
      barMaxWidth: 22,
      itemStyle: { borderColor: CHART_INK.surface, borderWidth: 1, borderRadius: [4, 4, 0, 0] },
      data: props.points.map((p) => [p.time, p.defect]),
    },
  ],
}));
</script>

<template>
  <BaseChart
    :option="option"
    :loading="loading"
    aria-label="Sản lượng đạt và lỗi theo thời gian"
  />
</template>
