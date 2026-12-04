import { describe, expect, it } from 'vitest';
import { backoffCeiling, computeBackoff } from './backoff';

describe('backoff', () => {
  it('trần tăng gấp đôi từ 1s và dừng ở 30s', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 10].map((a) => backoffCeiling(a))).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000]);
  });

  it('attempt rất lớn không ra Infinity/NaN', () => {
    expect(backoffCeiling(10_000)).toBe(30_000);
    expect(computeBackoff(10_000, undefined, () => 1)).toBe(30_000);
  });

  it('full jitter: random=0 → 0, random=1 → đúng trần, ở giữa thì tỉ lệ', () => {
    expect(computeBackoff(3, undefined, () => 0)).toBe(0);
    expect(computeBackoff(3, undefined, () => 1)).toBe(8000);
    expect(computeBackoff(3, undefined, () => 0.5)).toBe(4000);
  });

  it('luôn nằm trong [0, trần] với random thật', () => {
    for (let attempt = 0; attempt < 12; attempt++) {
      for (let i = 0; i < 200; i++) {
        const d = computeBackoff(attempt);
        expect(d).toBeGreaterThanOrEqual(0);
        expect(d).toBeLessThanOrEqual(backoffCeiling(attempt));
      }
    }
  });

  it('random ngoài [0,1] bị kẹp lại', () => {
    expect(computeBackoff(0, undefined, () => 5)).toBe(1000);
    expect(computeBackoff(0, undefined, () => -1)).toBe(0);
  });

  it('tôn trọng option tuỳ chỉnh', () => {
    expect(computeBackoff(2, { baseMs: 100, maxMs: 300 }, () => 1)).toBe(300);
  });
});
