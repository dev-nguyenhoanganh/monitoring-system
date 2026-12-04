import { describe, expect, it } from 'vitest';
import { isFreshSequence, RecentIds, SequenceGuard } from './dedupe';
import { status, telemetry } from './test-fixtures';
import type { ServerEventMessage } from './types';

describe('RecentIds', () => {
  it('nhận id mới, từ chối id trùng', () => {
    const ids = new RecentIds(10);
    expect(ids.add('a')).toBe(true);
    expect(ids.add('a')).toBe(false);
    expect(ids.add('b')).toBe(true);
  });

  it('giới hạn kích thước: id cũ nhất bị đẩy ra', () => {
    const ids = new RecentIds(3);
    ['a', 'b', 'c', 'd'].forEach((id) => ids.add(id));
    expect(ids.size).toBe(3);
    expect(ids.has('a')).toBe(false);
    expect(ids.has('d')).toBe(true);
  });

  it('id vừa bị gửi trùng được làm mới vị trí (LRU)', () => {
    const ids = new RecentIds(3);
    ['a', 'b', 'c'].forEach((id) => ids.add(id));
    ids.add('a'); // trùng → a thành mới nhất
    ids.add('d'); // đẩy b ra
    expect(ids.has('a')).toBe(true);
    expect(ids.has('b')).toBe(false);
  });
});

describe('isFreshSequence', () => {
  it('telemetry phải lớn hơn hẳn; status chấp nhận bằng (cùng sequence với telemetry gây ra nó)', () => {
    expect(isFreshSequence('telemetry', 5, undefined)).toBe(true);
    expect(isFreshSequence('telemetry', 5, 5)).toBe(false);
    expect(isFreshSequence('telemetry', 6, 5)).toBe(true);
    expect(isFreshSequence('status', 5, 5)).toBe(true);
    expect(isFreshSequence('status', 4, 5)).toBe(false);
  });
});

describe('SequenceGuard', () => {
  it('bỏ telemetry đến muộn có sequence cũ hơn, theo từng máy', () => {
    const g = new SequenceGuard();
    expect(g.accept(telemetry('M1', 10))).toBe(true);
    expect(g.accept(telemetry('M1', 9))).toBe(false);
    expect(g.accept(telemetry('M2', 3))).toBe(true); // máy khác độc lập
    expect(g.accept(telemetry('M1', 11))).toBe(true);
  });

  it('status cùng sequence với telemetry vừa nhận được chấp nhận, status cũ hơn bị bỏ', () => {
    const g = new SequenceGuard();
    g.accept(telemetry('M1', 10));
    expect(g.accept(status('M1', 10))).toBe(true);
    expect(g.accept(status('M1', 8))).toBe(false);
  });

  it('message không có sequence (Andon, Job) luôn qua', () => {
    const g = new SequenceGuard();
    const job = { type: 'JOB_STATUS_CHANGED', id: 'j', ts: '', payload: { id: 'JOB-1' } } as unknown as ServerEventMessage;
    expect(g.accept(job)).toBe(true);
    expect(g.accept(job)).toBe(true);
  });

  it('reset() (kết nối mới) cho phép sequence đếm lại từ đầu', () => {
    const g = new SequenceGuard();
    g.accept(telemetry('M1', 100));
    g.reset();
    expect(g.accept(telemetry('M1', 1))).toBe(true);
  });
});
