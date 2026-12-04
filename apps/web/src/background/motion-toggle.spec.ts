import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope } from 'vue';

/** matchMedia giả: chỉ các query trong `matching` trả về true. */
function stubMatchMedia(matching: string[]) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((q: string) => ({ matches: matching.includes(q), addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  );
}

// motion.ts đọc localStorage lúc import → import lại module mới cho mỗi test.
async function setup() {
  vi.resetModules();
  const mod = await import('./motion');
  const scope = effectScope();
  const motion = scope.run(() => mod.useBackgroundMotion())!;
  return { mod, motion, scope };
}

describe('useBackgroundMotion().toggle', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('tạm dừng rồi chạy lại, và lưu lựa chọn vào localStorage', async () => {
    stubMatchMedia([]);
    const { motion, scope } = await setup();
    expect(motion.animating.value).toBe(true);
    motion.toggle();
    expect(motion.animating.value).toBe(false);
    expect(localStorage.getItem('fp.bgMotionPaused')).toBe('true');
    motion.toggle();
    expect(motion.animating.value).toBe(true);
    expect(localStorage.getItem('fp.bgMotionPaused')).toBe('false');
    scope.stop();
  });

  it('nhớ lựa chọn sau khi tải lại trang', async () => {
    stubMatchMedia([]);
    localStorage.setItem('fp.bgMotionPaused', 'true');
    const { motion, scope } = await setup();
    expect(motion.animating.value).toBe(false);
    scope.stop();
  });

  it('reduced motion: không chạy và toggle không làm gì', async () => {
    const { REDUCED_MOTION_QUERY } = await import('./motion');
    stubMatchMedia([REDUCED_MOTION_QUERY]);
    const { motion, scope } = await setup();
    expect(motion.animating.value).toBe(false);
    motion.toggle();
    expect(motion.animating.value).toBe(false);
    expect(localStorage.getItem('fp.bgMotionPaused')).toBeNull();
    scope.stop();
  });
});
