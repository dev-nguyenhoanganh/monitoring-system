import type { Job } from '@factory-pulse/contracts';
import { describe, expect, it } from 'vitest';
import { availableActions, matchesFilter, progressPercent, sortJobs } from './job-actions';

const job = (id: string, status: Job['status'], updatedAt = '2026-12-05T00:00:00Z'): Job => ({
  id, code: id, machineId: 'MCH-001', operatorId: null, productCode: 'P', plannedQuantity: 100, actualQuantity: 0,
  status, startTime: null, endTime: null, pauseReasonCode: null, updatedAt,
});

describe('job-actions', () => {
  it('chỉ cho thao tác hợp lệ theo state machine dùng chung', () => {
    expect(availableActions('PENDING')).toEqual(['START']);
    expect(availableActions('RUNNING')).toEqual(['PAUSE', 'STOP']);
    expect(availableActions('PAUSED')).toEqual(['RESUME', 'STOP']);
    expect(availableActions('COMPLETED')).toEqual([]);
  });

  it('lọc "Đang làm" gồm RUNNING và PAUSED', () => {
    expect(matchesFilter(job('a', 'PAUSED'), 'ACTIVE')).toBe(true);
    expect(matchesFilter(job('a', 'PENDING'), 'ACTIVE')).toBe(false);
  });

  it('sắp xếp đang chạy trước, cùng nhóm thì mới cập nhật trước', () => {
    const sorted = sortJobs([job('p', 'PENDING'), job('r1', 'RUNNING', '2026-12-05T01:00:00Z'), job('r2', 'RUNNING', '2026-12-05T02:00:00Z')]);
    expect(sorted.map((j) => j.id)).toEqual(['r2', 'r1', 'p']);
  });

  it('phần trăm tiến độ không vượt 100 và không chia cho 0', () => {
    expect(progressPercent({ actualQuantity: 50, plannedQuantity: 200 })).toBe(25);
    expect(progressPercent({ actualQuantity: 300, plannedQuantity: 200 })).toBe(100);
    expect(progressPercent({ actualQuantity: 1, plannedQuantity: 0 })).toBe(0);
  });
});
