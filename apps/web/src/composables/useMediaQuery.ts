import { onScopeDispose, readonly, ref, type Ref } from 'vue';

/** Màn hình điện thoại: dùng chung một mốc với các `@media (max-width: 640px)` trong SCSS. */
export const PHONE_QUERY = '(max-width: 640px)';

/**
 * Ref phản ánh một media query, tự cập nhật khi xoay máy hoặc đổi cỡ cửa sổ.
 * Gọi trong `setup()` (hoặc effect scope) để listener được gỡ khi component unmount.
 */
export function useMediaQuery(query: string): Readonly<Ref<boolean>> {
  // jsdom (test) không có matchMedia: coi như màn hình lớn.
  if (typeof window.matchMedia !== 'function') return readonly(ref(false));
  const mql = window.matchMedia(query);
  const matches = ref(mql.matches);
  const onChange = (e: MediaQueryListEvent) => {
    matches.value = e.matches;
  };
  mql.addEventListener('change', onChange);
  onScopeDispose(() => mql.removeEventListener('change', onChange));
  return readonly(matches);
}

export const useIsPhone = () => useMediaQuery(PHONE_QUERY);
