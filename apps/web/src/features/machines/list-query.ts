import { MACHINE_STATUSES, type MachineListQuery, type MachineStatus } from '@factory-pulse/contracts';
import type { LocationQuery, LocationQueryRaw } from 'vue-router';

export const PAGE_SIZES = [10, 20, 50] as const;
const DEFAULT_SIZE = 20;

export interface MachineFilters {
  q: string;
  lineId: string;
  status: MachineStatus | '';
  page: number;
  size: number;
}

const first = (v: LocationQuery[string] | undefined): string => (Array.isArray(v) ? (v[0] ?? '') : (v ?? '')).trim();

/** URL query → filter hợp lệ (giá trị lạ trên URL bị bỏ qua thay vì làm lỗi API). */
export function parseFilters(query: LocationQuery): MachineFilters {
  const status = first(query.status) as MachineStatus;
  const page = Number.parseInt(first(query.page), 10);
  const size = Number.parseInt(first(query.size), 10);
  return {
    q: first(query.q),
    lineId: first(query.lineId),
    status: MACHINE_STATUSES.includes(status) ? status : '',
    page: Number.isFinite(page) && page > 0 ? page : 1,
    size: (PAGE_SIZES as readonly number[]).includes(size) ? size : DEFAULT_SIZE,
  };
}

/** Filter → URL query, bỏ các giá trị mặc định cho URL gọn. */
export function filtersToQuery(f: MachineFilters): LocationQueryRaw {
  const out: LocationQueryRaw = {};
  if (f.q) out.q = f.q;
  if (f.lineId) out.lineId = f.lineId;
  if (f.status) out.status = f.status;
  if (f.page !== 1) out.page = String(f.page);
  if (f.size !== DEFAULT_SIZE) out.size = String(f.size);
  return out;
}

export function filtersToApi(f: MachineFilters): MachineListQuery {
  return {
    page: f.page,
    size: f.size,
    ...(f.q ? { q: f.q } : {}),
    ...(f.lineId ? { lineId: f.lineId } : {}),
    ...(f.status ? { status: f.status } : {}),
  };
}
