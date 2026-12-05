import type { DowntimeReason, Job, JobAction, JobActionRequest } from '@factory-pulse/contracts';
import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api } from '@/services/client';
import { readJson, writeJson } from '@/utils/storage';
import { uuid } from '@/utils/id';

const SEQ_KEY = 'fp.jobSequence';

/**
 * Job của Operator đang đăng nhập (`mine=true`: Job được giao + Job chưa ai nhận trên máy được giao).
 * Thao tác ở issue này gọi thẳng REST; issue offline (#38) sẽ chuyển sang outbox + sync.
 */
export const useJobsStore = defineStore('jobs', () => {
  const items = ref<Job[]>([]);
  const loading = ref(false);
  const loadedAt = ref<number | null>(null);
  const reasons = ref<DowntimeReason[]>([]);

  async function fetchMine(): Promise<void> {
    loading.value = true;
    try {
      const page = await api.jobs.list({ mine: true, size: 100 });
      items.value = page.items;
      loadedAt.value = Date.now();
    } finally {
      loading.value = false;
    }
  }

  function upsert(job: Job): void {
    const i = items.value.findIndex((j) => j.id === job.id);
    if (i >= 0) items.value.splice(i, 1, job);
    else items.value.push(job);
  }

  async function fetchOne(id: string): Promise<Job> {
    const job = await api.jobs.get(id);
    upsert(job);
    return job;
  }

  async function loadReasons(): Promise<DowntimeReason[]> {
    if (reasons.value.length === 0) reasons.value = await api.jobs.downtimeReasons();
    return reasons.value;
  }

  /**
   * Gửi thao tác. Mỗi lần bấm có `eventId` mới (FR-06: mọi thao tác có event ID duy nhất).
   * `sequence` theo Job, dùng chung bộ đếm với sync offline (xem JobActionRequest) để sau này
   * event offline nối tiếp không bị server coi là thiếu sequence.
   */
  async function perform(job: Job, action: JobAction, extra: Pick<JobActionRequest, 'reasonCode' | 'actualQuantity'> = {}): Promise<Job> {
    const counters = readJson<Record<string, number>>(SEQ_KEY) ?? {};
    const sequence = (counters[job.id] ?? 0) + 1;
    const body: JobActionRequest = { eventId: uuid(), timestamp: new Date().toISOString(), sequence, ...extra };
    const updated = await api.jobs.action(job.id, action, body);
    writeJson(SEQ_KEY, { ...counters, [job.id]: sequence });
    upsert(updated);
    return updated;
  }

  function findByCode(code: string): Job | undefined {
    const c = code.toUpperCase();
    return items.value.find((j) => j.code.toUpperCase() === c);
  }

  return { items, loading, loadedAt, reasons, fetchMine, fetchOne, loadReasons, perform, findByCode, upsert };
});
