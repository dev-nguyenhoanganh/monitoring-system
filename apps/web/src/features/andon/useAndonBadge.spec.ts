import type { AndonAlert, UserProfile } from '@factory-pulse/contracts';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick } from 'vue';
import { useAndonStore } from '@/stores/andon';
import { useAuthStore } from '@/stores/auth';
import type { ServerEventMessage } from '@/realtime';
import { useAndonBadge } from './useAndonBadge';

type Handler = (msg: ServerEventMessage) => void;
const rt = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  resync: [] as Array<() => void>,
}));
vi.mock('@/realtime', () => ({
  realtime: {
    subscribe: (channel: string, h: Handler) => {
      rt.handlers.set(channel, h);
      return () => rt.handlers.delete(channel);
    },
    onResync: (fn: () => void) => {
      rt.resync.push(fn);
      return () => undefined;
    },
  },
}));
const notes = vi.hoisted(() => ({ list: [] as Array<{ opts: { onClick?: () => void; onClose?: () => void }; close: ReturnType<typeof vi.fn> }> }));
vi.mock('element-plus', () => ({
  ElNotification: (opts: { onClick?: () => void; onClose?: () => void }) => {
    const h = { opts, close: vi.fn(() => opts.onClose?.()) };
    notes.list.push(h);
    return h;
  },
}));
const push = vi.fn();
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }));
const andonApi = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), acknowledge: vi.fn(), resolve: vi.fn() }));
vi.mock('@/services/api/andon', () => ({ andonApi }));

const alert = (id: string, patch: Partial<AndonAlert> = {}): AndonAlert => ({
  id,
  factoryId: 'FAC-001',
  machineId: 'MCH-001',
  type: 'MACHINE_STOPPED',
  severity: 'WARNING',
  status: 'OPEN',
  message: 'm',
  createdAt: '2026-12-04T08:00:00Z',
  acknowledgedAt: null,
  acknowledgedBy: null,
  resolvedAt: null,
  resolvedBy: null,
  resolutionNote: null,
  ...patch,
});
const created = (a: AndonAlert) => ({ type: 'ANDON_ALERT_CREATED', id: `e-${Math.random()}`, ts: '', payload: a }) as ServerEventMessage;

function login(roles: UserProfile['roles']) {
  useAuthStore().user = { id: 'U-1', username: 'u', displayName: 'U', roles, factoryIds: ['FAC-001'] } as UserProfile;
}

beforeEach(() => {
  setActivePinia(createPinia());
  rt.handlers.clear();
  rt.resync.length = 0;
  notes.list.length = 0;
  push.mockReset();
  andonApi.list.mockResolvedValue({ items: [], page: 1, size: 1, total: 0 });
});

describe('useAndonBadge', () => {
  it('chỉ subscribe khi role được xem Andon', async () => {
    login(['OPERATOR']);
    const scope = effectScope();
    scope.run(() => useAndonBadge());
    expect(rt.handlers.size).toBe(0);
    login(['SUPERVISOR']);
    await nextTick();
    expect([...rt.handlers.keys()]).toEqual(['factory:FAC-001']);
    scope.stop();
  });

  it('alert mới: upsert + notification; event trùng hoặc alert đã có thì không báo lại', async () => {
    login(['SUPERVISOR']);
    const scope = effectScope();
    scope.run(() => useAndonBadge());
    const andon = useAndonStore();
    const h = rt.handlers.get('factory:FAC-001')!;

    h(created(alert('A1')));
    expect(andon.items.map((a) => a.id)).toEqual(['A1']);
    expect(notes.list).toHaveLength(1);

    h(created(alert('A1'))); // gửi lại sau reconnect
    andon.upsertAlert(alert('A2')); // đã vào store qua REST
    h(created(alert('A2')));
    expect(notes.list).toHaveLength(1);
    scope.stop();
  });

  it('giữ tối đa 3 notification; bấm thì đóng và mở /andon; logout đóng hết', async () => {
    login(['SUPERVISOR']);
    const scope = effectScope();
    scope.run(() => useAndonBadge());
    const h = rt.handlers.get('factory:FAC-001')!;
    for (const id of ['A1', 'A2', 'A3', 'A4']) h(created(alert(id, { severity: 'CRITICAL' })));
    expect(notes.list).toHaveLength(4);
    expect(notes.list[0]!.close).toHaveBeenCalledTimes(1);

    notes.list[3]!.opts.onClick?.();
    expect(notes.list[3]!.close).toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith('/andon');

    useAuthStore().user = null;
    await nextTick();
    expect(notes.list[1]!.close).toHaveBeenCalled();
    expect(notes.list[2]!.close).toHaveBeenCalled();
    expect(rt.handlers.size).toBe(0);
    scope.stop();
  });

  it('điện thoại (≤ 640px): chỉ giữ 1 notification mới nhất', () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    login(['SUPERVISOR']);
    const scope = effectScope();
    scope.run(() => useAndonBadge());
    const h = rt.handlers.get('factory:FAC-001')!;
    h(created(alert('P1', { severity: 'CRITICAL' })));
    h(created(alert('P2', { severity: 'CRITICAL' })));
    expect(notes.list).toHaveLength(2);
    expect(notes.list[0]!.close).toHaveBeenCalledTimes(1);
    expect(notes.list[1]!.close).not.toHaveBeenCalled();
    scope.stop();
    vi.unstubAllGlobals();
  });
});
