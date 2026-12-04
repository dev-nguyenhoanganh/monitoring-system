import { describe, expect, it } from 'vitest';
import { hexToRgb01 } from './palette';
import { resolveAnimating } from './motion';

describe('resolveAnimating', () => {
  it('reduced motion luôn đứng yên, kể cả khi người dùng chọn chạy', () => {
    expect(resolveAnimating({ userPaused: false, reducedMotion: true, phone: false })).toBe(false);
  });

  it('chưa chọn: desktop chạy, điện thoại đứng yên', () => {
    expect(resolveAnimating({ userPaused: null, reducedMotion: false, phone: false })).toBe(true);
    expect(resolveAnimating({ userPaused: null, reducedMotion: false, phone: true })).toBe(false);
  });

  it('lựa chọn của người dùng thắng mặc định theo thiết bị', () => {
    expect(resolveAnimating({ userPaused: true, reducedMotion: false, phone: false })).toBe(false);
    expect(resolveAnimating({ userPaused: false, reducedMotion: false, phone: true })).toBe(true);
  });
});

describe('hexToRgb01', () => {
  it('đổi màu hex sang vec3 0..1', () => {
    expect(hexToRgb01('#ff8000')).toEqual([1, 128 / 255, 0]);
  });

  it('báo lỗi với màu sai định dạng', () => {
    expect(() => hexToRgb01('red')).toThrow();
  });
});
