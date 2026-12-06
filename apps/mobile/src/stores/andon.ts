import type { AndonAlert } from '@factory-pulse/contracts';
import type { RealtimeState } from '@factory-pulse/realtime';
import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import { AlertFeed, SEVERITY_META } from '@/features/andon/alerts';
import { realtime, startRealtime, stopRealtime } from '@/realtime';
import { api } from '@/services/client';
import { useSessionStore } from './session';

/** Vị trí tab "Cảnh báo" trong pages.json (badge số cảnh báo chưa xem). */
export const ALERTS_TAB_INDEX = 1;

/** Trạng thái còn hiệu lực mà Operator cần thấy (xem `isActive`). */
const ACTIVE_STATUSES = ['OPEN', 'ACKNOWLEDGED'] as const satisfies readonly AndonAlert['status'][];
/** Mỗi trạng thái một trang; 10 máy của một Operator hiếm khi có hơn chừng này cảnh báo cùng mở. */
const SNAPSHOT_SIZE = 100;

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

  /** Đang mở tab Cảnh báo: cảnh báo mới đã nằm trước mắt người dùng nên không tính là chưa xem. */
  let viewing = false;

  function sync(): void {
    if (viewing) feed.markAllSeen();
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
    // Đang xem tab Cảnh báo: cảnh báo mới đã nằm đầu danh sách, banner chỉ che nó. Vẫn rung.
    if (!viewing) {
      banner.value = alert;
      if (bannerTimer) clearTimeout(bannerTimer);
      bannerTimer = setTimeout(() => (banner.value = null), 8000);
    }
    // #ifdef APP-PLUS
    // Rung để Operator đang đeo găng / không nhìn màn hình vẫn biết. CRITICAL rung dài.
    if (alert.severity === 'CRITICAL') uni.vibrateLong({});
    else uni.vibrateShort({});
    // #endif
    console.info(`[andon] ${SEVERITY_META[alert.severity].label}: ${alert.machineId} – ${alert.message}`);
  }

  /**
   * Đã có snapshot đầu tiên của phiên chưa. Snapshot sau reconnect (resync, trừ lần đầu) có cảnh báo OPEN mới
   * là cảnh báo lỡ lúc mất kết nối → báo như sự kiện realtime. Snapshot đầu, mở tab hay kéo để tải lại
   * chỉ bật badge, không rung / banner.
   */
  let loadedOnce = false;

  async function refresh(options: { fromResync?: boolean } = {}): Promise<void> {
    error.value = '';
    const gen = generation;
    try {
      // Chỉ lấy cảnh báo còn hiệu lực: RESOLVED (ngày càng nhiều) không chiếm chỗ trong trang đầu.
      // Tuần tự OPEN rồi ACKNOWLEDGED: cảnh báo đổi OPEN → ACKNOWLEDGED giữa hai request vẫn nằm trong
      // request sau (chạy song song thì có thể lọt cả hai).
      const items: AndonAlert[] = [];
      for (const status of ACTIVE_STATUSES) {
        const page = await api.andon.list({ status, size: SNAPSHOT_SIZE });
        if (page.items.length < page.total) console.warn(`[andon] snapshot ${status}: ${page.items.length}/${page.total}`);
        items.push(...page.items);
      }
      // Đã đăng xuất (hoặc đăng nhập lại) trong lúc chờ → bỏ kết quả của phiên cũ.
      if (!started || gen !== generation) return;
      feed.load(items, { notify: Boolean(options.fromResync) && loadedOnce });
      loadedOnce = true;
      sync();
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
    }
  }

  let started = false;
  /** Tăng mỗi lần start/stop: một start() cũ đang await biết mình đã bị thay thế (đăng xuất rồi đăng nhập lại). */
  let generation = 0;
  let wired = false;
  let unsubscribe: Array<() => void> = [];

  async function start(): Promise<void> {
    if (started || !session.isLoggedIn) return;
    started = true;
    const gen = ++generation;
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
      realtime.onResync(() => void refresh({ fromResync: true }));
      realtime.onState((s) => (connection.value = { ...s }));
    }
    // Kênh factory: server đã lọc theo máy Operator được giao.
    unsubscribe = (session.user?.factoryIds ?? []).map((id) => realtime.subscribe(`factory:${id}`));
    try {
      await startRealtime(() => session.tokens?.accessToken ?? null);
    } catch (e) {
      // Ví dụ import bản demo lỗi: cho phép start() lần sau thử lại.
      if (gen === generation) stop();
      error.value = e instanceof Error ? e.message : String(e);
      return;
    }
    // stop() (đăng xuất) có thể chạy trong lúc chờ: lần start này đã bị thay thế, start mới tự lo phần còn lại.
    if (gen !== generation) return;
    await refresh();
  }

  function stop(): void {
    started = false;
    viewing = false;
    generation++;
    banner.value = null;
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = null;
    unsubscribe.forEach((fn) => fn());
    unsubscribe = [];
    stopRealtime();
    feed.reset();
    loadedOnce = false;
    sync();
  }

  function markAllSeen(): void {
    feed.markAllSeen();
    sync();
  }

  function dismissBanner(): void {
    banner.value = null;
  }

  // Đăng xuất (hoặc phiên hết hạn) → huỷ subscribe, xoá cảnh báo. Theo dõi session thay vì để session
  // import store này, tránh import vòng session ↔ andon.
  watch(
    () => session.isLoggedIn,
    (loggedIn) => {
      if (!loggedIn) stop();
    },
  );

  function setViewing(value: boolean): void {
    viewing = value;
    if (value) {
      markAllSeen();
      dismissBanner();
    }
  }

  return { alerts, unseen, banner, connection, error, start, stop, refresh, markAllSeen, setViewing, dismissBanner, updateBadge };
});
