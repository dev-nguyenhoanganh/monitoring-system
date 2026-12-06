import type { AndonAlert, WsChannel } from '@factory-pulse/contracts';
import { ElNotification } from 'element-plus';
import { computed, onScopeDispose, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useIsPhone } from '@/composables/useMediaQuery';
import { usePolling } from '@/composables/usePolling';
import { realtime } from '@/realtime';
import { hasAnyRole } from '@/router/access';
import { useAndonStore } from '@/stores/andon';
import { useAuthStore } from '@/stores/auth';
import { SEVERITY_META } from './andon';

/** Lưới an toàn: WS là nguồn chính, poll thưa để tự sửa nếu lỡ event. */
const SAFETY_POLL_MS = 60_000;
/** Simulator có thể sinh nhiều alert liên tiếp: chỉ giữ tối đa chừng này notification trên màn hình. */
const MAX_NOTIFICATIONS = 3;
/** Điện thoại: một notification (~330×90px) đã chiếm phần lớn chiều ngang; badge menu vẫn báo tổng số. */
const MAX_NOTIFICATIONS_PHONE = 1;

/**
 * Badge số alert OPEN trên menu Andon + nhận realtime Andon cho cả app. Gọi một lần trong AppLayout.
 * Chỉ chạy khi user được xem Andon (ADMIN, SUPERVISOR).
 * WS `ANDON_ALERT_*` → `upsertAlert` (list, drawer, badge); alert mới → notification.
 * Reconnect → `refreshOpenCount()`; trang Andon tự reload list qua `useResync`.
 */
export function useAndonBadge() {
  const auth = useAuthStore();
  const andon = useAndonStore();
  const router = useRouter();
  const enabled = computed(() => hasAnyRole(auth.roles, ['ADMIN', 'SUPERVISOR']));
  const isPhone = useIsPhone();

  const shown: Array<{ close: () => void }> = [];
  const notified = new Set<string>();
  function closeAll() {
    for (const h of shown.splice(0)) h.close();
  }

  let release: (() => void) | null = null;
  watch(
    () => (enabled.value ? (auth.user?.factoryIds ?? []).join(',') : ''),
    (key) => {
      release?.();
      release = null;
      if (!key) return;
      const offs = key.split(',').map((f) =>
        realtime.subscribe(`factory:${f}` as WsChannel, (msg) => {
          switch (msg.type) {
            case 'ANDON_ALERT_CREATED': {
              // Event gửi lại sau reconnect, hoặc alert đã vào store qua REST trước event: không báo lần nữa.
              const isNew = !notified.has(msg.payload.id) && !andon.items.some((a) => a.id === msg.payload.id);
              andon.upsertAlert(msg.payload);
              if (isNew && msg.payload.status === 'OPEN') notifyNew(msg.payload);
              break;
            }
            case 'ANDON_ALERT_ACKNOWLEDGED':
            case 'ANDON_ALERT_RESOLVED':
              andon.upsertAlert(msg.payload);
              break;
          }
        }),
      );
      offs.push(realtime.onResync(() => void andon.refreshOpenCount()));
      release = () => {
        offs.forEach((off) => off());
        closeAll(); // logout/mất quyền: không để notification của phiên cũ treo lại
        notified.clear();
      };
    },
    { immediate: true },
  );
  onScopeDispose(() => {
    release?.();
    closeAll();
  });

  usePolling(() => (enabled.value ? andon.refreshOpenCount() : undefined), SAFETY_POLL_MS, { immediate: true });

  function notifyNew(alert: AndonAlert) {
    notified.add(alert.id);
    const meta = SEVERITY_META[alert.severity];
    const max = isPhone.value ? MAX_NOTIFICATIONS_PHONE : MAX_NOTIFICATIONS;
    while (shown.length >= max) shown.shift()?.close();
    const handle = ElNotification({
      title: `Andon ${meta.label.toLowerCase()} · ${alert.machineId}`,
      message: alert.message,
      type: alert.severity === 'CRITICAL' ? 'error' : alert.severity === 'WARNING' ? 'warning' : 'info',
      duration: alert.severity === 'CRITICAL' ? 0 : 6000,
      position: 'bottom-right',
      onClick: () => {
        handle.close();
        void router.push('/andon');
      },
      onClose: () => {
        const i = shown.indexOf(handle);
        if (i >= 0) shown.splice(i, 1);
      },
    });
    shown.push(handle);
  }

  /** path menu → số hiển thị (0 = ẩn). */
  return computed<Record<string, number>>(() => {
    const out: Record<string, number> = {};
    if (enabled.value) out['/andon'] = andon.openCount;
    return out;
  });
}
