import type { Machine, MachineStatus, MachineTelemetry, MachineTimelineSegment, Page } from '@factory-pulse/contracts';
import { MACHINE_STATUSES } from '@factory-pulse/contracts';
import { HttpError, paginate, type Ctx, type Router } from '../http/router';
import type { Deps } from './deps';

export function registerMachineRoutes(router: Router, { store }: Deps): void {
  const getAccessibleMachine = ({ params, user }: Ctx): Machine => {
    const machine = store.machines.get(params.id!);
    if (!machine || !store.canAccessMachine(user, machine)) {
      throw new HttpError(404, 'NOT_FOUND', `Không tìm thấy máy ${params.id}`);
    }
    return machine;
  };

  router.on('GET', '/machines', { auth: true }, ({ query, user }): Page<Machine> => {
    const q = query.get('q')?.trim().toLowerCase();
    const lineId = query.get('lineId');
    const status = query.get('status') as MachineStatus | null;
    if (status && !MACHINE_STATUSES.includes(status)) {
      throw new HttpError(400, 'VALIDATION_ERROR', `status không hợp lệ: ${status}`);
    }
    const items = [...store.machines.values()].filter(
      (m) =>
        store.canAccessMachine(user, m) &&
        (!q || m.code.toLowerCase().includes(q) || m.name.toLowerCase().includes(q)) &&
        (!lineId || m.lineId === lineId) &&
        (!status || m.status === status),
    );
    return paginate(items, query);
  });

  router.on('GET', '/machines/:id', { auth: true }, (ctx): Machine => getAccessibleMachine(ctx));

  router.on('GET', '/machines/:id/telemetry', { auth: true }, (ctx): MachineTelemetry[] => {
    const machine = getAccessibleMachine(ctx);
    const from = Date.parse(ctx.query.get('from') ?? '') || 0;
    const to = Date.parse(ctx.query.get('to') ?? '') || Number.POSITIVE_INFINITY;
    const limit = Math.min(5000, Math.max(1, Number(ctx.query.get('limit') ?? 500) || 500));
    const points = (store.telemetry.get(machine.id) ?? []).filter((p) => {
      const t = Date.parse(p.timestamp);
      return t >= from && t <= to;
    });
    return points.slice(-limit);
  });

  router.on('GET', '/machines/:id/timeline', { auth: true }, (ctx): MachineTimelineSegment[] => {
    const machine = getAccessibleMachine(ctx);
    const from = Date.parse(ctx.query.get('from') ?? '') || 0;
    return (store.timelines.get(machine.id) ?? []).filter((s) => s.to === null || Date.parse(s.to) >= from);
  });

  router.on('GET', '/lines', { auth: true }, ({ user }) =>
    [...store.lines.values()].filter((l) => user.factoryIds.includes(l.factoryId)),
  );
}
