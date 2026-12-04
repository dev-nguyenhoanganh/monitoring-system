<script setup lang="ts">
import { MACHINE_STATUSES, type MachineStatus } from '@factory-pulse/contracts';
import { computed } from 'vue';
import BaseChart from '@/charts/BaseChart.vue';
import { BASE_OPTION, CHART_INK, type EChartsCoreOption } from '@/charts/echarts';
import { MACHINE_STATUS_META } from '@/features/machines/status';

const props = defineProps<{ counts: Record<MachineStatus, number>; total: number }>();

const option = computed<EChartsCoreOption>(() => ({
  ...BASE_OPTION,
  tooltip: {
    ...BASE_OPTION.tooltip,
    trigger: 'item',
    formatter: (p: { name: string; value: number; percent: number }) => `${p.name}: <b>${p.value}</b> máy (${p.percent}%)`,
  },
  legend: {
    orient: 'vertical',
    right: 4,
    top: 'middle',
    icon: 'roundRect',
    itemWidth: 10,
    itemHeight: 10,
    textStyle: { color: CHART_INK.text, fontSize: 12 },
    formatter: (name: string) => {
      const status = MACHINE_STATUSES.find((s) => MACHINE_STATUS_META[s].label === name);
      return status ? `${name}  ${props.counts[status]}` : name;
    },
  },
  title: {
    text: String(props.total),
    subtext: 'máy',
    left: '34%',
    top: '40%',
    textAlign: 'center',
    textStyle: { fontSize: 26, fontWeight: 700, color: CHART_INK.text },
    subtextStyle: { fontSize: 12, color: CHART_INK.muted },
    itemGap: 2,
  },
  series: [
    {
      type: 'pie',
      name: 'Trạng thái',
      radius: ['52%', '78%'],
      center: ['35%', '50%'],
      avoidLabelOverlap: true,
      label: { show: false },
      // Khe 2px màu nền giữa các lát (spacer).
      itemStyle: { borderColor: CHART_INK.surface, borderWidth: 2, borderRadius: 4 },
      emphasis: { scaleSize: 4 },
      data: MACHINE_STATUSES.map((s) => ({
        name: MACHINE_STATUS_META[s].label,
        value: props.counts[s],
        itemStyle: { color: MACHINE_STATUS_META[s].color },
      })),
    },
  ],
}));
</script>

<template>
  <BaseChart
    :option="option"
    :throttle-ms="500"
    height="260px"
    aria-label="Phân bố trạng thái máy"
  />
</template>
