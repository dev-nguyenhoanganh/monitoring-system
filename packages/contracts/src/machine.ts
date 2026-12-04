import type { IsoDateTime, PageQuery, TimeRangeQuery } from './common';

export type MachineStatus = 'RUNNING' | 'IDLE' | 'STOPPED' | 'MAINTENANCE' | 'OFFLINE';

export const MACHINE_STATUSES: readonly MachineStatus[] = [
  'RUNNING',
  'IDLE',
  'STOPPED',
  'MAINTENANCE',
  'OFFLINE',
] as const;

export interface ProductionLine {
  id: string;
  factoryId: string;
  name: string;
}

export interface Machine {
  id: string;
  code: string;
  name: string;
  factoryId: string;
  lineId: string;
  location: string;
  type: string;
  status: MachineStatus;
  currentJobId: string | null;
  /** Telemetry gần nhất (null nếu máy chưa gửi gì). */
  latestTelemetry: MachineTelemetry | null;
  updatedAt: IsoDateTime;
}

export interface MachineListQuery extends PageQuery {
  /** Tìm theo code hoặc name, không phân biệt hoa thường. */
  q?: string;
  lineId?: string;
  status?: MachineStatus;
}

/** Bản tin telemetry (FR-04). Cùng shape cho MQTT payload và WS payload. */
export interface MachineTelemetry {
  eventId: string;
  factoryId: string;
  machineId: string;
  timestamp: IsoDateTime;
  /** Tăng dần theo từng máy. Bản tin có sequence nhỏ hơn state hiện tại là bản tin cũ. */
  sequence: number;
  status: MachineStatus;
  temperature: number;
  speed: number;
  /** Bộ đếm tích luỹ, không phải delta. */
  productionCount: number;
  defectCount: number;
}

export type TelemetryQuery = TimeRangeQuery & {
  /** Số điểm tối đa trả về (server có thể gộp/downsample). */
  limit?: number;
};

export interface MachineTimelineSegment {
  status: MachineStatus;
  from: IsoDateTime;
  /** null nghĩa là đoạn hiện tại, chưa kết thúc. */
  to: IsoDateTime | null;
}
