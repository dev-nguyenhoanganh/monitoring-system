import type { AndonAlert } from '@factory-pulse/contracts';
import { createMockCore } from '@factory-pulse/mock-server/core';
import { RealtimeClient } from '@factory-pulse/realtime';
import { DemoSocket } from '@factory-pulse/realtime/demo';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { wsBaseUrl } from '@/realtime/ws-url';
import { AlertFeed, sortAlerts } from './alerts';

const alert = (id: string, over: Partial<AndonAlert> = {}): AndonAlert => ({
  id, factoryId: 'FAC-001', machineId: 'MCH-001', type: 'MACHINE_STOPPED', severity: 'WARNING', status: 'OPEN',
  message: 'Máy dừng', createdAt: '2026-12-05T01:00:00Z', acknowledgedAt: null, acknowledgedBy: null,
  resolvedAt: null, resolvedBy: null, resolutionNote: null, ...over,
});

describe('sortAlerts', () => {
  it('chưa xử lý trước, trong đó nghiêm trọng trước, rồi mới nhất', () => {
    const list = [
      alert('a', { status: 'ACKNOWLEDGED', severity: 'CRITICAL' }),
      alert('b', { severity: 'INFO', createdAt: '2026-12-05T03:00:00Z' }),
      alert('c', { severity: 'CRITICAL' }),
      alert('d', { severity: 'INFO', createdAt: '2026-12-05T04:00:00Z' }),
    ];
    expect(sortAlerts(list).map((a) => a.id)).toEqual(['c', 'd', 'b', 'a']);
  });
});

describe('AlertFeed', () => {
  it('chỉ cảnh báo MỚI của máy được giao mới báo và tính chưa xem; RESOLVED biến mất', () => {
    const onNew = vi.fn();
    const feed = new AlertFeed(() => ['MCH-001'], onNew);
    feed.load([alert('old')]);
    feed.markAllSeen();
    feed.apply('ANDON_ALERT_CREATED', alert('x', { machineId: 'MCH-040' }));
    feed.apply('ANDON_ALERT_CREATED', alert('n1'));
    feed.apply('ANDON_ALERT_CREATED', alert('n1')); // trùng (gửi lại sau reconnect)
    expect(onNew).toHaveBeenCalledTimes(1);
    expect(feed.snapshot().unseen).toEqual(['n1']);
    expect(feed.snapshot().alerts.map((a) => a.id).sort()).toEqual(['n1', 'old']);

    feed.apply('ANDON_ALERT_RESOLVED', alert('n1', { status: 'RESOLVED' }));
    expect(feed.snapshot()).toMatchObject({ unseen: [] });
    expect(feed.snapshot().alerts.map((a) => a.id)).toEqual(['old']);
  });

  it('markAllSeen xoá badge; load lại giữ unseen còn hiệu lực', () => {
    const feed = new AlertFeed(() => ['MCH-001']);
    feed.apply('ANDON_ALERT_CREATED', alert('n1'));
    feed.load([alert('n1')]);
    expect(feed.snapshot().unseen).toEqual(['n1']);
    feed.markAllSeen();
    expect(feed.snapshot().unseen).toEqual([]);
  });
});

describe('AlertFeed – review #44', () => {
  it('snapshot sau reconnect báo cảnh báo OPEN lỡ lúc mất kết nối; snapshot đầu chỉ bật badge', () => {
    const onNew = vi.fn();
    const feed = new AlertFeed(() => ['MCH-001'], onNew);
    feed.load([alert('a'), alert('ack', { status: 'ACKNOWLEDGED' })]);
    expect(onNew).not.toHaveBeenCalled();
    expect(feed.snapshot().unseen).toEqual(['a']);

    feed.markAllSeen();
    feed.load([alert('a'), alert('missed', { severity: 'CRITICAL' })], { notify: true });
    expect(onNew).toHaveBeenCalledTimes(1);
    expect(onNew.mock.calls[0]![0]).toMatchObject({ id: 'missed' });
    expect(feed.snapshot().unseen).toEqual(['missed']);
  });

  it('không có danh sách máy thì không nhận cảnh báo nào (fail-closed)', () => {
    const onNew = vi.fn();
    const feed = new AlertFeed(() => undefined, onNew);
    feed.load([alert('a')]);
    feed.apply('ANDON_ALERT_CREATED', alert('b'));
    expect(feed.snapshot()).toEqual({ alerts: [], unseen: [] });
    expect(onNew).not.toHaveBeenCalled();
  });

  it('sự kiện hoặc snapshot cũ đến muộn không kéo trạng thái lùi', () => {
    const onNew = vi.fn();
    const feed = new AlertFeed(() => ['MCH-001'], onNew);
    feed.apply('ANDON_ALERT_RESOLVED', alert('r', { status: 'RESOLVED' }));
    feed.apply('ANDON_ALERT_CREATED', alert('r'));
    expect(onNew).not.toHaveBeenCalled();
    expect(feed.snapshot().alerts).toEqual([]);

    feed.apply('ANDON_ALERT_CREATED', alert('k'));
    feed.apply('ANDON_ALERT_ACKNOWLEDGED', alert('k', { status: 'ACKNOWLEDGED' }));
    feed.load([alert('k')], { notify: true }); // snapshot REST cũ
    feed.apply('ANDON_ALERT_CREATED', alert('late', { status: 'ACKNOWLEDGED' }));
    expect(onNew).toHaveBeenCalledTimes(1); // chỉ 'k'; 'late' đã được tiếp nhận nên không rung
    expect(feed.snapshot().alerts[0]).toMatchObject({ id: 'k', status: 'ACKNOWLEDGED' });
  });
});

describe('wsBaseUrl', () => {
  it('App dùng VITE_API_ORIGIN, H5 dùng host hiện tại', () => {
    expect(wsBaseUrl('http://192.168.1.10:4000/')).toBe('ws://192.168.1.10:4000/ws');
    expect(wsBaseUrl('https://api.example.com')).toBe('wss://api.example.com/ws');
    expect(wsBaseUrl(undefined, { protocol: 'https:', host: 'demo.io' })).toBe('wss://demo.io/ws');
  });
});

describe('Realtime với mock-server (DemoSocket + Hub thật)', () => {
  const core = createMockCore({ simulate: false });
  afterAll(() => core.close());

  it('Operator nhận cảnh báo mới của máy được giao qua kênh factory, không nhận máy khác', async () => {
    const res = await core.api.dispatch({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'operator', password: 'password' }),
    });
    const { accessToken, user } = res.body as { accessToken: string; user: { assignedMachineIds: string[]; factoryIds: string[] } };

    const onNew = vi.fn();
    const feed = new AlertFeed(() => user.assignedMachineIds, onNew);
    const client = new RealtimeClient({
      buildUrl: (t) => `ws://demo/ws?token=${t}`,
      getToken: () => accessToken,
      refreshToken: async () => undefined,
      createSocket: (url) => new DemoSocket(url, core.hub),
      log: () => undefined,
    });
    client.on('ANDON_ALERT_CREATED', (m) => feed.apply('ANDON_ALERT_CREATED', m.payload));
    client.subscribe(`factory:${user.factoryIds[0]}`);
    client.start();
    await vi.waitFor(() => expect(client.getState().status).toBe('open'));
    await new Promise((r) => setTimeout(r, 20)); // chờ SUBSCRIBED

    const mine = alert('ALR-T1', { machineId: user.assignedMachineIds[0]!, factoryId: user.factoryIds[0]! });
    const other = alert('ALR-T2', { machineId: 'MCH-045', factoryId: user.factoryIds[0]! });
    core.bus.publish('ANDON_ALERT_CREATED', other, [`factory:${other.factoryId}`, `machine:${other.machineId}`]);
    core.bus.publish('ANDON_ALERT_CREATED', mine, [`factory:${mine.factoryId}`, `machine:${mine.machineId}`]);

    await vi.waitFor(() => expect(onNew).toHaveBeenCalledTimes(1));
    expect(onNew.mock.calls[0]![0]).toMatchObject({ id: 'ALR-T1' });
    client.stop();
  });
});
