import type {
  DashboardGroupBy,
  DashboardSummary,
  DowntimeEntry,
  MachineTimelineRow,
  OeeResult,
  ProductionPoint,
  ProductionWaterfall,
} from '@factory-pulse/contracts';
import {
  countByStatus,
  downtimeStats,
  oeeForMachines,
  parseInterval,
  productionWaterfall,
  syntheticOeeTrend,
  syntheticProduction,
  timelineRows,
} from '../domain/metrics';
import { HttpError, type Ctx, type Router } from '../http/router';
import { nowIso } from '../util';
import type { Deps } from './deps';

const SHIFTS = [
  { key: 'SHIFT-1', label: 'Ca 1 (06:00–14:00)' },
  { key: 'SHIFT-2', label: 'Ca 2 (14:00–22:00)' },
  { key: 'SHIFT-3', label: 'Ca 3 (22:00–06:00)' },
];

export function registerDashboardRoutes(router: Router, { store }: Deps): void {
  const scope = (ctx: Ctx) => {
    const lineId = ctx.query.get('lineId');
    const machines = [...store.machines.values()].filter(
      (m) => store.canAccessMachine(ctx.user, m) && (!lineId || m.lineId === lineId),
    );
    const to = Date.parse(ctx.query.get('to') ?? '') || Date.now();
    const from = Date.parse(ctx.query.get('from') ?? '') || to - 8 * 3_600_000;
    if (from >= to) throw new HttpError(400, 'VALIDATION_ERROR', 'from phải nhỏ hơn to');
    return { machines, from, to, interval: parseInterval(ctx.query.get('interval'), 3_600_000) };
  };

  router.on('GET', '/dashboard/summary', { auth: ['ADMIN', 'SUPERVISOR'] }, (ctx): DashboardSummary => {
    const { machines, from, to } = scope(ctx);
    const factoryIds = new Set(machines.map((m) => m.factoryId));
    return {
      totalMachines: machines.length,
      byStatus: countByStatus(machines),
      activeAndonAlerts: [...store.alerts.values()].filter((a) => a.status !== 'RESOLVED' && factoryIds.has(a.factoryId)).length,
      currentProduction: machines.reduce((sum, m) => sum + (m.latestTelemetry?.productionCount ?? 0), 0),
      oee: oeeForMachines(store, machines, from, to).oee,
      generatedAt: nowIso(),
    };
  });

  router.on('GET', '/dashboard/oee', { auth: ['ADMIN', 'SUPERVISOR'] }, (ctx): OeeResult[] => {
    const { machines, from, to, interval } = scope(ctx);
    const groupBy = (ctx.query.get('groupBy') ?? 'line') as DashboardGroupBy;
    if (groupBy === 'machine') {
      return machines.map((m) => ({
        key: m.id,
        label: m.name,
        breakdown: oeeForMachines(store, [m], from, to),
        trend: syntheticOeeTrend(m.id, from, to, interval),
        simulated: true,
      }));
    }
    if (groupBy === 'shift') {
      return SHIFTS.map((s) => {
        const trend = syntheticOeeTrend(s.key, from, to, interval);
        const last = trend.at(-1) ?? { availability: 0, performance: 0, quality: 0, oee: 0 };
        const { availability, performance, quality, oee } = last;
        return { key: s.key, label: s.label, breakdown: { availability, performance, quality, oee }, trend, simulated: true };
      });
    }
    if (groupBy !== 'line') throw new HttpError(400, 'VALIDATION_ERROR', `groupBy không hợp lệ: ${groupBy}`);
    const lineIds = [...new Set(machines.map((m) => m.lineId))];
    return lineIds.map((lineId) => ({
      key: lineId,
      label: store.lines.get(lineId)?.name ?? lineId,
      breakdown: oeeForMachines(store, machines.filter((m) => m.lineId === lineId), from, to),
      trend: syntheticOeeTrend(lineId, from, to, interval),
      simulated: true,
    }));
  });

  router.on('GET', '/dashboard/production', { auth: ['ADMIN', 'SUPERVISOR'] }, (ctx): ProductionPoint[] => {
    const { from, to, interval } = scope(ctx);
    return syntheticProduction(ctx.query.get('lineId') ?? 'ALL', from, to, interval);
  });

  router.on('GET', '/dashboard/downtime', { auth: ['ADMIN', 'SUPERVISOR'] }, (ctx): DowntimeEntry[] => {
    const { from, to } = scope(ctx);
    return downtimeStats(store, from, to);
  });

  router.on('GET', '/dashboard/timeline', { auth: ['ADMIN', 'SUPERVISOR'] }, (ctx): MachineTimelineRow[] => {
    const { machines, from, to } = scope(ctx);
    return timelineRows(store, machines, from, to);
  });

  router.on('GET', '/dashboard/waterfall', { auth: ['ADMIN', 'SUPERVISOR'] }, (ctx): ProductionWaterfall => {
    const { machines, from, to } = scope(ctx);
    return productionWaterfall(store, machines, from, to);
  });
}
