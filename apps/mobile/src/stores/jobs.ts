import type { DowntimeReason, Job, JobAction } from '@factory-pulse/contracts';
import { defineStore } from 'pinia';
import { ref } from 'vue';
import { localStore, syncEngine } from '@/offline';
import { mergeServerJobs } from '@/offline/sync-engine';
import { api } from '@/services/client';
import { toAppError } from '@/services/errors';
import { readJson, writeJson } from '@/utils/storage';

const REASONS_KEY = 'fp.downtimeReasons';

/**
 * Job của Operator (`mine=true`), offline-first (FR-08):
 * - Đọc: server khi có mạng (gộp với bản local còn event chưa sync), lỗi mạng → bản cache trong LocalStore.
 * - Ghi: mọi thao tác đi qua outbox của SyncEngine, kể cả khi đang online → chỉ một đường đi, giữ đúng thứ tự.
 */
export const useJobsStore = defineStore('jobs', () => {
  const items = ref<Job[]>([]);
  const loading = ref(false);
  /** true: danh sách đang hiển thị lấy từ cache vì không gọi được server. */
  const fromCache = ref(false);
  const reasons = ref<DowntimeReason[]>(readJson<DowntimeReason[]>(REASONS_KEY) ?? []);

  function upsert(job: Job): void {
    const i = items.value.findIndex((j) => j.id === job.id);
    if (i >= 0) items.value.splice(i, 1, job);
    else items.value.push(job);
  }

  async function fetchMine(): Promise<void> {
    loading.value = true;
    try {
      const page = await api.jobs.list({ mine: true, size: 100 });
      const merged = mergeServerJobs(page.items, await localStore.listJobs(), await localStore.listQueue());
      await localStore.saveJobs(merged);
      items.value = merged;
      fromCache.value = false;
    } catch (err) {
      if (!toAppError(err).isNetwork) throw err;
      items.value = await localStore.listJobs();
      fromCache.value = true;
      if (items.value.length === 0) throw err;
    } finally {
      loading.value = false;
    }
  }

  /** Mở chi tiết: ưu tiên bản local nếu Job còn event chưa sync, không thì hỏi server, offline thì dùng cache. */
  async function fetchOne(id: string): Promise<Job> {
    try {
      const server = await api.jobs.get(id);
      const [job] = mergeServerJobs([server], await localStore.listJobs(), await localStore.listQueue());
      await localStore.saveJobs([job!]);
      upsert(job!);
      return job!;
    } catch (err) {
      const cached = toAppError(err).isNetwork ? await localStore.getJob(id) : null;
      if (!cached) throw err;
      upsert(cached);
      return cached;
    }
  }

  async function loadReasons(): Promise<DowntimeReason[]> {
    if (reasons.value.length === 0) {
      reasons.value = await api.jobs.downtimeReasons();
      // Cache để Pause có lý do được cả khi offline.
      writeJson(REASONS_KEY, reasons.value);
    }
    return reasons.value;
  }

  /** Thao tác Job: validate local → outbox → UI cập nhật ngay; đồng bộ chạy nền. */
  async function perform(job: Job, action: JobAction, extra: { reasonCode?: string; actualQuantity?: number } = {}): Promise<Job> {
    const updated = await syncEngine.enqueue(job.id, action, extra);
    upsert(updated);
    return updated;
  }

  /** Sau khi sync có CONFLICT, Job local đã được thay bằng bản server → đọc lại. */
  async function reloadFromLocal(): Promise<void> {
    const local = await localStore.listJobs();
    const byId = new Map(local.map((j) => [j.id, j]));
    items.value = items.value.map((j) => byId.get(j.id) ?? j);
  }

  function findByCode(code: string): Job | undefined {
    const c = code.toUpperCase();
    return items.value.find((j) => j.code.toUpperCase() === c);
  }

  return { items, loading, fromCache, reasons, fetchMine, fetchOne, loadReasons, perform, reloadFromLocal, findByCode, upsert };
});
