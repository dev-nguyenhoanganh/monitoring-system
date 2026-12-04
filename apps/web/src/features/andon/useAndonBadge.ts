import { computed } from 'vue';
import { usePolling } from '@/composables/usePolling';
import { hasAnyRole } from '@/router/access';
import { useAndonStore } from '@/stores/andon';
import { useAuthStore } from '@/stores/auth';

const POLL_MS = 10_000;

/** Badge số alert OPEN trên menu Andon. Gọi trong AppLayout; chỉ poll khi user được xem Andon. */
export function useAndonBadge() {
  const auth = useAuthStore();
  const andon = useAndonStore();
  const enabled = computed(() => hasAnyRole(auth.roles, ['ADMIN', 'SUPERVISOR']));
  usePolling(() => (enabled.value ? andon.refreshOpenCount() : undefined), POLL_MS, { immediate: true });
  /** path menu → số hiển thị (0 = ẩn). */
  return computed<Record<string, number>>(() => {
    const out: Record<string, number> = {};
    if (enabled.value) out['/andon'] = andon.openCount;
    return out;
  });
}
