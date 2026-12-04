import type { AndonAlert, AndonAlertStatus } from '@factory-pulse/contracts';
import { defineStore } from 'pinia';
import { ref, shallowRef } from 'vue';
import { alertMatches, andonFiltersToApi, openCountDelta, parseAndonFilters, type AndonFilters } from '@/features/andon/andon';
import { andonApi } from '@/services/api/andon';
import { toAppError, type AppError } from '@/services/errors';
import { upsertIntoPage } from '@/utils/page-upsert';

export type AndonActionKind = 'acknowledge' | 'resolve';

/**
 * State trang Andon + số alert OPEN cho badge menu.
 * Realtime (useAndonBadge): WS `ANDON_ALERT_CREATED | ACKNOWLEDGED | RESOLVED` → `upsertAlert(payload)`;
 * reconnect WS → `reload({ silent: true })` + `refreshOpenCount()` để resync.
 */
export const useAndonStore = defineStore('andon', () => {
  const filters = ref<AndonFilters>(parseAndonFilters({}));
  const items = shallowRef<AndonAlert[]>([]);
  const total = ref(0);
  const loading = ref(false);
  const error = ref<AppError | null>(null);
  /** Alert đang mở ở drawer (giữ cả khi nó không còn trong trang hiện tại). */
  const current = shallowRef<AndonAlert | null>(null);
  const openCount = ref(0);
  /** id → thao tác đang gửi, để disable nút và chống double-submit. */
  const pending = ref<Record<string, AndonActionKind>>({});

  // Trạng thái cuối cùng client đã thấy của từng alert, để tính chênh lệch openCount khi upsert.
  const knownStatus = new Map<string, AndonAlertStatus>();
  let requestSeq = 0;
  /**
   * Alert đã upsert (từ action/WS) trong lúc một reload đang chạy. Response của reload đó có thể là
   * snapshot cũ hơn → áp lại các bản này lên kết quả để không ghi đè trạng thái mới bằng dữ liệu cũ.
   */
  const freshDuringReload = new Map<string, AndonAlert>();
  let reloading = false;

  /** Vòng đời alert chỉ đi một chiều OPEN → ACKNOWLEDGED → RESOLVED, nên hạng status đóng vai trò version. */
  const STATUS_RANK: Record<AndonAlertStatus, number> = { OPEN: 0, ACKNOWLEDGED: 1, RESOLVED: 2 };
  const isOlder = (a: AndonAlert, than: AndonAlert) => STATUS_RANK[a.status] < STATUS_RANK[than.status];

  function remember(list: readonly AndonAlert[]) {
    for (const a of list) knownStatus.set(a.id, a.status);
  }

  async function reload(opts: { silent?: boolean } = {}): Promise<void> {
    const seq = ++requestSeq;
    freshDuringReload.clear();
    reloading = true;
    if (!opts.silent) loading.value = true;
    try {
      const page = await andonApi.list(andonFiltersToApi(filters.value));
      if (seq !== requestSeq) return; // response cũ về muộn → bỏ
      remember(page.items);
      let merged: { items: AndonAlert[]; total: number } = { items: page.items, total: page.total };
      for (const alert of freshDuringReload.values()) {
        const snap = merged.items.find((a) => a.id === alert.id);
        if (snap && !isOlder(snap, alert)) continue; // server đã bằng hoặc mới hơn
        knownStatus.set(alert.id, alert.status);
        merged = upsertIntoPage(merged, alert, {
          matches: alertMatches(alert, filters.value),
          prependIfNew: false,
          size: filters.value.size,
        });
      }
      freshDuringReload.clear();
      items.value = merged.items;
      total.value = merged.total;
      error.value = null;
    } catch (err) {
      if (seq !== requestSeq) return;
      // Poll nền lỗi thì giữ dữ liệu cũ, chỉ báo lỗi khi người dùng chủ động tải.
      if (!opts.silent) {
        error.value = toAppError(err);
        items.value = [];
        total.value = 0;
      }
    } finally {
      if (seq === requestSeq) {
        loading.value = false;
        reloading = false;
      }
    }
  }

  function setFilters(next: AndonFilters): Promise<void> {
    filters.value = next;
    return reload();
  }

  async function refreshOpenCount(): Promise<void> {
    try {
      const page = await andonApi.list({ status: 'OPEN', page: 1, size: 1 });
      openCount.value = page.total;
    } catch {
      /* badge chỉ là tiện ích: lỗi thì giữ số cũ */
    }
  }

  function upsertAlert(alert: AndonAlert): void {
    const known = items.value.find((a) => a.id === alert.id) ?? (current.value?.id === alert.id ? current.value : null);
    if (known && isOlder(alert, known)) return; // bản về muộn (GET chậm, event lệch thứ tự)
    if (reloading) freshDuringReload.set(alert.id, alert);
    const delta = openCountDelta(knownStatus.get(alert.id), alert.status);
    knownStatus.set(alert.id, alert.status);
    if (delta === null) void refreshOpenCount();
    else openCount.value = Math.max(0, openCount.value + delta);

    const next = upsertIntoPage(
      { items: items.value, total: total.value },
      alert,
      { matches: alertMatches(alert, filters.value), prependIfNew: filters.value.page === 1, size: filters.value.size },
    );
    items.value = next.items;
    total.value = next.total;
    if (current.value?.id === alert.id) current.value = alert;
  }

  function open(alert: AndonAlert): void {
    current.value = alert;
  }
  function close(): void {
    current.value = null;
  }

  async function run(id: string, kind: AndonActionKind, call: () => Promise<AndonAlert>): Promise<AndonAlert | null> {
    if (pending.value[id]) return null;
    pending.value = { ...pending.value, [id]: kind };
    try {
      const updated = await call();
      upsertAlert(updated);
      return updated;
    } catch (err) {
      const appErr = toAppError(err);
      // 409: người khác đã xử lý trước → lấy bản mới nhất để UI khớp server.
      if (appErr.status === 409) await andonApi.get(id).then(upsertAlert, () => undefined);
      throw appErr;
    } finally {
      const rest = { ...pending.value };
      delete rest[id];
      pending.value = rest;
    }
  }

  const acknowledge = (id: string) => run(id, 'acknowledge', () => andonApi.acknowledge(id));
  const resolve = (id: string, note?: string) =>
    run(id, 'resolve', () => andonApi.resolve(id, note?.trim() ? { note: note.trim() } : {}));

  return {
    filters,
    items,
    total,
    loading,
    error,
    current,
    openCount,
    pending,
    reload,
    setFilters,
    refreshOpenCount,
    upsertAlert,
    open,
    close,
    acknowledge,
    resolve,
  };
});
