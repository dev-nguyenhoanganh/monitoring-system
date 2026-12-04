import type { MachineTimelineSegment } from '@factory-pulse/contracts';
import { describe, expect, it } from 'vitest';
import { clipTimeline } from '../src/domain/metrics';

const T = (min: number) => Date.UTC(2026, 0, 1, 8, min);
const iso = (min: number) => new Date(T(min)).toISOString();

describe('clipTimeline', () => {
  const segments: MachineTimelineSegment[] = [
    { status: 'RUNNING', from: iso(0), to: iso(10) },
    { status: 'IDLE', from: iso(10), to: iso(20) },
    { status: 'RUNNING', from: iso(20), to: null },
  ];

  it('bỏ đoạn nằm ngoài khoảng và cắt hai đầu', () => {
    expect(clipTimeline(segments, T(5), T(15), T(60))).toEqual([
      { status: 'RUNNING', from: iso(5), to: iso(10) },
      { status: 'IDLE', from: iso(10), to: iso(15) },
    ]);
  });

  it('giữ đoạn đang mở là to: null khi khoảng kéo tới hiện tại', () => {
    expect(clipTimeline(segments, T(25), T(60), T(60))).toEqual([{ status: 'RUNNING', from: iso(25), to: null }]);
  });

  it('đóng đoạn đang mở tại toMs khi khoảng kết thúc ở quá khứ', () => {
    expect(clipTimeline(segments, T(15), T(30), T(60))).toEqual([
      { status: 'IDLE', from: iso(15), to: iso(20) },
      { status: 'RUNNING', from: iso(20), to: iso(30) },
    ]);
  });

  it('trả mảng rỗng khi khoảng rỗng hoặc không có đoạn nào', () => {
    expect(clipTimeline(segments, T(30), T(30), T(60))).toEqual([]);
    expect(clipTimeline([], T(0), T(60), T(60))).toEqual([]);
  });
});
