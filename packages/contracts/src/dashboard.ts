import type { IsoDateTime, TimeRangeQuery } from './common';
import type { MachineStatus } from './machine';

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
