import type { MachineStatus, MachineTimelineSegment } from '@factory-pulse/contracts';

export interface TimelineBlock {
  status: MachineStatus;
  from: string;
  to: string | null;
  durationMs: number;
  /** % chiều rộng trên thanh timeline. */
  percent: number;
}

/** Chuyển các đoạn trạng thái thành block để vẽ thanh ngang; đoạn đang mở (`to = null`) tính tới `now`. */
export function toTimelineBlocks(segments: readonly MachineTimelineSegment[], now: number = Date.now()): TimelineBlock[] {
  const sorted = [...segments].sort((a, b) => Date.parse(a.from) - Date.parse(b.from));
  const withDuration = sorted.map((s) => ({
    ...s,
    durationMs: Math.max(0, (s.to ? Date.parse(s.to) : now) - Date.parse(s.from)),
  }));
  const total = withDuration.reduce((sum, s) => sum + s.durationMs, 0);
  return withDuration.map((s) => ({ ...s, percent: total > 0 ? (s.durationMs / total) * 100 : 100 / withDuration.length }));
}
