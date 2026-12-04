import type { Job, JobStatus } from '@factory-pulse/contracts';
import { describe, expect, it } from 'vitest';
import {
  allowedJobActions,
  buildJobActionRequest,
  canApplyJobAction,
  jobFiltersToApi,
  jobFiltersToQuery,
  jobMatches,
  jobProgress,
  newEventId,
  parseJobFilters,
} from './job-actions';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('job state machine (mirror mock job-state.ts)', () => {
  it.each<[JobStatus, string[]]>([
    ['PENDING', ['START']],
    ['RUNNING', ['PAUSE', 'STOP']],
    ['PAUSED', ['RESUME', 'STOP']],
    ['COMPLETED', []],
  ])('%s cho phép %j', (status, actions) => {
    expect(allowedJobActions(status)).toEqual(actions);
  });

  it('không cho Start Job đã hoàn thành, không Resume Job chưa Start (FR-06)', () => {
    expect(canApplyJobAction('COMPLETED', 'START')).toBe(false);
    expect(canApplyJobAction('PENDING', 'RESUME')).toBe(false);
    expect(canApplyJobAction('PENDING', 'STOP')).toBe(false);
  });
});

describe('buildJobActionRequest', () => {
  const now = new Date('2026-12-04T08:30:00.000Z');

  it('sinh eventId UUID mới cho mỗi lần thao tác + timestamp ISO', () => {
    const a = buildJobActionRequest('START', { now });
    const b = buildJobActionRequest('START', { now });
    expect(a.eventId).toMatch(UUID_V4);
    expect(a.eventId).not.toBe(b.eventId);
    expect(a).toEqual({ eventId: a.eventId, timestamp: '2026-12-04T08:30:00.000Z' });
  });

  it('PAUSE bắt buộc reasonCode', () => {
    expect(() => buildJobActionRequest('PAUSE')).toThrow(/lý do/);
    expect(() => buildJobActionRequest('PAUSE', { reasonCode: '  ' })).toThrow();
    expect(buildJobActionRequest('PAUSE', { reasonCode: 'BREAK', now, eventId: 'e-1' })).toEqual({
      eventId: 'e-1',
      timestamp: '2026-12-04T08:30:00.000Z',
      reasonCode: 'BREAK',
    });
  });

  it('không gửi reasonCode cho action khác PAUSE', () => {
    expect(buildJobActionRequest('STOP', { reasonCode: 'BREAK' })).not.toHaveProperty('reasonCode');
  });

  it('newEventId vẫn ra UUID v4 khi không có crypto.randomUUID (http qua IP LAN)', () => {
    const original = globalThis.crypto.randomUUID;
    Object.defineProperty(globalThis.crypto, 'randomUUID', { value: undefined, configurable: true });
    try {
      const ids = new Set(Array.from({ length: 50 }, newEventId));
      expect(ids.size).toBe(50);
      for (const id of ids) expect(id).toMatch(UUID_V4);
    } finally {
      Object.defineProperty(globalThis.crypto, 'randomUUID', { value: original, configurable: true });
    }
  });
});

describe('job list query', () => {
  it('parse URL query, bỏ giá trị lạ', () => {
    expect(parseJobFilters({ status: 'PAUSED', machineId: 'MCH-002', mine: 'true', page: '2', size: '50' })).toEqual({
      status: 'PAUSED',
      machineId: 'MCH-002',
      mine: true,
      page: 2,
      size: 50,
    });
    expect(parseJobFilters({ status: 'X', mine: 'yes', page: '0' })).toEqual({ status: '', machineId: '', mine: false, page: 1, size: 20 });
  });

  it('URL query giữ id Job đang mở, API query bỏ field rỗng', () => {
    const f = parseJobFilters({ mine: 'true' });
    expect(jobFiltersToQuery(f, { id: 'JOB-001' })).toEqual({ id: 'JOB-001', mine: 'true' });
    expect(jobFiltersToApi(f)).toEqual({ page: 1, size: 20, mine: true });
  });

  it('jobMatches + jobProgress', () => {
    const job = { status: 'RUNNING', machineId: 'MCH-001', actualQuantity: 250, plannedQuantity: 1000 } as Job;
    expect(jobMatches(job, { status: 'RUNNING', machineId: '' })).toBe(true);
    expect(jobMatches(job, { status: 'PAUSED', machineId: '' })).toBe(false);
    expect(jobProgress(job)).toBe(25);
    expect(jobProgress({ actualQuantity: 5, plannedQuantity: 0 })).toBe(0);
    expect(jobProgress({ actualQuantity: 1200, plannedQuantity: 1000 })).toBe(100);
  });
});
