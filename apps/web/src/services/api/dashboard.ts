import type {
  DashboardQuery,
  DashboardSummary,
  DowntimeEntry,
  MachineTimelineRow,
  OeeResult,
  ProductionPoint,
  ProductionWaterfall,
} from '@factory-pulse/contracts';
import { http } from '../http';

export const dashboardApi = {
  summary: (params: DashboardQuery = {}) => http.get<DashboardSummary>('/dashboard/summary', { params }).then((r) => r.data),
  oee: (params: DashboardQuery = {}) => http.get<OeeResult[]>('/dashboard/oee', { params }).then((r) => r.data),
  production: (params: DashboardQuery = {}) => http.get<ProductionPoint[]>('/dashboard/production', { params }).then((r) => r.data),
  downtime: (params: DashboardQuery = {}) => http.get<DowntimeEntry[]>('/dashboard/downtime', { params }).then((r) => r.data),
  timeline: (params: DashboardQuery = {}) => http.get<MachineTimelineRow[]>('/dashboard/timeline', { params }).then((r) => r.data),
  waterfall: (params: DashboardQuery = {}) => http.get<ProductionWaterfall>('/dashboard/waterfall', { params }).then((r) => r.data),
};
