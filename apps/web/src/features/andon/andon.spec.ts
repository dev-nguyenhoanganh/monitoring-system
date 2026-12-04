import { describe, expect, it } from 'vitest';
import { andonActionsFor, andonFiltersToApi, andonFiltersToQuery, openCountDelta, parseAndonFilters } from './andon';

describe('andon actions', () => {
  it('Acknowledge chỉ khi OPEN, Resolve khi chưa RESOLVED (mirror mock routes/andon.ts)', () => {
    expect(andonActionsFor('OPEN')).toEqual({ acknowledge: true, resolve: true });
    expect(andonActionsFor('ACKNOWLEDGED')).toEqual({ acknowledge: false, resolve: true });
    expect(andonActionsFor('RESOLVED')).toEqual({ acknowledge: false, resolve: false });
  });
});

describe('andon filters', () => {
  it('parse + round-trip URL, bỏ giá trị lạ', () => {
    const f = parseAndonFilters({ status: 'OPEN', severity: 'CRITICAL', page: '2' });
    expect(f).toEqual({ status: 'OPEN', severity: 'CRITICAL', page: 2, size: 20 });
    expect(andonFiltersToQuery(f)).toEqual({ status: 'OPEN', severity: 'CRITICAL', page: '2' });
    expect(parseAndonFilters({ status: 'CLOSED', severity: 'LOW' })).toEqual({ status: '', severity: '', page: 1, size: 20 });
    expect(andonFiltersToApi(parseAndonFilters({}))).toEqual({ page: 1, size: 20 });
  });
});

describe('openCountDelta', () => {
  it('tính chênh lệch số alert OPEN', () => {
    expect(openCountDelta('OPEN', 'ACKNOWLEDGED')).toBe(-1);
    expect(openCountDelta('ACKNOWLEDGED', 'RESOLVED')).toBe(0);
    expect(openCountDelta('OPEN', 'OPEN')).toBe(0);
    expect(openCountDelta(undefined, 'OPEN')).toBe(1); // alert mới tạo
    expect(openCountDelta(undefined, 'RESOLVED')).toBeNull(); // không biết trước đó → cần gọi lại API
  });
});
