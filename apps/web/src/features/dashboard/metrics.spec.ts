import { describe, expect, it } from 'vitest';
import { computeKpis, formatPercent, rangeQuery, timelineStart, toPareto, toTimelineBars, toWaterfallBars } from './metrics';

describe('dashboard metrics', () => {
  it('computeKpis đếm theo trạng thái và cộng sản lượng', () => {
    const k = computeKpis([
      { status: 'RUNNING', latestTelemetry: { productionCount: 100 } as never },
      { status: 'RUNNING', latestTelemetry: null },
      { status: 'STOPPED', latestTelemetry: { productionCount: 5 } as never },
    ]);
    expect(k.total).toBe(3);
    expect(k.byStatus).toEqual({ RUNNING: 2, IDLE: 0, STOPPED: 1, MAINTENANCE: 0, OFFLINE: 0 });
    expect(k.production).toBe(105);
  });

  it('toPareto sắp giảm dần và tính % tích luỹ tới 100', () => {
    const rows = toPareto([
      { reasonCode: 'A', label: 'A', minutes: 10, occurrences: 1 },
      { reasonCode: 'B', label: 'B', minutes: 60, occurrences: 2 },
      { reasonCode: 'C', label: 'C', minutes: 30, occurrences: 1 },
    ]);
    expect(rows.map((r) => r.reasonCode)).toEqual(['B', 'C', 'A']);
    expect(rows.map((r) => r.cumulativePercent)).toEqual([60, 90, 100]);
    expect(toPareto([])).toEqual([]);
  });

  it('rangeQuery tính from/to/interval theo khoảng thời gian', () => {
    const now = Date.parse('2026-12-04T12:00:00Z');
    expect(rangeQuery('4h', now)).toEqual({ from: '2026-12-04T08:00:00.000Z', to: '2026-12-04T12:00:00.000Z', interval: '15m' });
    expect(rangeQuery('24h', now).interval).toBe('1h');
  });

  it('formatPercent', () => {
    expect(formatPercent(0.7234)).toBe('72.3%');
    expect(formatPercent(null)).toBe('—');
  });
});

describe('toTimelineBars / timelineStart', () => {
  const rows = [
    {
      machineId: 'M1',
      code: 'MCH-001',
      lineId: 'LINE-01',
      segments: [
        { status: 'RUNNING' as const, from: '2026-12-04T08:00:00Z', to: '2026-12-04T08:10:00Z' },
        { status: 'STOPPED' as const, from: '2026-12-04T08:10:00Z', to: null },
      ],
    },
    { machineId: 'M2', code: 'MCH-002', lineId: 'LINE-01', segments: [{ status: 'IDLE' as const, from: '2026-12-04T08:05:00Z', to: null }] },
  ];
  const now = Date.parse('2026-12-04T08:20:00Z');

  it('mỗi đoạn thành một thanh theo hàng; đoạn đang mở kéo tới now', () => {
    expect(toTimelineBars(rows, now)).toEqual([
      [0, Date.parse('2026-12-04T08:00:00Z'), Date.parse('2026-12-04T08:10:00Z'), 'RUNNING'],
      [0, Date.parse('2026-12-04T08:10:00Z'), now, 'STOPPED'],
      [1, Date.parse('2026-12-04T08:05:00Z'), now, 'IDLE'],
    ]);
  });

  it('mốc bắt đầu = đoạn sớm nhất, không có dữ liệu thì dùng fallback', () => {
    expect(timelineStart(rows, 0)).toBe(Date.parse('2026-12-04T08:00:00Z'));
    expect(timelineStart([], 123)).toBe(123);
  });
});

describe('toWaterfallBars', () => {
  it('tổn thất treo từ mức còn lại trước đó, cột cuối là sản phẩm đạt', () => {
    const bars = toWaterfallBars({
      plannedOutput: 1000,
      availabilityLoss: 200,
      performanceLoss: 100,
      qualityLoss: 50,
      goodOutput: 650,
      simulated: true,
    });
    expect(bars.map((b) => [b.key, b.base, b.value])).toEqual([
      ['planned', 0, 1000],
      ['availability', 800, 200],
      ['performance', 700, 100],
      ['quality', 650, 50],
      ['good', 0, 650],
    ]);
  });
});
