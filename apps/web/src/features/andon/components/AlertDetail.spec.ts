import type { AndonAlert, AndonAlertStatus } from '@factory-pulse/contracts';
import { mount, RouterLinkStub } from '@vue/test-utils';
import ElementPlus from 'element-plus';
import { describe, expect, it } from 'vitest';
import type { AndonActionKind } from '@/stores/andon';
import AlertDetail from './AlertDetail.vue';

const alert = (status: AndonAlertStatus, patch: Partial<AndonAlert> = {}): AndonAlert => ({
  id: 'ALR-0001',
  factoryId: 'FAC-001',
  machineId: 'MCH-001',
  type: 'MACHINE_STOPPED',
  severity: 'CRITICAL',
  status,
  message: 'MCH-001 đã dừng',
  createdAt: '2026-12-04T08:00:00Z',
  acknowledgedAt: status === 'OPEN' ? null : '2026-12-04T08:01:00Z',
  acknowledgedBy: status === 'OPEN' ? null : 'U-2',
  resolvedAt: status === 'RESOLVED' ? '2026-12-04T08:05:00Z' : null,
  resolvedBy: status === 'RESOLVED' ? 'U-1' : null,
  resolutionNote: status === 'RESOLVED' ? 'Đã thay dao cắt' : null,
  ...patch,
});

function render(a: AndonAlert, pending?: AndonActionKind) {
  return mount(AlertDetail, {
    props: { alert: a, pending, currentUserId: 'U-2', currentUserName: 'Trưởng ca' },
    global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } },
  });
}
const buttons = (w: ReturnType<typeof render>) => {
  const [ack, resolve] = w.findAll('.drawer-actions button');
  return { ack: ack!, resolve: resolve! };
};
const disabled = (b: { attributes: (k: string) => string | undefined }) => b.attributes('disabled') !== undefined;

describe('AlertDetail', () => {
  it.each<[AndonAlertStatus, boolean, boolean]>([
    ['OPEN', true, true],
    ['ACKNOWLEDGED', false, true],
    ['RESOLVED', false, false],
  ])('%s: Xác nhận bật=%s, Xử lý bật=%s', (status, ack, resolve) => {
    const b = buttons(render(alert(status)));
    expect(!disabled(b.ack)).toBe(ack);
    expect(!disabled(b.resolve)).toBe(resolve);
  });

  it('bấm nút phát acknowledge / resolve', async () => {
    const w = render(alert('OPEN'));
    await buttons(w).ack.trigger('click');
    await buttons(w).resolve.trigger('click');
    expect(w.emitted('acknowledge')).toHaveLength(1);
    expect(w.emitted('resolve')).toHaveLength(1);
  });

  it('đang gửi: khoá cả hai nút', () => {
    const b = buttons(render(alert('OPEN'), 'acknowledge'));
    expect(disabled(b.ack) && disabled(b.resolve)).toBe(true);
  });

  it('hiện người xác nhận (đánh dấu bạn), người xử lý và ghi chú', () => {
    const text = render(alert('RESOLVED')).text();
    expect(text).toContain('Trưởng ca (bạn)');
    expect(text).toContain('U-1');
    expect(text).toContain('Đã thay dao cắt');
  });

  it('link máy trỏ tới trang chi tiết máy', () => {
    const link = render(alert('OPEN')).getComponent(RouterLinkStub);
    expect(link.props('to')).toEqual({ name: 'machine-detail', params: { id: 'MCH-001' } });
  });
});
