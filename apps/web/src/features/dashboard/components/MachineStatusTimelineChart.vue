<script setup lang="ts">
import { MACHINE_STATUSES, type MachineStatus, type MachineTimelineRow } from '@factory-pulse/contracts';
import { computed } from 'vue';
import BaseChart from '@/charts/BaseChart.vue';
import { BASE_OPTION, CHART_INK, type EChartsCoreOption } from '@/charts/echarts';
import { MACHINE_STATUS_META } from '@/features/machines/status';
import { formatDuration } from '@/utils/format';
import { timelineStart, toTimelineBars } from '../metrics';
import { axisTime } from './axes';

const props = defineProps<{
  rows: readonly MachineTimelineRow[];
  /** Đầu khoảng thời gian đang chọn (ms). */
  fromMs: number;
  /** Mốc "bây giờ" để kéo dài đoạn đang mở. */
  nowMs: number;
  loading?: boolean;
}>();

const ROW_PX = 12;

/** Tooltip của ECharts nhận HTML, nên escape chuỗi đến từ API trước khi nối vào. */
const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
const height = computed(() => `${Math.max(160, props.rows.length * ROW_PX + 70)}px`);

/**
 * Mỗi máy một hàng, mỗi đoạn trạng thái là một thanh ngang tô theo màu trạng thái (cùng bảng màu với lưới máy,
 * donut, tag). Vẽ bằng custom series: một series cho mọi thanh, tooltip theo từng thanh.
 */
const option = computed<EChartsCoreOption>(() => {
  const bars = toTimelineBars(props.rows, props.nowMs);
  const codes = props.rows.map((r) => r.code);
  const min = Math.max(props.fromMs, timelineStart(props.rows, props.fromMs));
  // Legend dùng series rỗng theo từng trạng thái để có ô màu + chữ (màu không đứng một mình).
  const legendSeries = MACHINE_STATUSES.map((s) => ({
    type: 'bar',
    name: MACHINE_STATUS_META[s].label,
    color: MACHINE_STATUS_META[s].color,
    data: [],
  }));
  return {
    ...BASE_OPTION,
    animation: false,
    grid: { left: 64, right: 16, top: 36, bottom: 28 },
    legend: {
      top: 0,
      left: 0,
      icon: 'roundRect',
      itemWidth: 10,
      itemHeight: 10,
      selectedMode: false,
      data: legendSeries.map((s) => s.name),
      textStyle: { color: CHART_INK.text, fontSize: 12 },
    },
    tooltip: {
      ...BASE_OPTION.tooltip,
      trigger: 'item',
      formatter: (p: { seriesIndex: number; value: [number, number, number, MachineStatus] }) => {
        if (p.seriesIndex !== legendSeries.length) return '';
        const [row, start, end, status] = p.value;
        const fmt = (ms: number) => new Date(ms).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        return `<b>${escapeHtml(codes[row] ?? '')}</b> · ${MACHINE_STATUS_META[status].label}<br/>${fmt(start)} – ${fmt(end)} (${formatDuration(end - start)})`;
      },
    },
    xAxis: { ...axisTime(), min, max: props.nowMs, splitLine: { show: true, lineStyle: { color: CHART_INK.grid } } },
    yAxis: {
      type: 'category',
      data: codes,
      inverse: true,
      axisTick: { show: false },
      axisLine: { show: false },
      axisLabel: { color: CHART_INK.muted, fontSize: 10, fontFamily: "'JetBrains Mono', ui-monospace, monospace", interval: 0 },
    },
    series: [
      ...legendSeries,
      {
        type: 'custom',
        name: 'timeline',
        encode: { x: [1, 2], y: 0 },
        data: bars,
        renderItem: (
          _params: unknown,
          api: {
            value: (i: number) => number;
            coord: (v: [number, number]) => [number, number];
            size: (v: [number, number]) => [number, number];
          },
        ) => {
          const row = api.value(0);
          const [x0, y] = api.coord([api.value(1), row]);
          const [x1] = api.coord([api.value(2), row]);
          const bandH = api.size([0, 1])[1];
          const h = Math.max(2, bandH - 2); // 2px khe giữa các hàng
          const status = (bars[(_params as { dataIndex: number }).dataIndex]?.[3] ?? 'OFFLINE') as MachineStatus;
          return {
            type: 'rect',
            shape: { x: x0, y: y - h / 2, width: Math.max(1, x1 - x0 - 1), height: h, r: 2 },
            style: { fill: MACHINE_STATUS_META[status].color },
          };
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
    :height="height"
    not-merge
    aria-label="Machine Status Timeline: trạng thái từng máy theo thời gian"
  />
</template>
