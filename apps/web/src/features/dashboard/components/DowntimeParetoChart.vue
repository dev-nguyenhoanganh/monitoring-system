<script setup lang="ts">
import type { DowntimeEntry } from '@factory-pulse/contracts';
import { computed } from 'vue';
import BaseChart from '@/charts/BaseChart.vue';
import { BASE_OPTION, CHART_INK, SERIES_COLORS, type EChartsCoreOption } from '@/charts/echarts';
import { formatNumber } from '@/utils/format';
import { toPareto } from '../metrics';
import { valueAxis } from './axes';

const props = defineProps<{ entries: readonly DowntimeEntry[]; loading?: boolean }>();

/**
 * Pareto = cột phút dừng (giảm dần) + đường % tích luỹ.
 * Không dùng 2 trục Y trên cùng một vùng vẽ (dễ đọc nhầm tỉ lệ): % tích luỹ nằm ở grid riêng bên dưới,
 * dùng chung trục X (cùng thứ tự lý do), có vạch 80% của quy tắc 80/20.
 */
const option = computed<EChartsCoreOption>(() => {
  const rows = toPareto(props.entries);
  const labels = rows.map((r) => r.label);
  const category = (gridIndex: number, showLabels: boolean) => ({
    type: 'category',
    gridIndex,
    data: labels,
    axisTick: { show: false },
    axisLine: { lineStyle: { color: CHART_INK.axis } },
    axisLabel: showLabels ? { color: CHART_INK.text, interval: 0, width: 92, overflow: 'break', lineHeight: 14 } : { show: false },
  });
  return {
    ...BASE_OPTION,
    grid: [
      { left: 52, right: 16, top: 28, height: '42%' },
      { left: 52, right: 16, top: '64%', bottom: 48 },
    ],
    tooltip: {
      ...BASE_OPTION.tooltip,
      trigger: 'axis',
      axisPointer: { type: 'shadow', link: [{ xAxisIndex: 'all' }], shadowStyle: { color: 'rgba(36,99,166,0.06)' } },
      formatter: (params: Array<{ dataIndex: number }>) => {
        const row = rows[params[0]?.dataIndex ?? -1];
        if (!row) return '';
        return `<b>${row.label}</b><br/>Thời gian dừng: <b>${formatNumber(row.minutes)}</b> phút<br/>Số lần: ${row.occurrences}<br/>Tích luỹ: ${row.cumulativePercent}%`;
      },
    },
    xAxis: [category(0, false), category(1, true)],
    yAxis: [
      { ...valueAxis('phút'), gridIndex: 0 },
      {
        ...valueAxis('% tích luỹ'),
        gridIndex: 1,
        min: 0,
        max: 100,
        interval: 50,
        axisLabel: { color: CHART_INK.muted, formatter: '{value}%' },
      },
    ],
    series: [
      {
        type: 'bar',
        name: 'Phút dừng',
        xAxisIndex: 0,
        yAxisIndex: 0,
        color: SERIES_COLORS[0],
        barMaxWidth: 40,
        itemStyle: { borderRadius: [4, 4, 0, 0] },
        label: { show: true, position: 'top', color: CHART_INK.muted, fontSize: 11 },
        data: rows.map((r) => r.minutes),
      },
      {
        type: 'line',
        name: '% tích luỹ',
        xAxisIndex: 1,
        yAxisIndex: 1,
        color: SERIES_COLORS[1],
        symbolSize: 8,
        lineStyle: { width: 2 },
        data: rows.map((r) => r.cumulativePercent),
        markLine: {
          silent: true,
          symbol: 'none',
          lineStyle: { color: CHART_INK.muted, type: 'dashed' },
          label: { formatter: '80%', color: CHART_INK.muted, position: 'insideEndTop' },
          data: [{ yAxis: 80 }],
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
    height="360px"
    aria-label="Downtime Pareto theo lý do dừng"
  />
</template>
