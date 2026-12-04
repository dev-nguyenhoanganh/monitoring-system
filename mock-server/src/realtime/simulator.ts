import type { AndonAlert, AndonAlertType, AndonSeverity, Machine, MachineStatus, MachineTelemetry } from '@factory-pulse/contracts';
import type { EventBus } from '../domain/events';
import type { Store } from '../domain/store';
import { clamp, newId, nowIso, round } from '../util';

/** Xác suất đổi trạng thái mỗi tick, theo trạng thái hiện tại. */
const STATUS_CHANGE: Record<MachineStatus, Array<[MachineStatus, number]>> = {
  RUNNING: [['IDLE', 0.006], ['STOPPED', 0.003], ['OFFLINE', 0.0008]],
  IDLE: [['RUNNING', 0.05], ['MAINTENANCE', 0.002]],
  STOPPED: [['RUNNING', 0.02], ['MAINTENANCE', 0.005]],
  MAINTENANCE: [['IDLE', 0.01]],
  OFFLINE: [['IDLE', 0.015]],
};

const TEMP_HIGH = 85;

/**
 * Giả lập thiết bị: mỗi tick sinh telemetry cho các máy (trừ OFFLINE),
 * thỉnh thoảng đổi trạng thái và tạo Andon alert. Phase 5 thay bằng MQTT simulator + backend thật.
 */
export class TelemetrySimulator {
  private timer: NodeJS.Timeout | null = null;
  private alertSeq: number;

  constructor(
    private readonly store: Store,
    private readonly bus: EventBus,
    private readonly intervalMs: number,
  ) {
    this.alertSeq = store.alerts.size;
  }

  start(): void {
    this.timer = setInterval(() => this.tick(), this.intervalMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
  }

  tick(): void {
    for (const machine of this.store.machines.values()) this.step(machine);
  }

  private step(machine: Machine): void {
    const previousStatus = machine.status;
    const nextStatus = this.nextStatus(previousStatus);
    if (nextStatus === 'OFFLINE') {
      if (previousStatus !== 'OFFLINE') this.changeStatus(machine, previousStatus, 'OFFLINE', machine.latestTelemetry?.sequence ?? 0);
      return;
    }

    const prev = machine.latestTelemetry;
    const running = nextStatus === 'RUNNING';
    const speed = running ? Math.round(clamp((prev?.speed || 1200) + (Math.random() - 0.5) * 80, 800, 1600)) : 0;
    const produced = running ? Math.max(0, Math.round((speed / 3600) * (this.intervalMs / 1000) + (Math.random() - 0.3))) : 0;
    const defects = produced > 0 && Math.random() < 0.02 ? 1 : 0;
    const targetTemp = running ? 68 : 40;
    const spike = running && Math.random() < 0.0015 ? 20 : 0;
    const temperature = round(clamp((prev?.temperature ?? 50) + (targetTemp - (prev?.temperature ?? 50)) * 0.05 + (Math.random() - 0.5) + spike, 20, 110));

    const telemetry: MachineTelemetry = {
      eventId: newId(),
      factoryId: machine.factoryId,
      machineId: machine.id,
      timestamp: nowIso(),
      sequence: (prev?.sequence ?? 0) + 1,
      status: nextStatus,
      temperature,
      speed,
      productionCount: (prev?.productionCount ?? 0) + produced,
      defectCount: (prev?.defectCount ?? 0) + defects,
    };
    machine.latestTelemetry = telemetry;
    machine.updatedAt = telemetry.timestamp;
    this.store.appendTelemetry(telemetry);

    if (produced > 0 && machine.currentJobId) {
      const job = this.store.jobs.get(machine.currentJobId);
      if (job?.status === 'RUNNING') job.actualQuantity += produced;
    }

    this.bus.publish('MACHINE_TELEMETRY_UPDATED', telemetry, [`factory:${machine.factoryId}`, `machine:${machine.id}`]);
    if (nextStatus !== previousStatus) this.changeStatus(machine, previousStatus, nextStatus, telemetry.sequence);
    if (temperature >= TEMP_HIGH) this.raise(machine, 'TEMPERATURE_HIGH', 'CRITICAL', `${machine.code} nhiệt độ ${temperature}°C`);
  }

  private nextStatus(current: MachineStatus): MachineStatus {
    let r = Math.random();
    for (const [status, p] of STATUS_CHANGE[current]) {
      if ((r -= p) < 0) return status;
    }
    return current;
  }

  private changeStatus(machine: Machine, previousStatus: MachineStatus, status: MachineStatus, sequence: number): void {
    const at = nowIso();
    machine.status = status;
    machine.updatedAt = at;
    this.store.recordStatusChange(machine.id, status, at);
    this.bus.publish(
      'MACHINE_STATUS_CHANGED',
      { machineId: machine.id, factoryId: machine.factoryId, previousStatus, status, sequence, changedAt: at },
      [`factory:${machine.factoryId}`, `machine:${machine.id}`],
    );
    if (status === 'STOPPED') this.raise(machine, 'MACHINE_STOPPED', 'WARNING', `${machine.code} đã dừng`);
    if (status === 'OFFLINE') this.raise(machine, 'MACHINE_OFFLINE', 'CRITICAL', `${machine.code} mất tín hiệu`);
  }

  private raise(machine: Machine, type: AndonAlertType, severity: AndonSeverity, message: string): void {
    if (this.store.hasOpenAlert(machine.id, type)) return;
    this.alertSeq++;
    const alert: AndonAlert = {
      id: `ALR-${String(this.alertSeq).padStart(4, '0')}`,
      factoryId: machine.factoryId,
      machineId: machine.id,
      type,
      severity,
      status: 'OPEN',
      message,
      createdAt: nowIso(),
      acknowledgedAt: null,
      acknowledgedBy: null,
      resolvedAt: null,
      resolvedBy: null,
      resolutionNote: null,
    };
    this.store.alerts.set(alert.id, alert);
    this.bus.publish('ANDON_ALERT_CREATED', { ...alert }, [`factory:${machine.factoryId}`, `machine:${machine.id}`]);
  }
}
