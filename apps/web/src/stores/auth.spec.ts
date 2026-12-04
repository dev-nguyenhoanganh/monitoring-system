import type { LoginResponse } from '@factory-pulse/contracts';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SESSION_KEY, useAuthStore } from './auth';

const { login, logout } = vi.hoisted(() => ({ login: vi.fn(), logout: vi.fn() }));
vi.mock('@/services/api/auth', () => ({ authApi: { login, logout } }));

const loginResponse: LoginResponse = {
  accessToken: 'acc-1',
  refreshToken: 'ref-1',
  tokenType: 'Bearer',
  expiresIn: 900,
  expiresAt: '2026-12-04T10:00:00.000Z',
  user: { id: 'U-2', username: 'supervisor', displayName: 'Trần Giám Sát', roles: ['SUPERVISOR'], factoryIds: ['FAC-001'] },
};

describe('auth store', () => {
  beforeEach(() => {
    localStorage.clear();
    login.mockReset();
    logout.mockReset();
    setActivePinia(createPinia());
  });

  it('login lưu token + user vào state và localStorage, gửi deviceId WEB-*', async () => {
    login.mockResolvedValue(loginResponse);
    const auth = useAuthStore();
    await auth.login('supervisor', 'password');

    expect(login).toHaveBeenCalledWith({ username: 'supervisor', password: 'password', deviceId: expect.stringMatching(/^WEB-/) });
    expect(auth.isAuthenticated).toBe(true);
    expect(auth.primaryRole).toBe('SUPERVISOR');
    expect(JSON.parse(localStorage.getItem(SESSION_KEY)!)).toMatchObject({ accessToken: 'acc-1', refreshToken: 'ref-1', user: { username: 'supervisor' } });
  });

  it('deviceId giữ nguyên giữa các lần login', async () => {
    login.mockResolvedValue(loginResponse);
    await useAuthStore().login('a', 'b');
    await useAuthStore().login('a', 'b');
    const [first, second] = login.mock.calls.map((c) => (c[0] as { deviceId: string }).deviceId);
    expect(first).toBe(second);
  });

  it('khôi phục session từ localStorage khi tạo store mới (reload trang)', async () => {
    login.mockResolvedValue(loginResponse);
    await useAuthStore().login('supervisor', 'password');

    setActivePinia(createPinia());
    const reloaded = useAuthStore();
    expect(reloaded.isAuthenticated).toBe(true);
    expect(reloaded.user?.displayName).toBe('Trần Giám Sát');
  });

  it('setTokens (sau refresh) cập nhật và persist cặp token mới', async () => {
    login.mockResolvedValue(loginResponse);
    const auth = useAuthStore();
    await auth.login('supervisor', 'password');
    auth.setTokens({ ...loginResponse, accessToken: 'acc-2', refreshToken: 'ref-2' });
    expect(JSON.parse(localStorage.getItem(SESSION_KEY)!)).toMatchObject({ accessToken: 'acc-2', refreshToken: 'ref-2' });
  });

  it('logout gọi API với refresh token rồi xoá session, kể cả khi API lỗi', async () => {
    login.mockResolvedValue(loginResponse);
    logout.mockRejectedValue(new Error('network'));
    const auth = useAuthStore();
    await auth.login('supervisor', 'password');
    await auth.logout();

    expect(logout).toHaveBeenCalledWith({ refreshToken: 'ref-1' });
    expect(auth.isAuthenticated).toBe(false);
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });

  it('dữ liệu localStorage hỏng → coi như chưa đăng nhập', () => {
    localStorage.setItem(SESSION_KEY, '{not json');
    expect(useAuthStore().isAuthenticated).toBe(false);
  });

  it('localStorage ném lỗi → store vẫn hoạt động', async () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceeded');
    });
    login.mockResolvedValue(loginResponse);
    const auth = useAuthStore();
    await expect(auth.login('supervisor', 'password')).resolves.toBeTruthy();
    expect(auth.isAuthenticated).toBe(true);
    spy.mockRestore();
  });
});
