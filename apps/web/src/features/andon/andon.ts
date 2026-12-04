import type { AndonAlert, AndonAlertQuery, AndonAlertStatus, AndonAlertType, AndonSeverity } from '@factory-pulse/contracts';
import { CircleCloseFilled, InfoFilled, WarningFilled } from '@element-plus/icons-vue';
import type { Component } from 'vue';
import type { LocationQuery, LocationQueryRaw } from 'vue-router';

export const ANDON_STATUSES: readonly AndonAlertStatus[] = ['OPEN', 'ACKNOWLEDGED', 'RESOLVED'];
export const ANDON_SEVERITIES: readonly AndonSeverity[] = ['CRITICAL', 'WARNING', 'INFO'];

interface SeverityMeta {
  label: string;
  color: string;
  /** Mỗi mức một icon khác hình dạng: người mù màu vẫn phân biệt được (không chỉ dựa vào màu). */
  icon: Component;
}

export const SEVERITY_META: Record<AndonSeverity, SeverityMeta> = {
  CRITICAL: { label: 'Nghiêm trọng', color: '#d93025', icon: CircleCloseFilled },
  WARNING: { label: 'Cảnh báo', color: '#c76b00', icon: WarningFilled },
  INFO: { label: 'Thông tin', color: '#3b82c4', icon: InfoFilled },
};

export const ANDON_STATUS_META: Record<AndonAlertStatus, { label: string; color: string }> = {
  OPEN: { label: 'Mới', color: '#d93025' },
  ACKNOWLEDGED: { label: 'Đã xác nhận', color: '#c76b00' },
  RESOLVED: { label: 'Đã xử lý', color: '#1f9d55' },
};

export const ALERT_TYPE_LABELS: Record<AndonAlertType, string> = {
  MACHINE_STOPPED: 'Máy dừng',
  TEMPERATURE_HIGH: 'Nhiệt độ cao',
  PRODUCTION_DELAY: 'Chậm sản xuất',
  MACHINE_OFFLINE: 'Mất tín hiệu',
  QUALITY_ISSUE: 'Lỗi chất lượng',
};

export interface AndonActions {
  acknowledge: boolean;
  resolve: boolean;
}

/** Mirror mock-server routes/andon.ts: acknowledge chỉ khi OPEN, resolve khi chưa RESOLVED. */
export function andonActionsFor(status: AndonAlertStatus): AndonActions {
  return { acknowledge: status === 'OPEN', resolve: status !== 'RESOLVED' };
}

// ---------- filter ↔ URL ----------
export const ANDON_PAGE_SIZES = [10, 20, 50] as const;
const DEFAULT_SIZE = 20;

export interface AndonFilters {
  status: AndonAlertStatus | '';
  severity: AndonSeverity | '';
  page: number;
  size: number;
}

const first = (v: LocationQuery[string] | undefined): string => (Array.isArray(v) ? (v[0] ?? '') : (v ?? '')).trim();

export function parseAndonFilters(query: LocationQuery): AndonFilters {
  const status = first(query.status) as AndonAlertStatus;
  const severity = first(query.severity) as AndonSeverity;
  const page = Number.parseInt(first(query.page), 10);
  const size = Number.parseInt(first(query.size), 10);
  return {
    status: ANDON_STATUSES.includes(status) ? status : '',
    severity: ANDON_SEVERITIES.includes(severity) ? severity : '',
    page: Number.isFinite(page) && page > 0 ? page : 1,
    size: (ANDON_PAGE_SIZES as readonly number[]).includes(size) ? size : DEFAULT_SIZE,
  };
}

export function andonFiltersToQuery(f: AndonFilters): LocationQueryRaw {
  const out: LocationQueryRaw = {};
  if (f.status) out.status = f.status;
  if (f.severity) out.severity = f.severity;
  if (f.page !== 1) out.page = String(f.page);
  if (f.size !== DEFAULT_SIZE) out.size = String(f.size);
  return out;
}

export function andonFiltersToApi(f: AndonFilters): AndonAlertQuery {
  return {
    page: f.page,
    size: f.size,
    ...(f.status ? { status: f.status } : {}),
    ...(f.severity ? { severity: f.severity } : {}),
  };
}

export function alertMatches(alert: AndonAlert, f: Pick<AndonFilters, 'status' | 'severity'>): boolean {
  return (!f.status || alert.status === f.status) && (!f.severity || alert.severity === f.severity);
}

/**
 * Số alert OPEN thay đổi bao nhiêu khi một alert chuyển từ `prev` sang `next`.
 * `prev` undefined = client chưa từng thấy alert này: nếu là OPEN thì coi như alert mới (+1),
 * còn lại không suy ra được → null (caller nên gọi lại API để lấy số chính xác).
 */
export function openCountDelta(prev: AndonAlertStatus | undefined, next: AndonAlertStatus): number | null {
  if (prev === undefined) return next === 'OPEN' ? 1 : null;
  return (next === 'OPEN' ? 1 : 0) - (prev === 'OPEN' ? 1 : 0);
}
