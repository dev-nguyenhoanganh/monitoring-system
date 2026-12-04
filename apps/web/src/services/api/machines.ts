import type {
  Machine,
  MachineListQuery,
  MachineTelemetry,
  MachineTimelineSegment,
  Page,
  ProductionLine,
  TelemetryQuery,
} from '@factory-pulse/contracts';
import { http } from '../http';

const enc = encodeURIComponent;

export const machinesApi = {
  list: (params: MachineListQuery) => http.get<Page<Machine>>('/machines', { params }).then((r) => r.data),
  get: (id: string) => http.get<Machine>(`/machines/${enc(id)}`).then((r) => r.data),
  telemetry: (id: string, params: TelemetryQuery = {}) =>
    http.get<MachineTelemetry[]>(`/machines/${enc(id)}/telemetry`, { params }).then((r) => r.data),
  timeline: (id: string) => http.get<MachineTimelineSegment[]>(`/machines/${enc(id)}/timeline`).then((r) => r.data),
  lines: () => http.get<ProductionLine[]>('/lines').then((r) => r.data),
};
