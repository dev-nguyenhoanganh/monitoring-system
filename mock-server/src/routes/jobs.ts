import type { Job, JobAction, JobActionRequest, JobStatus, Page } from '@factory-pulse/contracts';
import { applyJobAction } from '../domain/job-service';
import { advanceSyncStream } from '../domain/sync-service';
import { HttpError, paginate, requireBody, requireString, type Ctx, type Router } from '../http/router';
import type { Deps } from './deps';

const ACTIONS: Record<string, JobAction> = { start: 'START', pause: 'PAUSE', resume: 'RESUME', stop: 'STOP' };

const STATUS_BY_CODE: Partial<Record<string, number>> = {
  NOT_FOUND: 404,
  VALIDATION_ERROR: 400,
  CONFLICT: 409,
  INVALID_STATE_TRANSITION: 409,
};

export function registerJobRoutes(router: Router, deps: Deps): void {
  const { store, bus } = deps;

  const canSeeJob = (ctx: Ctx, job: Job) => {
    const machine = store.machines.get(job.machineId);
    return machine !== undefined && store.canAccessMachine(ctx.user, machine);
  };

  router.on('GET', '/jobs', { auth: true }, (ctx): Page<Job> => {
    const { query, user } = ctx;
    const machineId = query.get('machineId');
    const status = query.get('status') as JobStatus | null;
    const mine = query.get('mine') === 'true';
    const items = [...store.jobs.values()].filter(
      (j) =>
        canSeeJob(ctx, j) &&
        (!machineId || j.machineId === machineId) &&
        (!status || j.status === status) &&
        (!mine || j.operatorId === user.sub || j.operatorId === null),
    );
    return paginate(items, query);
  });

  router.on('GET', '/jobs/:id', { auth: true }, (ctx): Job => {
    const job = store.jobs.get(ctx.params.id!);
    if (!job || !canSeeJob(ctx, job)) throw new HttpError(404, 'NOT_FOUND', `Không tìm thấy Job ${ctx.params.id}`);
    return job;
  });

  router.on('POST', '/jobs/:id/:action', { auth: ['OPERATOR'] }, (ctx): Job => {
    const action = ACTIONS[ctx.params.action!];
    if (!action) throw new HttpError(404, 'NOT_FOUND', `Không có thao tác ${ctx.params.action}`);
    const job = store.jobs.get(ctx.params.id!);
    if (!job || !canSeeJob(ctx, job)) throw new HttpError(404, 'NOT_FOUND', `Không tìm thấy Job ${ctx.params.id}`);

    const body = requireBody<JobActionRequest>(ctx.body);
    const eventId = requireString(body.eventId, 'eventId');
    const timestamp = requireString(body.timestamp, 'timestamp');
    if (Number.isNaN(Date.parse(timestamp))) throw new HttpError(400, 'VALIDATION_ERROR', 'timestamp không phải ISO-8601');

    if (body.sequence !== undefined && (!Number.isInteger(body.sequence) || body.sequence < 1)) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'sequence phải là số nguyên >= 1');
    }
    const deviceId = (ctx.req.headers['x-device-id'] as string | undefined) ?? ctx.user.deviceId ?? null;
    const outcome = applyJobAction(store, bus, {
      jobId: job.id,
      action,
      eventId,
      timestamp,
      operatorId: ctx.user.sub,
      deviceId,
      ...(body.reasonCode ? { reasonCode: body.reasonCode } : {}),
      ...(typeof body.actualQuantity === 'number' ? { actualQuantity: body.actualQuantity } : {}),
    });
    if (!outcome.ok) throw new HttpError(STATUS_BY_CODE[outcome.code] ?? 400, outcome.code, outcome.message);
    if (deviceId && body.sequence !== undefined) advanceSyncStream(store, deviceId, job.id, body.sequence);
    return outcome.job;
  });

  router.on('GET', '/downtime-reasons', { auth: true }, () => store.downtimeReasons);
}
