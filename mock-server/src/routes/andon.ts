import type { AndonAlert, AndonAlertStatus, AndonSeverity, Page, ResolveAlertRequest } from '@factory-pulse/contracts';
import { HttpError, paginate, requireBody, type Ctx, type Router } from '../http/router';
import { nowIso } from '../util';
import type { Deps } from './deps';

export function registerAndonRoutes(router: Router, { store, bus }: Deps): void {
  const getAlert = (ctx: Ctx): AndonAlert => {
    const alert = store.alerts.get(ctx.params.id!);
    const machine = alert ? store.machines.get(alert.machineId) : undefined;
    if (!alert || !machine || !store.canAccessMachine(ctx.user, machine)) {
      throw new HttpError(404, 'NOT_FOUND', `Không tìm thấy cảnh báo ${ctx.params.id}`);
    }
    return alert;
  };

  router.on('GET', '/andon/alerts', { auth: true }, ({ query, user }): Page<AndonAlert> => {
    const canSee = (a: AndonAlert) => {
      const machine = store.machines.get(a.machineId);
      return machine !== undefined && store.canAccessMachine(user, machine);
    };
    const status = query.get('status') as AndonAlertStatus | null;
    const severity = query.get('severity') as AndonSeverity | null;
    const machineId = query.get('machineId');
    const items = [...store.alerts.values()]
      .filter(
        (a) =>
          canSee(a) &&
          (!status || a.status === status) &&
          (!severity || a.severity === severity) &&
          (!machineId || a.machineId === machineId),
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return paginate(items, query);
  });

  router.on('GET', '/andon/alerts/:id', { auth: true }, (ctx) => getAlert(ctx));

  router.on('POST', '/andon/alerts/:id/acknowledge', { auth: ['SUPERVISOR', 'ADMIN'] }, (ctx): AndonAlert => {
    const alert = getAlert(ctx);
    if (alert.status !== 'OPEN') throw new HttpError(409, 'INVALID_STATE_TRANSITION', `Cảnh báo đang ${alert.status}`);
    alert.status = 'ACKNOWLEDGED';
    alert.acknowledgedAt = nowIso();
    alert.acknowledgedBy = ctx.user.sub;
    bus.publish('ANDON_ALERT_ACKNOWLEDGED', { ...alert }, [`factory:${alert.factoryId}`, `machine:${alert.machineId}`]);
    return alert;
  });

  router.on('POST', '/andon/alerts/:id/resolve', { auth: ['SUPERVISOR', 'ADMIN'] }, (ctx): AndonAlert => {
    const alert = getAlert(ctx);
    if (alert.status === 'RESOLVED') throw new HttpError(409, 'INVALID_STATE_TRANSITION', 'Cảnh báo đã được xử lý');
    const body = requireBody<ResolveAlertRequest>(ctx.body ?? {});
    alert.status = 'RESOLVED';
    alert.resolvedAt = nowIso();
    alert.resolvedBy = ctx.user.sub;
    alert.resolutionNote = typeof body.note === 'string' ? body.note : null;
    bus.publish('ANDON_ALERT_RESOLVED', { ...alert }, [`factory:${alert.factoryId}`, `machine:${alert.machineId}`]);
    return alert;
  });
}
