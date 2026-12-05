import type { Machine, MachineStatusChangedPayload, MachineTelemetry, WsChannel } from '@factory-pulse/contracts';
import { defineStore } from 'pinia';
import { computed, markRaw, onScopeDispose, ref, shallowReactive, shallowRef } from 'vue';
import { realtime, type ServerEventMessage } from '@/realtime';
import { isFreshSequence } from '@factory-pulse/realtime';
import { machinesApi } from '@/services/api/machines';
import { toAppError, type AppError } from '@/services/errors';
import { useAuthStore } from './auth';

/** State realtime của một máy. Mỗi máy là một object `shallowReactive` riêng → đổi 1 máy chỉ re-render card của máy đó. */
export type MachineState = Machine & {
  /** Sequence của bản tin đã áp dụng gần nhất (từ snapshot hoặc WS). */
  sequence: number;
};

/** Mock giới hạn size ≤ 200; đủ cho 50 máy của SRS. */
const SNAPSHOT_SIZE = 200;

type Delta = { kind: 'telemetry'; payload: MachineTelemetry } | { kind: 'status'; payload: MachineStatusChangedPayload };

/**
 * Store máy cho dashboard: `Map<machineId, MachineState>`.
 * - `loadSnapshot()` lấy toàn bộ máy qua REST.
 * - Delta WS (`MACHINE_TELEMETRY_UPDATED`, `MACHINE_STATUS_CHANGED`) áp dụng theo từng máy, bỏ bản tin có sequence cũ.
 * - Trong lúc snapshot đang tải, delta được giữ lại rồi phát lại sau snapshot (để snapshot cũ không đè lên delta mới).
 */
export const useMachineStore = defineStore('machines', () => {
  // Map thường (không reactive) + danh sách id reactive: thêm/bớt máy mới re-render danh sách,
  // còn cập nhật một máy chỉ chạm tới object của máy đó.
  const byId = markRaw(new Map<string, MachineState>());
  const ids = shallowRef<string[]>([]);
  const loaded = ref(false);
  const loading = ref(false);
  const error = ref<AppError | null>(null);
  const lastSnapshotAt = ref<number | null>(null);

  const list = computed(() => ids.value.map((id) => byId.get(id)!));

  function get(id: string): MachineState | undefined {
    return byId.get(id);
  }

  // ---------- áp dụng delta ----------
  let buffer: Delta[] | null = null;

  function applyTelemetry(t: MachineTelemetry): boolean {
    if (buffer) {
      buffer.push({ kind: 'telemetry', payload: t });
      return false;
    }
    const entry = byId.get(t.machineId);
    if (!entry || !isFreshSequence('telemetry', t.sequence, entry.sequence)) return false;
    entry.latestTelemetry = t;
    entry.sequence = t.sequence;
    entry.updatedAt = t.timestamp;
    if (entry.status !== t.status) entry.status = t.status;
    return true;
  }

  function applyStatusChange(p: MachineStatusChangedPayload): boolean {
    if (buffer) {
      buffer.push({ kind: 'status', payload: p });
      return false;
    }
    const entry = byId.get(p.machineId);
    if (!entry || !isFreshSequence('status', p.sequence, entry.sequence)) return false;
    entry.status = p.status;
    entry.sequence = p.sequence;
    entry.updatedAt = p.changedAt;
    return true;
  }

  function applyMessage(msg: ServerEventMessage): void {
    if (msg.type === 'MACHINE_TELEMETRY_UPDATED') applyTelemetry(msg.payload);
    else if (msg.type === 'MACHINE_STATUS_CHANGED') applyStatusChange(msg.payload);
  }

  // ---------- snapshot ----------
  /** Thay toàn bộ state bằng snapshot (giữ nguyên object của máy đã có để component đang bind không mất tham chiếu). */
  function replaceAll(machines: readonly Machine[]): void {
    const nextIds: string[] = [];
    const seen = new Set<string>();
    for (const m of machines) {
      const sequence = m.latestTelemetry?.sequence ?? 0;
      const existing = byId.get(m.id);
      if (existing) Object.assign(existing, m, { sequence });
      else byId.set(m.id, shallowReactive({ ...m, sequence }));
      nextIds.push(m.id);
      seen.add(m.id);
    }
    for (const id of [...byId.keys()]) if (!seen.has(id)) byId.delete(id);
    const same = nextIds.length === ids.value.length && nextIds.every((id, i) => id === ids.value[i]);
    if (!same) ids.value = nextIds;
  }

  let inflight: Promise<void> | null = null;

  /** Single-flight: nhiều nơi gọi cùng lúc (mount + resync) chỉ tạo một request. */
  function loadSnapshot(): Promise<void> {
    inflight ??= (async () => {
      loading.value = true;
      buffer = [];
      try {
        const page = await machinesApi.list({ size: SNAPSHOT_SIZE });
        const pending = buffer;
        buffer = null;
        replaceAll(page.items);
        // Delta đến trong lúc chờ snapshot: phát lại, delta cũ hơn snapshot bị sequence guard loại.
        for (const d of pending) {
          if (d.kind === 'telemetry') applyTelemetry(d.payload);
          else applyStatusChange(d.payload);
        }
        loaded.value = true;
        error.value = null;
        lastSnapshotAt.value = Date.now();
      } catch (err) {
        // Không có snapshot mới: vẫn áp dụng delta đã giữ để không mất cập nhật.
        const pending = buffer ?? [];
        buffer = null;
        for (const d of pending) {
          if (d.kind === 'telemetry') applyTelemetry(d.payload);
          else applyStatusChange(d.payload);
        }
        error.value = toAppError(err);
      } finally {
        loading.value = false;
        inflight = null;
      }
    })();
    return inflight;
  }

  // ---------- realtime ----------
  let trackers = 0;
  let owner: string | null = null;
  let release: (() => void) | null = null;

  /**
   * Bắt đầu nhận realtime cho các factory của user (đếm tham chiếu: nhiều view dùng chung).
   * Lấy snapshot mỗi lần bắt đầu và sau mỗi lần reconnect (resync).
   */
  function track(): () => void {
    trackers++;
    if (trackers === 1) {
      const user = useAuthStore().user;
      // Đăng nhập user khác (cùng tab): không hiển thị dữ liệu của phiên trước dù chỉ trong chốc lát.
      if (owner !== user?.id) reset();
      owner = user?.id ?? null;
      const factoryIds = user?.factoryIds ?? [];
      const offs = factoryIds.map((f) => realtime.subscribe(`factory:${f}` as WsChannel, applyMessage));
      offs.push(realtime.onResync(() => void loadSnapshot()));
      release = () => offs.forEach((off) => off());
      void loadSnapshot();
    }
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      trackers--;
      if (trackers === 0) {
        release?.();
        release = null;
      }
    };
  }

  /** Xoá state (logout). */
  function reset(): void {
    byId.clear();
    ids.value = [];
    loaded.value = false;
    lastSnapshotAt.value = null;
  }

  return { ids, list, loaded, loading, error, lastSnapshotAt, get, applyTelemetry, applyStatusChange, applyMessage, loadSnapshot, track, reset };
});

/** Dùng trong `setup()`: nhận realtime khi component sống, tự huỷ khi unmount. */
export function useMachineFeed() {
  const store = useMachineStore();
  onScopeDispose(store.track());
  return store;
}
