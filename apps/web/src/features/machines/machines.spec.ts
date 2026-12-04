import { describe, expect, it } from 'vitest';
import { filtersToApi, filtersToQuery, parseFilters } from './list-query';
import { toTimelineBlocks } from './timeline';

describe('machine list query', () => {
  it('parse URL query, bỏ giá trị không hợp lệ', () => {
    expect(parseFilters({ q: ' cnc ', status: 'RUNNING', page: '3', size: '50', lineId: 'LINE-01' })).toEqual({
      q: 'cnc',
      status: 'RUNNING',
      page: 3,
      size: 50,
      lineId: 'LINE-01',
    });
    expect(parseFilters({ status: 'BROKEN', page: '-1', size: '999' })).toEqual({ q: '', status: '', page: 1, size: 20, lineId: '' });
  });

  it('round-trip filter ↔ URL, bỏ giá trị mặc định', () => {
    const f = parseFilters({ q: 'press', page: '2' });
    expect(filtersToQuery(f)).toEqual({ q: 'press', page: '2' });
    expect(filtersToQuery(parseFilters({}))).toEqual({});
    expect(filtersToApi(f)).toEqual({ q: 'press', page: 2, size: 20 });
  });
});

describe('timeline blocks', () => {
  it('tính % theo thời lượng, đoạn đang mở tính tới now', () => {
    const t0 = Date.parse('2026-12-04T08:00:00Z');
    const blocks = toTimelineBlocks(
      [
        { status: 'IDLE', from: '2026-12-04T08:30:00Z', to: null },
        { status: 'RUNNING', from: '2026-12-04T08:00:00Z', to: '2026-12-04T08:30:00Z' },
      ],
      t0 + 60 * 60_000,
    );
    expect(blocks.map((b) => [b.status, Math.round(b.percent)])).toEqual([
      ['RUNNING', 50],
      ['IDLE', 50],
    ]);
  });
});
