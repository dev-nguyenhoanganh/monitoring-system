import type { SyncBatchRequest, SyncEvent, SyncEventResult } from '@factory-pulse/contracts';
import { roll, getChaos } from '../chaos';
import { nowIso } from '../util';
import type { EventBus } from './events';
import { applyJobAction } from './job-service';
import type { Store } from './store';

const JOB_ACTIONS = new Set(['START', 'PAUSE', 'RESUME', 'STOP']);

export function validateSyncEvent(e: unknown): string | null {
  if (typeof e !== 'object' || e === null) return 'event phải là object';
  const ev = e as Partial<SyncEvent>;
  for (const key of ['eventId', 'deviceId', 'operatorId', 'jobId', 'machineId', 'timestamp'] as const) {
    if (typeof ev[key] !== 'string' || ev[key] === '') return `thiếu hoặc sai kiểu: ${key}`;
  }
  if (!JOB_ACTIONS.has(ev.eventType as string)) return `eventType không hợp lệ: ${String(ev.eventType)}`;
  if (!Number.isInteger(ev.sequence) || (ev.sequence as number) < 1) return 'sequence phải là số nguyên >= 1';
  if (Number.isNaN(Date.parse(ev.timestamp!))) return 'timestamp không phải ISO-8601';
  return null;
}

const streamKey = (deviceId: string, jobId: string) => `${deviceId}|${jobId}`;

/**
 * Xử lý batch sync (FR-08):
 * - Idempotent theo eventId (gửi lại → SYNCED, duplicate: true).
 * - Thứ tự theo stream (deviceId, jobId): sort theo sequence; thiếu sequence → FAILED để client gửi lại đủ.
 * - Event FAILED chặn các event sau nó trong cùng stream (không được xử lý vượt thứ tự).
 * - Vi phạm nghiệp vụ → CONFLICT (không bị bỏ qua im lặng).
 * - Kết quả trả theo đúng thứ tự event trong request.
 */
export function processSyncBatch(
  store: Store,
  bus: EventBus,
  request: SyncBatchRequest,
  operatorId: string,
): SyncEventResult[] {
  const results = new Map<string, SyncEventResult>();
  const streams = new Map<string, SyncEvent[]>();

  for (const [i, raw] of request.events.entries()) {
    const error = validateSyncEvent(raw);
    const eventId = typeof raw?.eventId === 'string' ? raw.eventId : `invalid-${i}`;
    if (error) {
      results.set(eventId, { eventId, status: 'FAILED', reason: error, retryable: false });
      continue;
    }
    if (raw.deviceId !== request.deviceId) {
      results.set(eventId, { eventId, status: 'FAILED', reason: 'deviceId của event khác deviceId của batch', retryable: false });
      continue;
    }
    if (raw.operatorId !== operatorId) {
      results.set(eventId, { eventId, status: 'FAILED', reason: 'operatorId không khớp với user đăng nhập', retryable: false });
      continue;
    }
    const key = streamKey(raw.deviceId, raw.jobId);
    const list = streams.get(key) ?? [];
    list.push(raw);
    streams.set(key, list);
  }

  let synced = 0;
  let conflicts = 0;
  let failed = 0;

  for (const [key, events] of streams) {
    events.sort((a, b) => a.sequence - b.sequence);
    const state = store.syncStreams.get(key) ?? { lastSequence: 0 };
    let blockedBy: string | null = null;

    for (const event of events) {
      const already = store.jobEvents.get(event.eventId);
      if (already) {
        results.set(event.eventId, { eventId: event.eventId, status: 'SYNCED', duplicate: true });
        state.lastSequence = Math.max(state.lastSequence, event.sequence);
        synced++;
        continue;
      }
      if (blockedBy) {
        results.set(event.eventId, {
          eventId: event.eventId,
          status: 'FAILED',
          reason: `Chờ event trước đó (${blockedBy}) được xử lý`,
          retryable: true,
        });
        failed++;
        continue;
      }
      if (event.sequence <= state.lastSequence) {
        // eventId mới nhưng sequence đã dùng: client sinh trùng sequence → cần người xem.
        results.set(event.eventId, {
          eventId: event.eventId,
          status: 'CONFLICT',
          reason: `sequence ${event.sequence} đã được dùng (server đã tới ${state.lastSequence})`,
        });
        conflicts++;
        continue;
      }
      if (event.sequence > state.lastSequence + 1) {
        blockedBy = event.eventId;
        results.set(event.eventId, {
          eventId: event.eventId,
          status: 'FAILED',
          reason: `Thiếu sequence ${state.lastSequence + 1} trước sequence ${event.sequence}`,
          retryable: true,
        });
        failed++;
        continue;
      }
      if (roll(getChaos().sync.failRate)) {
        blockedBy = event.eventId;
        results.set(event.eventId, { eventId: event.eventId, status: 'FAILED', reason: 'Chaos: lỗi tạm thời', retryable: true });
        failed++;
        continue;
      }

      const outcome = applyJobAction(store, bus, {
        jobId: event.jobId,
        action: event.eventType,
        eventId: event.eventId,
        timestamp: event.timestamp,
        operatorId: event.operatorId,
        deviceId: event.deviceId,
        ...(event.reasonCode ? { reasonCode: event.reasonCode } : {}),
      });
      state.lastSequence = event.sequence;
      if (outcome.ok) {
        results.set(event.eventId, { eventId: event.eventId, status: 'SYNCED', duplicate: outcome.duplicate });
        synced++;
      } else {
        results.set(event.eventId, {
          eventId: event.eventId,
          status: 'CONFLICT',
          reason: outcome.message,
          ...(outcome.job ? { serverJobStatus: outcome.job.status } : {}),
        });
        conflicts++;
      }
    }
    store.syncStreams.set(key, state);
  }

  const device = store.deviceSync.get(request.deviceId) ?? { lastSyncedAt: null, processedEventCount: 0 };
  device.lastSyncedAt = nowIso();
  device.processedEventCount += synced;
  store.deviceSync.set(request.deviceId, device);

  bus.publish('SYNC_COMPLETED', { deviceId: request.deviceId, synced, conflicts, failed }, ['jobs']);

  return request.events.map((raw, i) => {
    const eventId = typeof raw?.eventId === 'string' ? raw.eventId : `invalid-${i}`;
    return results.get(eventId) ?? { eventId, status: 'FAILED', reason: 'Không xử lý được', retryable: true };
  });
}

export function lastSequenceByJob(store: Store, deviceId: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, state] of store.syncStreams) {
    const [device, jobId] = key.split('|');
    if (device === deviceId && jobId) out[jobId] = state.lastSequence;
  }
  return out;
}
