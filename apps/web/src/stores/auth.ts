import type { Role, TokenPair, UserProfile } from '@factory-pulse/contracts';
import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { authApi } from '@/services/api/auth';
import { getDeviceId } from '@/services/device';
import { readJson, removeKey, writeJson } from '@/utils/storage';

export const SESSION_KEY = 'fp.session';

interface PersistedSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  user: UserProfile;
}

function loadSession(): PersistedSession | null {
  const s = readJson<PersistedSession>(SESSION_KEY);
  // Dữ liệu hỏng/thiếu field → coi như chưa đăng nhập.
  return s && s.accessToken && s.refreshToken && s.user?.roles ? s : null;
}

export const useAuthStore = defineStore('auth', () => {
  const initial = loadSession();
  const accessToken = ref<string | null>(initial?.accessToken ?? null);
  const refreshToken = ref<string | null>(initial?.refreshToken ?? null);
  const expiresAt = ref<string | null>(initial?.expiresAt ?? null);
  const user = ref<UserProfile | null>(initial?.user ?? null);

  const isAuthenticated = computed(() => !!accessToken.value && !!user.value);
  const roles = computed<Role[]>(() => user.value?.roles ?? []);
  /** Role hiển thị trên header (user mock chỉ có 1 role). */
  const primaryRole = computed<Role | null>(() => roles.value[0] ?? null);

  function persist(): void {
    if (accessToken.value && refreshToken.value && expiresAt.value && user.value) {
      writeJson(SESSION_KEY, {
        accessToken: accessToken.value,
        refreshToken: refreshToken.value,
        expiresAt: expiresAt.value,
        user: user.value,
      } satisfies PersistedSession);
    }
  }

  function setTokens(pair: TokenPair): void {
    accessToken.value = pair.accessToken;
    refreshToken.value = pair.refreshToken;
    expiresAt.value = pair.expiresAt;
    persist();
  }

  async function login(username: string, password: string): Promise<UserProfile> {
    const res = await authApi.login({ username, password, deviceId: getDeviceId() });
    user.value = res.user;
    setTokens(res);
    return res.user;
  }

  function clear(): void {
    accessToken.value = null;
    refreshToken.value = null;
    expiresAt.value = null;
    user.value = null;
    removeKey(SESSION_KEY);
  }

  /** Gọi server để thu hồi refresh token; dù server lỗi vẫn xoá session ở client. */
  async function logout(): Promise<void> {
    const token = refreshToken.value;
    try {
      if (token) await authApi.logout({ refreshToken: token });
    } catch {
      /* best effort */
    } finally {
      clear();
    }
  }

  return { accessToken, refreshToken, expiresAt, user, isAuthenticated, roles, primaryRole, login, logout, setTokens, clear };
});
