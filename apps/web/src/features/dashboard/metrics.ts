import {
  MACHINE_STATUSES,
  type DowntimeEntry,
  type Machine,
  type MachineStatus,
  type MachineTimelineRow,
  type ProductionWaterfall,
} from '@factory-pulse/contracts';

export type TimeRangeKey = '4h' | '8h' | '24h';

export const TIME_RANGES: ReadonlyArray<{ key: TimeRangeKey; label: string; hours: number; interval: string }> = [
  { key: '4h', label: '4 giờ', hours: 4, interval: '15m' },
  { key: '8h', label: '8 giờ', hours: 8, interval: '30m' },
  { key: '24h', label: '24 giờ', hours: 24, interval: '1h' },
];

/** Khoảng thời gian gửi lên `/dashboard/*`: [now - hours, now], bucket theo `interval`. */
export function rangeQuery(key: TimeRangeKey, now: number = Date.now()): { from: string; to: string; interval: string } {
  const range = TIME_RANGES.find((r) => r.key === key) ?? TIME_RANGES[1]!;
  return { from: new Date(now - range.hours * 3_600_000).toISOString(), to: new Date(now).toISOString(), interval: range.interval };
}

export interface LiveKpis {
  total: number;
  byStatus: Record<MachineStatus, number>;
  /** Tổng `productionCount` (bộ đếm tích luỹ) của các máy, cùng định nghĩa với `/dashboard/summary`. */
  production: number;
}

type MachineLike = Pick<Machine, 'status' | 'latestTelemetry'>;

export function computeKpis(machines: readonly MachineLike[]): LiveKpis {
  const byStatus = Object.fromEntries(MACHINE_STATUSES.map((s) => [s, 0])) as Record<MachineStatus, number>;
  let production = 0;
  for (const m of machines) {
    byStatus[m.status]++;
    production += m.latestTelemetry?.productionCount ?? 0;
  }
  return { total: machines.length, byStatus, production };
}

export interface ParetoRow extends DowntimeEntry {
  /** % tích luỹ 0..100 sau khi sắp giảm dần theo phút. */
  cumulativePercent: number;
}

/** Pareto: sắp giảm dần theo thời gian dừng và tính % tích luỹ (quy tắc 80/20). */
export function toPareto(entries: readonly DowntimeEntry[]): ParetoRow[] {
  const sorted = [...entries].sort((a, b) => b.minutes - a.minutes);
  const total = sorted.reduce((s, e) => s + e.minutes, 0);
  let acc = 0;
  return sorted.map((e) => {
    acc += e.minutes;
    return { ...e, cumulativePercent: total > 0 ? Math.round((acc / total) * 1000) / 10 : 0 };
  });
}

/** 0..1 → "72.4%". */
export const formatPercent = (ratio: number | null | undefined, digits = 1) =>
  ratio === null || ratio === undefined || !Number.isFinite(ratio) ? '—' : `${(ratio * 100).toFixed(digits)}%`;

// ---------- Machine Status Timeline ----------

/** Một thanh trên timeline: [hàng, bắt đầu ms, kết thúc ms, trạng thái]. Đoạn đang mở kéo tới `nowMs`. */
export type TimelineBar = [row: number, start: number, end: number, status: MachineStatus];

export function toTimelineBars(rows: readonly MachineTimelineRow[], nowMs: number): TimelineBar[] {
  const out: TimelineBar[] = [];
  rows.forEach((row, i) => {
    for (const seg of row.segments) {
      const start = Date.parse(seg.from);
      const end = seg.to ? Date.parse(seg.to) : nowMs;
      if (end > start) out.push([i, start, end, seg.status]);
    }
  });
  return out;
}

/** Mốc sớm nhất có dữ liệu (mock chỉ có timeline từ lúc server khởi động), để trục X không trống phần lớn. */
export function timelineStart(rows: readonly MachineTimelineRow[], fallbackMs: number): number {
  let min = Number.POSITIVE_INFINITY;
  for (const row of rows) {
    const first = row.segments[0];
    if (first) min = Math.min(min, Date.parse(first.from));
  }
  return Number.isFinite(min) ? min : fallbackMs;
}

// ---------- Production Waterfall ----------

export interface WaterfallBar {
  key: 'planned' | 'availability' | 'performance' | 'quality' | 'good';
  label: string;
  /** Phần trong suốt bên dưới để thanh "treo" đúng chỗ. */
  base: number;
  value: number;
  kind: 'total' | 'loss';
}

/** Kế hoạch → trừ 3 loại tổn thất OEE → sản phẩm đạt. Tổn thất treo từ mức còn lại trước đó xuống. */
export function toWaterfallBars(w: ProductionWaterfall): WaterfallBar[] {
  const afterA = w.plannedOutput - w.availabilityLoss;
  const afterP = afterA - w.performanceLoss;
  return [
    { key: 'planned', label: 'Kế hoạch', base: 0, value: w.plannedOutput, kind: 'total' },
    { key: 'availability', label: 'Dừng máy', base: afterA, value: w.availabilityLoss, kind: 'loss' },
    { key: 'performance', label: 'Chạy chậm', base: afterP, value: w.performanceLoss, kind: 'loss' },
    { key: 'quality', label: 'Sản phẩm lỗi', base: w.goodOutput, value: w.qualityLoss, kind: 'loss' },
    { key: 'good', label: 'Đạt', base: 0, value: w.goodOutput, kind: 'total' },
  ];
}
