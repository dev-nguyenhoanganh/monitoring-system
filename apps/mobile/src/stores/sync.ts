import type { SyncStatus } from '@factory-pulse/contracts';
import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { isOnline, localStore, onOnlineChange, startOffline, syncEngine } from '@/offline';
import { LAST_SYNC_KEY, type SyncReport } from '@/offline/sync-engine';
import type { QueueItem } from '@/offline/types';
import { useJobsStore } from './jobs';
import { useSessionStore } from './session';

/** Trạng thái outbox cho UI: thanh trạng thái đồng bộ, badge, màn Đồng bộ. */
export const useSyncStore = defineStore('sync', () => {
  const items = ref<QueueItem[]>([]);
  const online = ref(isOnline());
  const lastSyncedAt = ref<string | null>(null);
  const lastReport = ref<SyncReport | null>(null);

  const count = (s: SyncStatus) => items.value.filter((i) => i.syncStatus === s).length;
  const pending = computed(() => count('PENDING'));
  const syncing = computed(() => count('SYNCING'));
  const failed = computed(() => count('FAILED'));
  const conflicts = computed(() => count('CONFLICT'));
  const unsynced = computed(() => pending.value + syncing.value + failed.value);

  async function refresh(): Promise<void> {
    items.value = await localStore.listQueue();
    lastSyncedAt.value = await localStore.getMeta<string>(LAST_SYNC_KEY);
    // CONFLICT làm Job local bị thay bằng bản server → màn hình đang mở phải thấy ngay.
    await useJobsStore().reloadFromLocal();
  }

  let started = false;
  function ensureStarted(): void {
    if (started) return;
    started = true;
    const session = useSessionStore();
    onOnlineChange((v) => (online.value = v));
    startOffline({ operatorId: () => session.user?.id ?? null, onChange: () => void refresh() });
    void refresh();
  }

  async function syncNow(): Promise<SyncReport> {
    lastReport.value = await syncEngine.syncNow();
    await refresh();
    return lastReport.value;
  }

  async function retryFailed(): Promise<SyncReport> {
    lastReport.value = await syncEngine.retryFailed();
    await refresh();
    return lastReport.value;
  }

  return { items, online, lastSyncedAt, lastReport, pending, syncing, failed, conflicts, unsynced, refresh, ensureStarted, syncNow, retryFailed };
});
