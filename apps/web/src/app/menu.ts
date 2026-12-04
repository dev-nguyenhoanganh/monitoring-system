import type { Role } from '@factory-pulse/contracts';
import type { Component } from 'vue';
import type { RouteRecordRaw } from 'vue-router';
import { hasAnyRole } from '@/router/access';

export interface MenuItem {
  path: string;
  label: string;
  icon: Component;
}

/** Menu sidebar = các route có meta.menu mà user có quyền xem. */
export function buildMenu(routes: readonly RouteRecordRaw[], roles: readonly Role[]): MenuItem[] {
  return routes.flatMap((r) =>
    r.meta?.menu && hasAnyRole(roles, r.meta.roles) ? [{ path: `/${r.path}`, label: r.meta.menu.label, icon: r.meta.menu.icon }] : [],
  );
}
