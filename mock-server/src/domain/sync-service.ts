import type { AccessTokenClaims, SyncBatchRequest, SyncEvent, SyncEventResult } from '@factory-pulse/contracts';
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
  if (ev.actualQuantity !== undefined && (!Number.isInteger(ev.actualQuantity) || ev.actualQuantity < 0)) {
    return 'actualQuantity phải là số nguyên >= 0';
  }
  return null;
}

const streamKey = (deviceId: string, jobId: string) => `${deviceId}|${jobId}`;

/** Người gửi batch: claims của access token. */
export interface SyncActor {
  sub: string;
  roles: AccessTokenClaims['roles'];
  factoryIds: string[];
}

/**
 * Xử lý batch sync (FR-08):
 * - Idempotent theo eventId (gửi lại đúng event cũ → SYNCED, duplicate: true;
 *   cùng eventId nhưng khác Job/thao tác → CONFLICT, không bỏ qua im lặng).
 * - Thứ tự theo stream (deviceId, jobId): sort theo sequence; thiếu sequence → FAILED để client gửi lại đủ.
 * - Event FAILED chặn các event sau nó trong cùng stream (không được xử lý vượt thứ tự).
 * - Vi phạm nghiệp vụ → CONFLICT. Sai quyền / sai dữ liệu → FAILED không retry.
 * - Kết quả trả theo đúng vị trí event trong request.
 */
export function processSyncBatch(
  store: Store,
  bus: EventBus,
  request: SyncBatchRequest,
  actor: SyncActor,
): SyncEventResult[] {
  const results: Array<SyncEventResult | undefined> = new Array(request.events.length);
  const streams = new Map<string, Array<{ index: number; event: SyncEvent }>>();
  const seenInBatch = new Set<string>();
  const reject = (index: number, eventId: string, reason: string) => {
    results[index] = { eventId, status: 'FAILED', reason, retryable: false };
  };

  for (const [index, raw] of request.events.entries()) {
    const eventId = typeof raw?.eventId === 'string' ? raw.eventId : `invalid-${index}`;
    const error = validateSyncEvent(raw);
    if (error) {
      reject(index, eventId, error);
      continue;
    }
    if (seenInBatch.has(raw.eventId)) {
      reject(index, eventId, 'eventId bị lặp trong cùng batch');
      continue;
    }
    seenInBatch.add(raw.eventId);
    if (raw.deviceId !== request.deviceId) {
      reject(index, eventId, 'deviceId của event khác deviceId của batch');
      continue;
    }
    if (raw.operatorId !== actor.sub) {
      reject(index, eventId, 'operatorId không khớp với user đăng nhập');
      continue;
    }
    const job = store.jobs.get(raw.jobId);
    const machine = job ? store.machines.get(job.machineId) : undefined;
    if (!job || !machine || !store.canAccessMachine(actor, machine)) {
      reject(index, eventId, `Không tìm thấy Job ${raw.jobId} trong phạm vi được giao`);
      continue;
    }
    if (raw.machineId !== job.machineId) {
      reject(index, eventId, `machineId ${raw.machineId} không khớp với máy của Job (${job.machineId})`);
      continue;
    }
    const key = streamKey(raw.deviceId, raw.jobId);
    const list = streams.get(key) ?? [];
    list.push({ index, event: raw });
    streams.set(key, list);
  }

  let synced = 0;
  let conflicts = 0;
  let failed = 0;

  for (const [key, items] of streams) {
    items.sort((a, b) => a.event.sequence - b.event.sequence);
    const state = store.syncStreams.get(key) ?? { lastSequence: 0 };
    let blockedBy: string | null = null;

    for (const { index, event } of items) {
      const already = store.jobEvents.get(event.eventId);
      if (already) {
        if (already.jobId !== event.jobId || already.action !== event.eventType) {
          results[index] = {
            eventId: event.eventId,
            status: 'CONFLICT',
            reason: `eventId đã được dùng cho ${already.action} ${already.jobId}`,
          };
          conflicts++;
          continue;
        }
        results[index] = { eventId: event.eventId, status: 'SYNCED', duplicate: true };
        state.lastSequence = Math.max(state.lastSequence, event.sequence);
        synced++;
        continue;
      }
      if (blockedBy) {
        results[index] = {
          eventId: event.eventId,
          status: 'FAILED',
          reason: `Chờ event trước đó (${blockedBy}) được xử lý`,
          retryable: true,
        };
        failed++;
        continue;
      }
      if (event.sequence <= state.lastSequence) {
        // eventId mới nhưng sequence đã dùng: client sinh trùng sequence → cần người xem.
        results[index] = {
          eventId: event.eventId,
          status: 'CONFLICT',
          reason: `sequence ${event.sequence} đã được dùng (server đã tới ${state.lastSequence})`,
        };
        conflicts++;
        continue;
      }
      if (event.sequence > state.lastSequence + 1) {
        blockedBy = event.eventId;
        results[index] = {
          eventId: event.eventId,
          status: 'FAILED',
          reason: `Thiếu sequence ${state.lastSequence + 1} trước sequence ${event.sequence}`,
          retryable: true,
        };
        failed++;
        continue;
      }
      if (roll(getChaos().sync.failRate)) {
        blockedBy = event.eventId;
        results[index] = { eventId: event.eventId, status: 'FAILED', reason: 'Chaos: lỗi tạm thời', retryable: true };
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
        ...(typeof event.actualQuantity === 'number' ? { actualQuantity: event.actualQuantity } : {}),
      });
      state.lastSequence = event.sequence;
      if (outcome.ok) {
        results[index] = { eventId: event.eventId, status: 'SYNCED', duplicate: outcome.duplicate };
        synced++;
      } else {
        results[index] = {
          eventId: event.eventId,
          status: 'CONFLICT',
          reason: outcome.message,
          ...(outcome.job ? { serverJobStatus: outcome.job.status } : {}),
        };
        conflicts++;
      }
    }
    store.syncStreams.set(key, state);
  }

  failed += results.filter((r) => r?.status === 'FAILED' && !r.retryable).length;

  const device = store.deviceSync.get(request.deviceId) ?? { lastSyncedAt: null, processedEventCount: 0 };
  device.lastSyncedAt = nowIso();
  device.processedEventCount += synced;
  store.deviceSync.set(request.deviceId, device);

  bus.publish('SYNC_COMPLETED', { deviceId: request.deviceId, synced, conflicts, failed }, ['jobs']);

  return results.map(
    (r, i) => r ?? { eventId: `invalid-${i}`, status: 'FAILED', reason: 'Không xử lý được', retryable: true },
  );
}

/**
 * Thao tác online (REST) có gửi kèm `sequence` + deviceId cũng phải đẩy stream sync lên,
 * để event offline tiếp theo (sequence + 1) không bị chặn vì "thiếu sequence".
 */
export function advanceSyncStream(store: Store, deviceId: string, jobId: string, sequence: number): void {
  const key = streamKey(deviceId, jobId);
  const state = store.syncStreams.get(key) ?? { lastSequence: 0 };
  state.lastSequence = Math.max(state.lastSequence, sequence);
  store.syncStreams.set(key, state);
}

export function lastSequenceByJob(store: Store, deviceId: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, state] of store.syncStreams) {
    const [device, jobId] = key.split('|');
    if (device === deviceId && jobId) out[jobId] = state.lastSequence;
  }
  return out;
}
