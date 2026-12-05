import type { LoginResponse, TokenPair, UserProfile } from '@factory-pulse/contracts';
import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { syncEngine } from '@/offline';
import { api, bindAuth } from '@/services/client';
import { getDeviceId } from '@/services/device';
import { AppError } from '@/services/errors';
import { readJson, removeKey, writeJson } from '@/utils/storage';

const KEY = 'fp.session';

interface PersistedSession {
  user: UserProfile;
  tokens: TokenPair;
}

export const LOGIN_PAGE = '/pages/login/login';
export const HOME_PAGE = '/pages/jobs/jobs';

/**
 * Phiên đăng nhập của Operator. Token lưu trong storage để mở lại app không phải login lại
 * (PDA dùng chung theo ca; logout xoá hẳn).
 */
export const useSessionStore = defineStore('session', () => {
  const saved = readJson<PersistedSession>(KEY);
  const user = ref<UserProfile | null>(saved?.user ?? null);
  const tokens = ref<TokenPair | null>(saved?.tokens ?? null);

  const isLoggedIn = computed(() => user.value !== null && tokens.value !== null);

  function persist(): void {
    if (user.value && tokens.value) writeJson(KEY, { user: user.value, tokens: tokens.value } satisfies PersistedSession);
    else removeKey(KEY);
  }

  function clear(): void {
    user.value = null;
    tokens.value = null;
    persist();
  }

  bindAuth({
    getAccessToken: () => tokens.value?.accessToken ?? null,
    getRefreshToken: () => tokens.value?.refreshToken ?? null,
    saveTokens: (pair) => {
      tokens.value = pair;
      persist();
    },
    onSessionExpired: () => {
      if (!isLoggedIn.value) return;
      clear();
      uni.showToast({ title: 'Phiên đăng nhập đã hết', icon: 'none' });
      uni.reLaunch({ url: LOGIN_PAGE });
    },
  });

  async function login(username: string, password: string): Promise<void> {
    const res: LoginResponse = await api.auth.login({ username, password, deviceId: getDeviceId() });
    // App mobile chỉ dành cho Operator (SRS 4.3). Supervisor/Admin dùng web.
    if (!res.user.roles.includes('OPERATOR')) {
      await api.auth.logout({ refreshToken: res.refreshToken }).catch(() => undefined);
      throw new AppError({ code: 'FORBIDDEN', message: 'App mobile chỉ dành cho Operator. Supervisor/Admin dùng web dashboard.', status: 403 });
    }
    const { user: profile, ...pair } = res;
    user.value = profile;
    tokens.value = pair;
    persist();
    // Server có thể đã nhận sequence lớn hơn bộ đếm local (cài lại app) → đồng bộ bộ đếm trước khi ghi event mới.
    await api.sync
      .status(getDeviceId())
      .then((s) => syncEngine.seedSequences(s.lastSequenceByJob))
      .catch(() => undefined);
  }

  async function logout(): Promise<void> {
    const refreshToken = tokens.value?.refreshToken;
    clear();
    if (refreshToken) await api.auth.logout({ refreshToken }).catch(() => undefined);
    uni.reLaunch({ url: LOGIN_PAGE });
  }

  return { user, tokens, isLoggedIn, login, logout };
});

/** Gọi trong `onShow` của mọi trang cần đăng nhập (UniApp không có router guard). */
export function requireSession(): boolean {
  const session = useSessionStore();
  if (session.isLoggedIn) return true;
  uni.reLaunch({ url: LOGIN_PAGE });
  return false;
}
