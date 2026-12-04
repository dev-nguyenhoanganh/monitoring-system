import { describe, expect, it } from 'vitest';
import { buildMenu } from '@/app/menu';
import { hasAnyRole, homePathFor, resolveAccess, safeRedirect, type GuardTarget } from './access';

const target = (path: string, meta: GuardTarget['meta'] = {}): GuardTarget => ({ path, fullPath: path, meta });
const anon = { isAuthenticated: false, roles: [] };
const supervisor = { isAuthenticated: true, roles: ['SUPERVISOR'] as const };
const operator = { isAuthenticated: true, roles: ['OPERATOR'] as const };

describe('router access', () => {
  it('trang chủ theo role', () => {
    expect(homePathFor(['ADMIN'])).toBe('/dashboard');
    expect(homePathFor(['SUPERVISOR'])).toBe('/dashboard');
    expect(homePathFor(['OPERATOR'])).toBe('/machines');
  });

  it('chưa đăng nhập → /login kèm redirect', () => {
    expect(resolveAccess(target('/machines?q=cnc'), anon)).toEqual({ path: '/login', query: { redirect: '/machines?q=cnc' } });
    expect(resolveAccess(target('/'), anon)).toEqual({ path: '/login' });
  });

  it('route public luôn vào được; đã login mà vào /login → về home', () => {
    expect(resolveAccess(target('/login', { public: true }), anon)).toBe(true);
    expect(resolveAccess(target('/login', { public: true }), operator)).toEqual({ path: '/machines' });
  });

  it('sai role → 403, đúng role → cho qua', () => {
    const dashboard = target('/dashboard', { roles: ['ADMIN', 'SUPERVISOR'] });
    expect(resolveAccess(dashboard, operator)).toEqual({ name: 'forbidden' });
    expect(resolveAccess(dashboard, supervisor)).toBe(true);
    expect(resolveAccess(target('/machines'), operator)).toBe(true);
  });

  it('hasAnyRole: không khai báo roles = mọi user', () => {
    expect(hasAnyRole(['OPERATOR'], undefined)).toBe(true);
    expect(hasAnyRole(['OPERATOR'], [])).toBe(true);
    expect(hasAnyRole([], ['ADMIN'])).toBe(false);
  });

  it('safeRedirect chặn open redirect', () => {
    expect(safeRedirect('/machines/MCH-001', '/x')).toBe('/machines/MCH-001');
    expect(safeRedirect('//evil.com', '/x')).toBe('/x');
    expect(safeRedirect('/\\evil.com', '/x')).toBe('/x');
    expect(safeRedirect('/a\\b', '/x')).toBe('/x');
    expect(safeRedirect('/\tevil.com', '/x')).toBe('/x');
    expect(safeRedirect('https://evil.com', '/x')).toBe('/x');
    expect(safeRedirect('/login?redirect=/a', '/x')).toBe('/x');
    expect(safeRedirect(undefined, '/x')).toBe('/x');
  });

  it('menu lọc theo role', () => {
    const icon = {};
    const routes = [
      { path: 'dashboard', component: icon, meta: { roles: ['ADMIN', 'SUPERVISOR'] as const, menu: { label: 'Dashboard', icon } } },
      { path: 'machines', component: icon, meta: { menu: { label: 'Máy móc', icon } } },
      { path: 'andon', component: icon, meta: { roles: ['ADMIN', 'SUPERVISOR'] as const, menu: { label: 'Andon', icon } } },
      { path: 'jobs', component: icon, meta: { menu: { label: 'Jobs', icon } } },
      { path: '403', component: icon, meta: {} },
    ].map((r) => ({ ...r, meta: { ...r.meta, roles: r.meta.roles ? [...r.meta.roles] : undefined } }));
    expect(buildMenu(routes, ['OPERATOR']).map((m) => m.path)).toEqual(['/machines', '/jobs']);
    expect(buildMenu(routes, ['SUPERVISOR']).map((m) => m.path)).toEqual(['/dashboard', '/machines', '/andon', '/jobs']);
  });
});
