import type { DowntimeReason, Job, JobAction } from '@factory-pulse/contracts';
import { defineStore } from 'pinia';
import { computed, ref, shallowRef } from 'vue';
import { buildJobActionRequest, jobFiltersToApi, jobMatches, parseJobFilters, type JobFilters } from '@/features/jobs/job-actions';
import { jobsApi } from '@/services/api/jobs';
import { toAppError, type AppError } from '@/services/errors';
import { upsertIntoPage } from '@/utils/page-upsert';

/**
 * State trang Jobs.
 * Điểm nối realtime: WS `JOB_STATUS_CHANGED` → `upsertJob(payload)` (payload là Job đầy đủ);
 * reconnect WS → `reload({ silent: true })` + `refreshCurrent()`.
 */
export const useJobsStore = defineStore('jobs', () => {
  const filters = ref<JobFilters>(parseJobFilters({}));
  const items = shallowRef<Job[]>([]);
  const total = ref(0);
  const loading = ref(false);
  const error = ref<AppError | null>(null);

  /** Job đang mở ở drawer. */
  const current = shallowRef<Job | null>(null);
  const currentLoading = ref(false);
  const currentError = ref<AppError | null>(null);

  /** jobId → thao tác đang gửi. Có giá trị = mọi nút của Job đó bị khoá (chống double-submit). */
  const pending = ref<Record<string, JobAction>>({});

  const reasons = shallowRef<DowntimeReason[]>([]);
  const reasonLabels = computed(() => new Map(reasons.value.map((r) => [r.code, r.label])));

  let requestSeq = 0;
  let currentSeq = 0;
  /**
   * Job đã upsert (từ action/WS) trong lúc một reload đang chạy. Response của reload đó có thể là
   * snapshot cũ hơn → áp lại các bản này lên kết quả để không ghi đè trạng thái mới bằng dữ liệu cũ.
   */
  const freshDuringReload = new Map<string, Job>();

  async function reload(opts: { silent?: boolean } = {}): Promise<void> {
    const seq = ++requestSeq;
    freshDuringReload.clear();
    if (!opts.silent) loading.value = true;
    try {
      const page = await jobsApi.list(jobFiltersToApi(filters.value));
      if (seq !== requestSeq) return;
      let merged: { items: Job[]; total: number } = { items: page.items, total: page.total };
      for (const job of freshDuringReload.values()) {
        const snap = merged.items.find((j) => j.id === job.id);
        if (snap && Date.parse(snap.updatedAt) >= Date.parse(job.updatedAt)) continue; // server đã mới hơn
        merged = upsertIntoPage(merged, job, { matches: jobMatches(job, filters.value), prependIfNew: false, size: filters.value.size });
      }
      freshDuringReload.clear();
      items.value = merged.items;
      total.value = merged.total;
      error.value = null;
    } catch (err) {
      if (seq !== requestSeq) return;
      if (!opts.silent) {
        error.value = toAppError(err);
        items.value = [];
        total.value = 0;
      }
    } finally {
      if (seq === requestSeq) loading.value = false;
    }
  }

  function setFilters(next: JobFilters): Promise<void> {
    filters.value = next;
    return reload();
  }

  /** Bản đang giữ mới hơn bản vừa nhận (ví dụ GET chậm về sau response của action) → bỏ qua. */
  function isStale(job: Job): boolean {
    const known = items.value.find((j) => j.id === job.id) ?? (current.value?.id === job.id ? current.value : null);
    return !!known && Date.parse(known.updatedAt) > Date.parse(job.updatedAt);
  }

  function upsertJob(job: Job): void {
    if (isStale(job)) return;
    // Map được xoá khi reload bắt đầu và khi nó xong, nên chỉ giữ các bản upsert trong lúc reload đang chạy.
    freshDuringReload.set(job.id, job);
    // `mine` không kiểm được ở client → Job đã có trong trang thì giữ nếu khớp status/machine.
    const next = upsertIntoPage(
      { items: items.value, total: total.value },
      job,
      { matches: jobMatches(job, filters.value), prependIfNew: false, size: filters.value.size },
    );
    items.value = next.items;
    total.value = next.total;
    if (current.value?.id === job.id) current.value = job;
  }

  /** Mở drawer theo id (dùng cho `/jobs?id=`). Có sẵn trong list thì hiển thị ngay rồi làm mới. */
  async function openById(id: string): Promise<void> {
    const seq = ++currentSeq;
    const cached = items.value.find((j) => j.id === id) ?? (current.value?.id === id ? current.value : null);
    current.value = cached;
    currentError.value = null;
    currentLoading.value = !cached;
    try {
      const job = await jobsApi.get(id);
      if (seq !== currentSeq) return;
      current.value = job;
      upsertJob(job);
    } catch (err) {
      if (seq !== currentSeq) return;
      currentError.value = toAppError(err);
    } finally {
      if (seq === currentSeq) currentLoading.value = false;
    }
  }

  async function refreshCurrent(): Promise<void> {
    const id = current.value?.id;
    if (!id || pending.value[id]) return;
    try {
      upsertJob(await jobsApi.get(id));
    } catch {
      /* poll nền */
    }
  }

  function close(): void {
    currentSeq++;
    current.value = null;
    currentError.value = null;
    currentLoading.value = false;
  }

  async function loadReasons(): Promise<void> {
    if (reasons.value.length) return;
    reasons.value = await jobsApi.downtimeReasons();
  }

  /**
   * Gửi thao tác Operator. Trả về Job mới, hoặc null nếu Job đó đang có thao tác khác chưa xong.
   * Lỗi 409/400 → tải lại Job để UI hiện đúng trạng thái server, rồi ném lỗi cho view hiển thị.
   */
  async function runAction(jobId: string, action: JobAction, reasonCode?: string): Promise<Job | null> {
    if (pending.value[jobId]) return null;
    const body = buildJobActionRequest(action, reasonCode ? { reasonCode } : {});
    pending.value = { ...pending.value, [jobId]: action };
    try {
      const job = await jobsApi.action(jobId, action, body);
      upsertJob(job);
      return job;
    } catch (err) {
      const appErr = toAppError(err);
      if (appErr.status === 409 || appErr.status === 400) {
        await jobsApi.get(jobId).then(upsertJob, () => undefined);
      }
      throw appErr;
    } finally {
      const rest = { ...pending.value };
      delete rest[jobId];
      pending.value = rest;
    }
  }

  return {
    filters,
    items,
    total,
    loading,
    error,
    current,
    currentLoading,
    currentError,
    pending,
    reasons,
    reasonLabels,
    reload,
    setFilters,
    upsertJob,
    openById,
    refreshCurrent,
    close,
    loadReasons,
    runAction,
  };
});
