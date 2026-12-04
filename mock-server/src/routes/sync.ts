import type { SyncBatchRequest, SyncBatchResponse, SyncEvent, SyncStatusResponse } from '@factory-pulse/contracts';
import { lastSequenceByJob, processSyncBatch } from '../domain/sync-service';
import { HttpError, requireBody, requireString, type Router } from '../http/router';
import { nowIso } from '../util';
import type { Deps } from './deps';

const MAX_BATCH = 200;

export function registerSyncRoutes(router: Router, { store, bus }: Deps): void {
  router.on('POST', '/sync/events', { auth: ['OPERATOR'] }, ({ body, user }): SyncBatchResponse => {
    const input = requireBody<SyncBatchRequest>(body);
    const deviceId = requireString(input.deviceId, 'deviceId');
    if (!Array.isArray(input.events)) throw new HttpError(400, 'VALIDATION_ERROR', 'events phải là mảng');
    if (input.events.length > MAX_BATCH) {
      throw new HttpError(400, 'VALIDATION_ERROR', `Tối đa ${MAX_BATCH} event mỗi batch`);
    }
    const results = processSyncBatch(store, bus, { deviceId, events: input.events as SyncEvent[] }, user);
    return { results, serverTime: nowIso() };
  });

  router.on('GET', '/sync/status', { auth: true }, ({ query, user }): SyncStatusResponse => {
    const deviceId = query.get('deviceId') ?? user.deviceId;
    if (!deviceId) throw new HttpError(400, 'VALIDATION_ERROR', 'Cần query deviceId', { deviceId: 'required' });
    const isManager = user.roles.includes('ADMIN') || user.roles.includes('SUPERVISOR');
    if (!isManager && deviceId !== user.deviceId) {
      throw new HttpError(403, 'FORBIDDEN', 'Chỉ xem được trạng thái sync của thiết bị đang đăng nhập');
    }
    const state = store.deviceSync.get(deviceId);
    return {
      deviceId,
      lastSyncedAt: state?.lastSyncedAt ?? null,
      processedEventCount: state?.processedEventCount ?? 0,
      lastSequenceByJob: lastSequenceByJob(store, deviceId),
    };
  });
}
