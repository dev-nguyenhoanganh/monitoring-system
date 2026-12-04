import type { IsoDateTime, TimeRangeQuery } from './common';
import type { MachineStatus, MachineTimelineSegment } from './machine';

export interface DashboardSummary {
  totalMachines: number;
  byStatus: Record<MachineStatus, number>;
  activeAndonAlerts: number;
  /** Tổng sản lượng trong ca hiện tại. */
  currentProduction: number;
  /** 0..1 */
  oee: number;
  generatedAt: IsoDateTime;
}

export type DashboardGroupBy = 'machine' | 'line' | 'shift';

export type DashboardQuery = TimeRangeQuery & {
  groupBy?: DashboardGroupBy;
  lineId?: string;
  /** Độ rộng bucket cho trend, ví dụ "15m", "1h". */
  interval?: string;
};

/** Các thành phần OEE đều nằm trong 0..1 (FR-10). */
export interface OeeBreakdown {
  availability: number;
  performance: number;
  quality: number;
  oee: number;
}

export interface OeeResult {
  /** Theo groupBy: machineId, lineId hoặc mã ca. */
  key: string;
  label: string;
  breakdown: OeeBreakdown;
  trend: Array<{ time: IsoDateTime } & OeeBreakdown>;
  /** FR-10 Important Note: số liệu mô phỏng phải được ghi rõ. */
  simulated: boolean;
}

export interface ProductionPoint {
  time: IsoDateTime;
  good: number;
  defect: number;
}

export interface DowntimeEntry {
  reasonCode: string;
  label: string;
  minutes: number;
  occurrences: number;
}

/** Một hàng của Machine Status Timeline (FR-03): các đoạn trạng thái của một máy, đã cắt theo khoảng thời gian. */
export interface MachineTimelineRow {
  machineId: string;
  code: string;
  lineId: string;
  segments: MachineTimelineSegment[];
}

/**
 * Production Waterfall (FR-03): sản lượng kế hoạch bị trừ dần bởi từng loại tổn thất OEE, còn lại sản phẩm đạt.
 * Đơn vị: sản phẩm. `plannedOutput − availabilityLoss − performanceLoss − qualityLoss = goodOutput`.
 */
export interface ProductionWaterfall {
  /** Thời gian chạy theo kế hoạch × tốc độ lý tưởng. */
  plannedOutput: number;
  /** Mất do máy không chạy (dừng, chờ, mất tín hiệu). */
  availabilityLoss: number;
  /** Mất do chạy chậm hơn tốc độ lý tưởng. */
  performanceLoss: number;
  /** Sản phẩm lỗi. */
  qualityLoss: number;
  goodOutput: number;
  /** Mock: số liệu mô phỏng (FR-10 Important Note). */
  simulated: boolean;
}
