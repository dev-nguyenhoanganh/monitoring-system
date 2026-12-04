import { describe, expect, it } from 'vitest';
import { computeKpis, formatPercent, rangeQuery, toPareto } from './metrics';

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
