import { afterEach, describe, expect, it, vi } from 'vitest';
import { effectScope } from 'vue';
import { useMediaQuery } from './useMediaQuery';

describe('useMediaQuery', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('trả false khi môi trường không có matchMedia', () => {
    vi.stubGlobal('matchMedia', undefined);
    const scope = effectScope();
    const m = scope.run(() => useMediaQuery('(max-width: 640px)'))!;
    expect(m.value).toBe(false);
    scope.stop();
  });

  it('theo dõi thay đổi và gỡ listener khi scope dừng', () => {
    let listener: ((e: { matches: boolean }) => void) | null = null;
    const mql = {
      matches: true,
      addEventListener: vi.fn((_t: string, fn: (e: { matches: boolean }) => void) => (listener = fn)),
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal('matchMedia', vi.fn(() => mql));
    const scope = effectScope();
    const m = scope.run(() => useMediaQuery('(max-width: 640px)'))!;
    expect(m.value).toBe(true);
    listener!({ matches: false });
    expect(m.value).toBe(false);
    scope.stop();
    expect(mql.removeEventListener).toHaveBeenCalledWith('change', listener);
  });
});
