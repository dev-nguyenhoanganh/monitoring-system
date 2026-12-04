import type { Role } from '@factory-pulse/contracts';

/** Logic phân quyền thuần (không phụ thuộc Vue Router) để unit test. */

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Admin',
  SUPERVISOR: 'Supervisor',
  OPERATOR: 'Operator',
};

export function hasAnyRole(userRoles: readonly Role[], allowed: readonly Role[] | undefined): boolean {
  return !allowed || allowed.length === 0 || allowed.some((r) => userRoles.includes(r));
}

/** Trang mặc định sau khi login. */
export function homePathFor(roles: readonly Role[]): string {
  return roles.includes('ADMIN') || roles.includes('SUPERVISOR') ? '/dashboard' : '/machines';
}

export interface GuardTarget {
  path: string;
  fullPath: string;
  meta: { public?: boolean; roles?: readonly Role[] };
}

export interface GuardSession {
  isAuthenticated: boolean;
  roles: readonly Role[];
}

export type GuardResult = true | { path: string; query?: Record<string, string> } | { name: 'forbidden' };

/**
 * Chỉ chấp nhận redirect nội bộ để tránh open redirect: bắt đầu bằng một dấu "/" duy nhất,
 * không có backslash (browser chuẩn hoá backslash thành "/") hay ký tự điều khiển.
 */
export function safeRedirect(value: unknown, fallback: string): string {
  const unsafeChar = (v: string) => [...v].some((c) => c === '\\' || c.charCodeAt(0) < 0x20);
  return typeof value === 'string' &&
    value.startsWith('/') &&
    !value.startsWith('//') &&
    !unsafeChar(value) &&
    !value.startsWith('/login')
    ? value
    : fallback;
}

export function resolveAccess(to: GuardTarget, session: GuardSession): GuardResult {
  if (to.meta.public) {
    // Đã đăng nhập mà vào /login → về trang chủ theo role.
    if (to.path === '/login' && session.isAuthenticated) return { path: homePathFor(session.roles) };
    return true;
  }
  if (!session.isAuthenticated) {
    return to.fullPath === '/' ? { path: '/login' } : { path: '/login', query: { redirect: to.fullPath } };
  }
  if (!hasAnyRole(session.roles, to.meta.roles)) return { name: 'forbidden' };
  return true;
}
