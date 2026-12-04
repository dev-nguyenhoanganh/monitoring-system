import type {
  DowntimeEntry,
  Machine,
  MachineStatus,
  MachineTimelineRow,
  MachineTimelineSegment,
  OeeBreakdown,
  ProductionPoint,
  ProductionWaterfall,
} from '@factory-pulse/contracts';
import { clamp, hashString, round } from '../util';
import type { Store } from './store';

/**
 * Số liệu OEE / sản lượng / downtime của MOCK.
 * FR-10 Important Note: đây là số mô phỏng, không phải hiệu suất nhà máy thật.
 * Giả định lịch sản xuất: 3 ca 8 tiếng (06–14, 14–22, 22–06), ideal speed = 1500 sp/giờ.
 */
export const IDEAL_SPEED = 1500;

export function oeeForMachines(store: Store, machines: Machine[], fromMs: number, toMs: number): OeeBreakdown {
  if (machines.length === 0) return { availability: 0, performance: 0, quality: 0, oee: 0 };
  let running = 0;
  let planned = 0;
  let speedSum = 0;
  let speedN = 0;
  let produced = 0;
  let defects = 0;

  for (const machine of machines) {
    for (const seg of store.timelines.get(machine.id) ?? []) {
      const start = Math.max(Date.parse(seg.from), fromMs);
      const end = Math.min(seg.to ? Date.parse(seg.to) : toMs, toMs);
      if (end <= start) continue;
      if (seg.status !== 'MAINTENANCE') planned += end - start;
      if (seg.status === 'RUNNING') running += end - start;
    }
    const t = machine.latestTelemetry;
    if (t) {
      if (t.status === 'RUNNING') {
        speedSum += t.speed;
        speedN++;
      }
      produced += t.productionCount;
      defects += t.defectCount;
    }
  }

  const availability = planned > 0 ? running / planned : 0;
  const performance = speedN > 0 ? clamp(speedSum / speedN / IDEAL_SPEED, 0, 1) : 0;
  const quality = produced > 0 ? clamp(1 - defects / produced, 0, 1) : 0;
  return {
    availability: round(availability, 3),
    performance: round(performance, 3),
    quality: round(quality, 3),
    oee: round(availability * performance * quality, 3),
  };
}

/** Sinh trend deterministic: cùng key + cùng bucket → cùng giá trị giữa các lần gọi. */
export function syntheticOeeTrend(key: string, fromMs: number, toMs: number, intervalMs: number) {
  const out: Array<{ time: string } & OeeBreakdown> = [];
  const start = Math.floor(fromMs / intervalMs) * intervalMs;
  for (let t = start; t <= toMs && out.length < 500; t += intervalMs) {
    const n = (salt: string) => (hashString(`${key}|${t}|${salt}`) % 1000) / 1000;
    const availability = round(0.75 + n('a') * 0.2, 3);
    const performance = round(0.7 + n('p') * 0.25, 3);
    const quality = round(0.95 + n('q') * 0.045, 3);
    out.push({ time: new Date(t).toISOString(), availability, performance, quality, oee: round(availability * performance * quality, 3) });
  }
  return out;
}

export function syntheticProduction(key: string, fromMs: number, toMs: number, intervalMs: number): ProductionPoint[] {
  const out: ProductionPoint[] = [];
  const start = Math.floor(fromMs / intervalMs) * intervalMs;
  const perHour = 1200;
  for (let t = start; t <= toMs && out.length < 500; t += intervalMs) {
    const h = hashString(`${key}|${t}`);
    const total = Math.round(((perHour * intervalMs) / 3_600_000) * (0.7 + (h % 300) / 1000));
    const defect = Math.round(total * (((h >>> 10) % 40) / 1000));
    out.push({ time: new Date(t).toISOString(), good: total - defect, defect });
  }
  return out;
}

export function downtimeStats(store: Store, fromMs: number, toMs: number): DowntimeEntry[] {
  const entries = new Map<string, DowntimeEntry>();
  for (const reason of store.downtimeReasons) {
    const h = hashString(`${reason.code}|${Math.floor(fromMs / 3_600_000)}`);
    entries.set(reason.code, { reasonCode: reason.code, label: reason.label, minutes: 5 + (h % 120), occurrences: 1 + (h % 7) });
  }
  // Cộng thêm các lần pause thật (từ REST/sync) trong khoảng thời gian.
  for (const event of store.jobEvents.values()) {
    if (event.action !== 'PAUSE' || !event.reasonCode) continue;
    const t = Date.parse(event.timestamp);
    if (t < fromMs || t > toMs) continue;
    const entry = entries.get(event.reasonCode);
    if (entry) entry.occurrences++;
  }
  return [...entries.values()].sort((a, b) => b.minutes - a.minutes);
}

export function countByStatus(machines: Machine[]): Record<MachineStatus, number> {
  const counts: Record<MachineStatus, number> = { RUNNING: 0, IDLE: 0, STOPPED: 0, MAINTENANCE: 0, OFFLINE: 0 };
  for (const m of machines) counts[m.status]++;
  return counts;
}

/** Chuyển "15m" | "1h" | "1d" → ms. */
export function parseInterval(value: string | null, fallbackMs: number): number {
  if (!value) return fallbackMs;
  const m = /^(\d+)([mhd])$/.exec(value);
  if (!m) return fallbackMs;
  const unit = { m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2] as 'm' | 'h' | 'd'];
  return Math.max(60_000, Number(m[1]) * unit);
}

/** Độ lệch cho phép giữa `to` client gửi lên và đồng hồ server khi xét đoạn đang mở. */
const OPEN_TOLERANCE_MS = 60_000;

/**
 * Cắt các đoạn timeline theo [fromMs, toMs]. Đoạn đang mở (`to: null`) giữ `null` khi khoảng chọn kéo tới hiện tại,
 * ngược lại bị đóng tại `toMs`.
 */
export function clipTimeline(
  segments: readonly MachineTimelineSegment[],
  fromMs: number,
  toMs: number,
  nowMs: number = Date.now(),
): MachineTimelineSegment[] {
  const out: MachineTimelineSegment[] = [];
  for (const seg of segments) {
    const start = Date.parse(seg.from);
    const end = seg.to ? Date.parse(seg.to) : Number.POSITIVE_INFINITY;
    if (fromMs >= toMs || end <= fromMs || start >= toMs) continue;
    // Đoạn đang mở giữ `to: null` khi khoảng chọn kéo tới "bây giờ". `toMs` của client thường trễ vài ms so với
    // đồng hồ server, nên chỉ coi là quá khứ khi trễ hơn OPEN_TOLERANCE_MS; khi đó cắt đoạn tại `toMs`.
    const stillOpen = seg.to === null && toMs >= nowMs - OPEN_TOLERANCE_MS;
    out.push({
      status: seg.status,
      from: new Date(Math.max(start, fromMs)).toISOString(),
      to: stillOpen ? null : new Date(Math.min(end, toMs)).toISOString(),
    });
  }
  return out;
}

export function timelineRows(store: Store, machines: readonly Machine[], fromMs: number, toMs: number): MachineTimelineRow[] {
  return machines.map((m) => ({
    machineId: m.id,
    code: m.code,
    lineId: m.lineId,
    segments: clipTimeline(store.timelines.get(m.id) ?? [], fromMs, toMs),
  }));
}

/**
 * Waterfall OEE: planned = thời gian kế hoạch (trừ bảo trì) × IDEAL_SPEED; mỗi bước trừ phần tổn thất của
 * Availability, Performance, Quality theo đúng thứ tự nhân của OEE, nên goodOutput = planned × OEE.
 */
export function productionWaterfall(store: Store, machines: readonly Machine[], fromMs: number, toMs: number): ProductionWaterfall {
  let plannedMs = 0;
  for (const m of machines) {
    for (const seg of store.timelines.get(m.id) ?? []) {
      if (seg.status === 'MAINTENANCE') continue;
      const start = Math.max(Date.parse(seg.from), fromMs);
      const end = Math.min(seg.to ? Date.parse(seg.to) : toMs, toMs);
      if (end > start) plannedMs += end - start;
    }
  }
  const planned = (plannedMs / 3_600_000) * IDEAL_SPEED;
  const { availability: a, performance: p, quality: q } = oeeForMachines(store, [...machines], fromMs, toMs);
  const afterA = planned * a;
  const afterP = afterA * p;
  const good = afterP * q;
  return {
    plannedOutput: Math.round(planned),
    availabilityLoss: Math.round(planned - afterA),
    performanceLoss: Math.round(afterA - afterP),
    qualityLoss: Math.round(afterP - good),
    goodOutput: Math.round(planned) - Math.round(planned - afterA) - Math.round(afterA - afterP) - Math.round(afterP - good),
    simulated: true,
  };
}
