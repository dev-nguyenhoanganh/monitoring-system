// Ghép các mảnh offline cho runtime thật: chọn LocalStore theo nền tảng, theo dõi mạng, tạo SyncEngine.
import { IS_DEMO } from '@/config';
import { isSimulatedOffline, onSimulatedOfflineChange } from '@/demo/network';
import { api } from '@/services/client';
import { getDeviceId } from '@/services/device';
import { uuid } from '@/utils/id';
import { KvLocalStore } from './kv-store';
import { SqliteLocalStore } from './sqlite-store';
import { SyncEngine } from './sync-engine';
import type { LocalStore } from './types';
// #ifdef APP-PLUS
import { openPlusSqlite } from './plus-sqlite-driver';
// #endif

const KV_KEY = 'fp.offline.v1';

function createStore(): LocalStore {
  // #ifdef APP-PLUS
  // App: SQLite thật (SRS FR-08). Driver mở DB lười ở lần gọi đầu tiên.
  let driver: ReturnType<typeof openPlusSqlite> | null = null;
  const lazy = () => (driver ??= openPlusSqlite());
  return new SqliteLocalStore({
    exec: async (s) => (await lazy()).exec(s),
    select: async (s) => (await lazy()).select(s),
  });
  // #endif
  // H5 (trình duyệt): không có plus.sqlite → document JSON trong storage, cùng interface.
   
  return new KvLocalStore({
    read: () => {
      const v: unknown = uni.getStorageSync(KV_KEY);
      return typeof v === 'string' && v !== '' ? v : null;
    },
    write: (v) => uni.setStorageSync(KV_KEY, v),
  });
}

export const localStore = createStore();

// ---------- trạng thái mạng ----------
let networkUp = true;
const onlineListeners = new Set<(online: boolean) => void>();

export const isOnline = (): boolean => networkUp && !isSimulatedOffline();

function emitOnline(): void {
  onlineListeners.forEach((fn) => fn(isOnline()));
}

export function onOnlineChange(fn: (online: boolean) => void): () => void {
  onlineListeners.add(fn);
  return () => onlineListeners.delete(fn);
}

let operatorIdGetter: () => string | null = () => null;
let changeListener: () => void = () => undefined;

export const syncEngine = new SyncEngine({
  store: localStore,
  sendBatch: (req) => api.sync.events(req),
  fetchJob: (id) => api.jobs.get(id),
  deviceId: getDeviceId,
  operatorId: () => operatorIdGetter(),
  isOnline,
  newId: uuid,
  onChange: () => changeListener(),
});

let started = false;

/** Gọi một lần khi đã có session (sync cần token + operatorId). */
export function startOffline(opts: { operatorId: () => string | null; onChange: () => void }): void {
  operatorIdGetter = opts.operatorId;
  changeListener = opts.onChange;
  if (started) {
    void syncEngine.syncNow();
    return;
  }
  started = true;

  uni.getNetworkType({
    success: (res) => {
      networkUp = res.networkType !== 'none';
      emitOnline();
    },
  });
  // Có mạng lại → gửi ngay, không đợi tới lượt retry theo backoff.
  uni.onNetworkStatusChange((res) => {
    networkUp = res.isConnected;
    emitOnline();
    if (isOnline()) void syncEngine.syncNow();
  });
  if (IS_DEMO) {
    onSimulatedOfflineChange(() => {
      emitOnline();
      if (isOnline()) void syncEngine.syncNow();
    });
  }
  void syncEngine.start();
}
