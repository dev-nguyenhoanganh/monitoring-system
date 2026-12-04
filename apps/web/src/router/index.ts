import type { Role } from '@factory-pulse/contracts';
import { Bell, Monitor, Odometer, Tickets } from '@element-plus/icons-vue';
import type { Component } from 'vue';
import { createRouter, createWebHashHistory, createWebHistory, type RouteRecordRaw } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import { homePathFor, resolveAccess } from './access';

declare module 'vue-router' {
  interface RouteMeta {
    /** Không cần đăng nhập. */
    public?: boolean;
    /** Role được phép; bỏ trống = mọi user đã đăng nhập. Route con kế thừa từ cha nếu không khai báo. */
    roles?: Role[];
    title?: string;
    /** Có mặt trong sidebar. */
    menu?: { label: string; icon: Component };
  }
}

const SUPERVISION: Role[] = ['ADMIN', 'SUPERVISOR'];

export const appRoutes: RouteRecordRaw[] = [
  {
    path: 'dashboard',
    name: 'dashboard',
    component: () => import('@/features/dashboard/DashboardView.vue'),
    meta: { title: 'Dashboard', roles: SUPERVISION, menu: { label: 'Dashboard', icon: Odometer } },
  },
  {
    path: 'machines',
    name: 'machines',
    component: () => import('@/features/machines/MachineListView.vue'),
    meta: { title: 'Danh sách máy', menu: { label: 'Máy móc', icon: Monitor } },
  },
  {
    path: 'machines/:id',
    name: 'machine-detail',
    component: () => import('@/features/machines/MachineDetailView.vue'),
    props: true,
    meta: { title: 'Chi tiết máy' },
  },
  {
    path: 'andon',
    name: 'andon',
    component: () => import('@/features/andon/AndonView.vue'),
    meta: { title: 'Andon', roles: SUPERVISION, menu: { label: 'Andon', icon: Bell } },
  },
  {
    path: 'jobs',
    name: 'jobs',
    component: () => import('@/features/jobs/JobsView.vue'),
    meta: { title: 'Jobs', menu: { label: 'Jobs', icon: Tickets } },
  },
  {
    path: '403',
    name: 'forbidden',
    component: () => import('@/features/errors/ForbiddenView.vue'),
    meta: { title: 'Không có quyền' },
  },
];

const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'login',
    component: () => import('@/features/auth/LoginView.vue'),
    meta: { public: true, title: 'Đăng nhập' },
  },
  {
    path: '/',
    component: () => import('@/app/AppLayout.vue'),
    children: [{ path: '', name: 'home', redirect: () => homePathFor(useAuthStore().roles) }, ...appRoutes],
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/features/errors/NotFoundView.vue'),
    meta: { public: true, title: 'Không tìm thấy' },
  },
];

export const router = createRouter({
  // Bản demo được host tĩnh (GitHub Pages, Firebase Hosting) không có rewrite về index.html
  // → dùng hash (`/#/machines`) để F5 ở mọi trang vẫn chạy. Build thường giữ URL sạch.
  history: import.meta.env.MODE === 'demo' ? createWebHashHistory(import.meta.env.BASE_URL) : createWebHistory(import.meta.env.BASE_URL),
  routes,
});

router.beforeEach((to) => {
  const auth = useAuthStore();
  return resolveAccess(
    { path: to.path, fullPath: to.fullPath, meta: { public: to.meta.public, roles: to.meta.roles } },
    { isAuthenticated: auth.isAuthenticated, roles: auth.roles },
  );
});

router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} · FactoryPulse` : 'FactoryPulse';
});
