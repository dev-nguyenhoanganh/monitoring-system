import { beforeEach, describe, expect, it } from 'vitest';
import type { SyncEvent } from '@factory-pulse/contracts';
import { seedStore } from '../src/data/seed';
import { EventBus } from '../src/domain/events';
import { processSyncBatch } from '../src/domain/sync-service';
import { Store } from '../src/domain/store';

const DEVICE = 'DEVICE-001';
const OPERATOR = 'USER-003';

const ev = (sequence: number, eventType: SyncEvent['eventType'], extra: Partial<SyncEvent> = {}): SyncEvent => ({
  eventId: `evt-${sequence}-${eventType}`,
  deviceId: DEVICE,
  operatorId: OPERATOR,
  jobId: 'JOB-001',
  machineId: 'MCH-001',
  eventType,
  timestamp: new Date(Date.UTC(2026, 11, 3, 8, sequence)).toISOString(),
  sequence,
  ...(eventType === 'PAUSE' ? { reasonCode: 'MATERIAL_SHORTAGE' } : {}),
  ...extra,
});

describe('sync service (FR-08)', () => {
  let store: Store;
  let bus: EventBus;

  beforeEach(() => {
    store = new Store();
    seedStore(store, { seed: 42, machineCount: 50 });
    bus = new EventBus();
  });

  it('kịch bản FR-08: 4 event offline được xử lý đúng thứ tự, gửi lại không tạo thao tác trùng', () => {
    const events = [ev(1, 'START'), ev(2, 'PAUSE'), ev(3, 'RESUME'), ev(4, 'STOP')];
    // Gửi lệch thứ tự trong batch: server phải tự sort theo sequence.
    const shuffled = [events[2]!, events[0]!, events[3]!, events[1]!];

    const first = processSyncBatch(store, bus, { deviceId: DEVICE, events: shuffled }, OPERATOR);
    expect(first.map((r) => r.status)).toEqual(['SYNCED', 'SYNCED', 'SYNCED', 'SYNCED']);
    expect(store.jobs.get('JOB-001')!.status).toBe('COMPLETED');
    expect(store.jobEvents.size).toBe(4);

    // App bị kill khi đang SYNCING → gửi lại cả batch.
    const retry = processSyncBatch(store, bus, { deviceId: DEVICE, events }, OPERATOR);
    expect(retry.every((r) => r.status === 'SYNCED' && r.duplicate)).toBe(true);
    expect(store.jobEvents.size).toBe(4);
  });

  it('thiếu sequence → FAILED (retryable) và chặn các event sau trong cùng stream', () => {
    const results = processSyncBatch(store, bus, { deviceId: DEVICE, events: [ev(1, 'START'), ev(3, 'RESUME'), ev(4, 'STOP')] }, OPERATOR);
    expect(results[0]!.status).toBe('SYNCED');
    expect(results[1]).toMatchObject({ status: 'FAILED', retryable: true });
    expect(results[2]).toMatchObject({ status: 'FAILED', retryable: true });
    expect(store.jobs.get('JOB-001')!.status).toBe('RUNNING');
  });

  it('vi phạm nghiệp vụ → CONFLICT, không bị bỏ qua im lặng', () => {
    const results = processSyncBatch(store, bus, { deviceId: DEVICE, events: [ev(1, 'RESUME')] }, OPERATOR);
    expect(results[0]).toMatchObject({ status: 'CONFLICT', serverJobStatus: 'PENDING' });
  });

  it('event sai schema → FAILED không retry', () => {
    const results = processSyncBatch(
      store,
      bus,
      { deviceId: DEVICE, events: [{ ...ev(1, 'START'), sequence: 0 }] },
      OPERATOR,
    );
    expect(results[0]).toMatchObject({ status: 'FAILED', retryable: false });
  });

  it('phát SYNC_COMPLETED và JOB_STATUS_CHANGED', () => {
    const types: string[] = [];
    bus.subscribe((e) => types.push(e.type));
    processSyncBatch(store, bus, { deviceId: DEVICE, events: [ev(1, 'START')] }, OPERATOR);
    expect(types).toEqual(['JOB_STATUS_CHANGED', 'SYNC_COMPLETED']);
  });
});
