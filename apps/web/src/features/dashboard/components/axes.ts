import { CHART_INK } from '@/charts/echarts';

const pad = (n: number) => String(n).padStart(2, '0');

/** Trục thời gian chung: nhãn HH:mm, lưới mờ. */
export function axisTime() {
  return {
    type: 'time',
    axisLine: { lineStyle: { color: CHART_INK.axis } },
    axisTick: { show: false },
    axisLabel: {
      color: CHART_INK.muted,
      hideOverlap: true,
      formatter: (v: number) => {
        const d = new Date(v);
        return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
      },
    },
    splitLine: { show: false },
  };
}

export function valueAxis(name?: string) {
  return {
    type: 'value',
    name,
    nameTextStyle: { color: CHART_INK.muted, align: 'left' },
    axisLabel: { color: CHART_INK.muted },
    splitLine: { lineStyle: { color: CHART_INK.grid } },
  };
}

/** Trục 0..1 hiển thị %. */
export function percentAxis() {
  return {
    ...valueAxis(),
    min: 0,
    max: 1,
    axisLabel: { color: CHART_INK.muted, formatter: (v: number) => `${Math.round(v * 100)}%` },
  };
}
