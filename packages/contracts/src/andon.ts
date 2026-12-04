import type { IsoDateTime, PageQuery } from './common';

export type AndonAlertType =
  | 'MACHINE_STOPPED'
  | 'TEMPERATURE_HIGH'
  | 'PRODUCTION_DELAY'
  | 'MACHINE_OFFLINE'
  | 'QUALITY_ISSUE';

export type AndonSeverity = 'INFO' | 'WARNING' | 'CRITICAL';

export type AndonAlertStatus = 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';

export interface AndonAlert {
  id: string;
  factoryId: string;
  machineId: string;
  type: AndonAlertType;
  severity: AndonSeverity;
  status: AndonAlertStatus;
  message: string;
  createdAt: IsoDateTime;
  acknowledgedAt: IsoDateTime | null;
  acknowledgedBy: string | null;
  resolvedAt: IsoDateTime | null;
  resolvedBy: string | null;
  resolutionNote: string | null;
}

export interface AndonAlertQuery extends PageQuery {
  status?: AndonAlertStatus;
  severity?: AndonSeverity;
  machineId?: string;
}

export interface ResolveAlertRequest {
  note?: string;
}
