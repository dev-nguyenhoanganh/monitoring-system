import type { AndonAlert } from '@factory-pulse/contracts';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';

// Store andon phụ thuộc uni + realtime + API: thay bằng bản giả để kiểm vòng đời và quy tắc báo.
const h = vi.hoisted(() => ({
  items: [] as unknown[],
  queries: [] as Array<{ status?: string }>,
  resync: [] as Array<() => void>,
  handlers: new Map<string, (msg: { payload: unknown }) => void>(),
  session: null as null | { isLoggedIn: boolean; user: unknown; tokens: unknown },
}));

vi.mock('@/services/client', () => ({
  api: {
    andon: {
      list: async (q: { status?: string }) => {
        h.queries.push(q);
        const items = (h.items as Array<{ status: string }>).filter((a) => !q.status || a.status === q.status);
        return { items, total: items.length };
      },
    },
  },
}));
vi.mock('@/realtime', () => ({
  realtime: {
    getState: () => ({ status: 'idle' }),
    on: (type: string, fn: (msg: { payload: unknown }) => void) => h.handlers.set(type, fn),
    onResync: (fn: () => void) => h.resync.push(fn),
    onState: () => undefined,
    subscribe: () => () => undefined,
  },
  startRealtime: async () => undefined,
  stopRealtime: () => undefined,
}));
vi.mock('./session', () => ({ useSessionStore: () => h.session }));

const { useAndonStore } = await import('./andon');

const alert = (id: string, over: Partial<AndonAlert> = {}): AndonAlert => ({
  id, factoryId: 'FAC-001', machineId: 'MCH-001', type: 'MACHINE_STOPPED', severity: 'WARNING', status: 'OPEN',
  message: 'Máy dừng', createdAt: '2026-12-05T01:00:00Z', acknowledgedAt: null, acknowledgedBy: null,
  resolvedAt: null, resolvedBy: null, resolutionNote: null, ...over,
});
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  // Ngoài build UniApp, khối #ifdef APP-PLUS (rung) không bị loại nên cần stub luôn.
  vi.stubGlobal('uni', { setTabBarBadge: vi.fn(), removeTabBarBadge: vi.fn(), vibrateShort: vi.fn(), vibrateLong: vi.fn() });
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  h.items = [];
  h.queries = [];
  h.resync = [];
  h.handlers.clear();
  h.session = reactive({ isLoggedIn: true, user: { factoryIds: ['FAC-001'], assignedMachineIds: ['MCH-001'] }, tokens: {} });
  setActivePinia(createPinia());
});
afterEach(() => vi.unstubAllGlobals());

describe('useAndonStore', () => {
  it('chỉ snapshot sau reconnect mới bật banner; mở tab / kéo tải lại thì không', async () => {
    const andon = useAndonStore();
    await andon.start();
    h.items = [alert('a')];
    await andon.refresh(); // mở tab Cảnh báo
    expect(andon.banner).toBeNull();
    expect(andon.unseen).toEqual(['a']);

    h.items = [alert('a'), alert('b')];
    h.resync.forEach((fn) => fn());
    await flush();
    expect(andon.banner?.id).toBe('b');
  });

  it('đang xem tab Cảnh báo thì cảnh báo mới không làm sáng badge', async () => {
    const andon = useAndonStore();
    await andon.start();
    andon.setViewing(true);
    h.handlers.get('ANDON_ALERT_CREATED')!({ payload: alert('n1') });
    expect(andon.unseen).toEqual([]);
    expect(andon.alerts.map((a) => a.id)).toEqual(['n1']);

    andon.setViewing(false);
    h.handlers.get('ANDON_ALERT_CREATED')!({ payload: alert('n2') });
    expect(andon.unseen).toEqual(['n2']);
  });

  it('đăng xuất xoá cảnh báo và banner của phiên cũ', async () => {
    const andon = useAndonStore();
    await andon.start();
    h.handlers.get('ANDON_ALERT_CREATED')!({ payload: alert('n1') });
    expect(andon.banner).not.toBeNull();
    h.session!.isLoggedIn = false;
    await flush();
    expect(andon.banner).toBeNull();
    expect(andon.alerts).toEqual([]);
    expect(andon.unseen).toEqual([]);
  });

  it('đang xem tab Cảnh báo thì không bật banner; mở tab thì banner đang hiện được đóng', async () => {
    const andon = useAndonStore();
    await andon.start();
    h.handlers.get('ANDON_ALERT_CREATED')!({ payload: alert('n1') });
    expect(andon.banner?.id).toBe('n1');
    andon.setViewing(true);
    expect(andon.banner).toBeNull();
    h.handlers.get('ANDON_ALERT_CREATED')!({ payload: alert('n2') });
    expect(andon.banner).toBeNull();
    expect(andon.alerts.map((a) => a.id)).toContain('n2');
  });

  it('snapshot chỉ lấy cảnh báo còn hiệu lực (OPEN, ACKNOWLEDGED)', async () => {
    const andon = useAndonStore();
    h.items = [alert('o'), alert('a', { status: 'ACKNOWLEDGED' }), alert('r', { status: 'RESOLVED' })];
    await andon.start();
    expect(h.queries.map((q) => q.status)).toEqual(['OPEN', 'ACKNOWLEDGED']); // tuần tự, OPEN trước
    expect(andon.alerts.map((a) => a.id).sort()).toEqual(['a', 'o']);
  });
});
