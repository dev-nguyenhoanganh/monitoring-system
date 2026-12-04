<script setup lang="ts">
import type { ProductionWaterfall } from '@factory-pulse/contracts';
import { computed } from 'vue';
import BaseChart from '@/charts/BaseChart.vue';
import { BASE_OPTION, CHART_INK, SERIES_COLORS, type EChartsCoreOption } from '@/charts/echarts';
import { formatNumber } from '@/utils/format';
import { toWaterfallBars } from '../metrics';
import { valueAxis } from './axes';

const props = defineProps<{ data: ProductionWaterfall | null; loading?: boolean }>();

/**
 * Waterfall = cột stack: phần đáy trong suốt + phần giá trị. Hai cột tổng (Kế hoạch, Đạt) đứng từ 0,
 * ba cột tổn thất "treo" từ mức còn lại trước đó xuống. Tổng và tổn thất khác màu, có nhãn số trên mỗi cột.
 */
const option = computed<EChartsCoreOption>(() => {
  const bars = props.data ? toWaterfallBars(props.data) : [];
  const planned = props.data?.plannedOutput ?? 0;
  const pct = (v: number) => (planned > 0 ? ` (${((v / planned) * 100).toFixed(1)}%)` : '');
  return {
    ...BASE_OPTION,
    grid: { left: 64, right: 16, top: 28, bottom: 32 },
    tooltip: {
      ...BASE_OPTION.tooltip,
      trigger: 'axis',
      axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(36,99,166,0.06)' } },
      formatter: (params: Array<{ dataIndex: number }>) => {
        const bar = bars[params[0]?.dataIndex ?? -1];
        if (!bar) return '';
        const sign = bar.kind === 'loss' ? '−' : '';
        return `<b>${bar.label}</b><br/>${sign}${formatNumber(bar.value)} sản phẩm${pct(bar.value)}`;
      },
    },
    xAxis: {
      type: 'category',
      data: bars.map((b) => b.label),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: CHART_INK.axis } },
      axisLabel: { color: CHART_INK.text, interval: 0 },
    },
    yAxis: valueAxis('sản phẩm'),
    series: [
      {
        type: 'bar',
        stack: 'w',
        silent: true,
        itemStyle: { color: 'transparent' },
        emphasis: { disabled: true },
        data: bars.map((b) => b.base),
      },
      {
        type: 'bar',
        stack: 'w',
        name: 'Sản lượng',
        barMaxWidth: 56,
        data: bars.map((b) => ({
          value: b.value,
          itemStyle: {
            color: b.kind === 'total' ? SERIES_COLORS[0] : SERIES_COLORS[1],
            borderRadius: 4,
          },
        })),
        label: {
          show: true,
          position: 'top',
          color: CHART_INK.text,
          fontSize: 11,
          formatter: (p: { dataIndex: number }) => {
            const bar = bars[p.dataIndex];
            return bar ? `${bar.kind === 'loss' ? '−' : ''}${formatNumber(bar.value)}` : '';
          },
        },
      },
    ],
  };
});
</script>

<template>
  <BaseChart
    :option="option"
    :loading="loading"
    height="320px"
    aria-label="Production Waterfall: sản lượng kế hoạch trừ tổn thất OEE còn lại sản phẩm đạt"
  />
</template>
