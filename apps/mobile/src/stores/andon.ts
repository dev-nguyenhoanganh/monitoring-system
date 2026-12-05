import type { AndonAlert } from '@factory-pulse/contracts';
import type { RealtimeState } from '@factory-pulse/realtime';
import { defineStore } from 'pinia';
import { ref } from 'vue';
import { AlertFeed, SEVERITY_META } from '@/features/andon/alerts';
import { realtime, startRealtime, stopRealtime } from '@/realtime';
import { api } from '@/services/client';
import { useSessionStore } from './session';

/** Vị trí tab "Cảnh báo" trong pages.json (badge số cảnh báo chưa xem). */
export const ALERTS_TAB_INDEX = 1;

/**
 * Cảnh báo Andon cho Operator (SRS 3.2 "Nhận cảnh báo", ROADMAP Phase 4 "notification trên mobile").
 * REST lấy snapshot, WebSocket đẩy cảnh báo mới; mất kết nối thì RealtimeClient tự kết nối lại và phát resync.
 */
export const useAndonStore = defineStore('andon', () => {
  const session = useSessionStore();
  const alerts = ref<AndonAlert[]>([]);
  const unseen = ref<string[]>([]);
  /** Cảnh báo mới nhất để hiện banner trong app (tự ẩn). */
  const banner = ref<AndonAlert | null>(null);
  const connection = ref<RealtimeState>(realtime.getState());
  const error = ref('');

  let bannerTimer: ReturnType<typeof setTimeout> | null = null;

  const feed = new AlertFeed(
    () => session.user?.assignedMachineIds,
    (alert) => notify(alert),
  );

  function sync(): void {
    const snap = feed.snapshot();
    alerts.value = snap.alerts;
    unseen.value = snap.unseen;
    updateBadge();
  }

  function updateBadge(): void {
    // setTabBarBadge lỗi nếu trang hiện tại không có tabBar (ví dụ Login) → bỏ qua.
    const n = unseen.value.length;
    if (n > 0) uni.setTabBarBadge({ index: ALERTS_TAB_INDEX, text: n > 99 ? '99+' : String(n), fail: () => undefined });
    else uni.removeTabBarBadge({ index: ALERTS_TAB_INDEX, fail: () => undefined });
  }

  function notify(alert: AndonAlert): void {
    banner.value = alert;
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => (banner.value = null), 8000);
    // #ifdef APP-PLUS
    // Rung để Operator đang đeo găng / không nhìn màn hình vẫn biết. CRITICAL rung dài.
    if (alert.severity === 'CRITICAL') uni.vibrateLong({});
    else uni.vibrateShort({});
    // #endif
    console.info(`[andon] ${SEVERITY_META[alert.severity].label}: ${alert.machineId} – ${alert.message}`);
  }

  async function refresh(): Promise<void> {
    error.value = '';
    try {
      const page = await api.andon.list({ size: 100 });
      feed.load(page.items);
      sync();
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
    }
  }

  let started = false;
  let wired = false;
  let unsubscribe: Array<() => void> = [];

  async function start(): Promise<void> {
    if (started || !session.isLoggedIn) return;
    started = true;
    if (!wired) {
      // Handler gắn một lần cho cả vòng đời app; client là singleton.
      wired = true;
      for (const type of ['ANDON_ALERT_CREATED', 'ANDON_ALERT_ACKNOWLEDGED', 'ANDON_ALERT_RESOLVED'] as const) {
        realtime.on(type, (msg) => {
          feed.apply(type, msg.payload);
          sync();
        });
      }
      // Sau mỗi lần (re)connect: lấy lại snapshot, bù những gì lỡ trong lúc mất kết nối.
      realtime.onResync(() => void refresh());
      realtime.onState((s) => (connection.value = { ...s }));
    }
    // Kênh factory: server đã lọc theo máy Operator được giao.
    unsubscribe = (session.user?.factoryIds ?? []).map((id) => realtime.subscribe(`factory:${id}`));
    await startRealtime(() => session.tokens?.accessToken ?? null);
    await refresh();
  }

  function stop(): void {
    started = false;
    unsubscribe.forEach((fn) => fn());
    unsubscribe = [];
    stopRealtime();
    feed.load([]);
    feed.markAllSeen();
    sync();
  }

  function markAllSeen(): void {
    feed.markAllSeen();
    sync();
  }

  function dismissBanner(): void {
    banner.value = null;
  }

  return { alerts, unseen, banner, connection, error, start, stop, refresh, markAllSeen, dismissBanner, updateBadge };
});
