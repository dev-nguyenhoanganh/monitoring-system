import { JOB_ACTIONS, type Job, type JobStatus } from '@factory-pulse/contracts';
import { mount, RouterLinkStub } from '@vue/test-utils';
import ElementPlus from 'element-plus';
import { describe, expect, it } from 'vitest';
import JobDetail from './JobDetail.vue';

const job = (status: JobStatus, patch: Partial<Job> = {}): Job => ({
  id: 'J1',
  code: 'JOB-001',
  machineId: 'MCH-001',
  operatorId: 'U-3',
  productCode: 'P',
  plannedQuantity: 100,
  actualQuantity: 40,
  status,
  startTime: null,
  endTime: null,
  pauseReasonCode: status === 'PAUSED' ? 'MATERIAL' : null,
  updatedAt: '2026-12-04T08:00:00Z',
  ...patch,
});

function render(props: Partial<InstanceType<typeof JobDetail>['$props']> & { job: Job }) {
  return mount(JobDetail, {
    props: { isOperator: true, pauseReasonLabel: 'Thiếu vật tư', ...props },
    global: { plugins: [ElementPlus], stubs: { RouterLink: RouterLinkStub } },
  });
}
const button = (w: ReturnType<typeof render>, action: string) => w.get(`[data-action="${action}"]`);
const enabledActions = (w: ReturnType<typeof render>) =>
  JOB_ACTIONS.filter((a) => button(w, a).attributes('disabled') === undefined);

describe('JobDetail', () => {
  it.each<[JobStatus, string[]]>([
    ['PENDING', ['START']],
    ['RUNNING', ['PAUSE', 'STOP']],
    ['PAUSED', ['RESUME', 'STOP']],
    ['COMPLETED', []],
  ])('Operator, Job %s: chỉ bật %j', (status, expected) => {
    expect(enabledActions(render({ job: job(status) }))).toEqual(expected);
  });

  it('bấm nút phát sự kiện action, không tự gọi API', async () => {
    const w = render({ job: job('RUNNING') });
    await button(w, 'PAUSE').trigger('click');
    expect(w.emitted('action')).toEqual([['PAUSE']]);
  });

  it('đang gửi thao tác: khoá mọi nút (chống double-submit)', () => {
    const w = render({ job: job('RUNNING'), busyAction: 'PAUSE' });
    expect(enabledActions(w)).toEqual([]);
  });

  it('role khác Operator: không có nút, hiện chế độ chỉ xem', () => {
    const w = render({ job: job('RUNNING'), isOperator: false });
    expect(w.find('[data-testid="job-actions"]').exists()).toBe(false);
    expect(w.text()).toContain('Chế độ chỉ xem');
  });

  it('hiện lý do dừng khi PAUSED và đánh dấu Job của chính mình', () => {
    const w = render({ job: job('PAUSED'), currentUserId: 'U-3', currentUserName: 'Công nhân' });
    expect(w.text()).toContain('Thiếu vật tư');
    expect(w.text()).toContain('Công nhân (bạn)');
    expect(w.text()).toContain('40%');
  });

  it('link máy trỏ tới trang chi tiết máy', () => {
    const link = render({ job: job('PENDING') }).getComponent(RouterLinkStub);
    expect(link.props('to')).toEqual({ name: 'machine-detail', params: { id: 'MCH-001' } });
  });
});
