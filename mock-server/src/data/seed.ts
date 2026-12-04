import type { AndonAlert, Job, Machine, MachineStatus } from '@factory-pulse/contracts';
import { hashPassword } from '../auth/password';
import type { Store } from '../domain/store';
import { createRng, pick, round } from '../util';

export const DEMO_PASSWORD = 'password';

const MACHINE_TYPES = ['CNC', 'Injection Molding', 'Press', 'Packaging', 'Assembly Robot'] as const;
const PRODUCTS = ['PRD-A100', 'PRD-B200', 'PRD-C300', 'PRD-D400'] as const;

/**
 * Seed dữ liệu deterministic: cùng SEED → cùng 50 máy, cùng Job, cùng cảnh báo.
 * Giờ hiện tại vẫn là giờ thật, nên timeline bắt đầu từ lúc server khởi động.
 */
export function seedStore(store: Store, options: { seed: number; machineCount: number }): void {
  const rand = createRng(options.seed);
  const factoryId = store.factories[0]!.id;
  const now = Date.now();
  const iso = (offsetMs: number) => new Date(now + offsetMs).toISOString();

  for (let i = 1; i <= 3; i++) {
    const id = `LINE-${String(i).padStart(2, '0')}`;
    store.lines.set(id, { id, factoryId, name: `Line ${i}` });
  }
  const lineIds = [...store.lines.keys()];

  const statusWeights: Array<[MachineStatus, number]> = [
    ['RUNNING', 0.65],
    ['IDLE', 0.15],
    ['STOPPED', 0.08],
    ['MAINTENANCE', 0.06],
    ['OFFLINE', 0.06],
  ];
  const pickStatus = (): MachineStatus => {
    let r = rand();
    for (const [status, weight] of statusWeights) {
      if ((r -= weight) <= 0) return status;
    }
    return 'RUNNING';
  };

  for (let i = 1; i <= options.machineCount; i++) {
    const id = `MCH-${String(i).padStart(3, '0')}`;
    const lineId = lineIds[(i - 1) % lineIds.length]!;
    const status = pickStatus();
    const updatedAt = iso(-Math.floor(rand() * 60_000));
    const machine: Machine = {
      id,
      code: id,
      name: `${pick(MACHINE_TYPES, rand)} #${i}`,
      factoryId,
      lineId,
      location: `Zone ${String.fromCharCode(65 + ((i - 1) % 5))}-${Math.ceil(i / 5)}`,
      type: pick(MACHINE_TYPES, rand),
      status,
      currentJobId: null,
      latestTelemetry: null,
      updatedAt,
    };
    machine.latestTelemetry =
      status === 'OFFLINE'
        ? null
        : {
            eventId: `seed-${id}`,
            factoryId,
            machineId: id,
            timestamp: updatedAt,
            sequence: 1,
            status,
            temperature: round(55 + rand() * 15),
            speed: status === 'RUNNING' ? Math.round(900 + rand() * 600) : 0,
            productionCount: Math.floor(rand() * 2000),
            defectCount: Math.floor(rand() * 30),
          };
    store.machines.set(id, machine);
    store.recordStatusChange(id, status, updatedAt);
    if (machine.latestTelemetry) store.appendTelemetry(machine.latestTelemetry);
  }

  const machineIds = [...store.machines.keys()];
  const seedUser = (
    id: string,
    username: string,
    displayName: string,
    roles: Array<'ADMIN' | 'SUPERVISOR' | 'OPERATOR'>,
    assignedMachineIds?: string[],
  ) => {
    store.users.set(id, {
      id,
      username,
      displayName,
      passwordHash: hashPassword(DEMO_PASSWORD),
      roles,
      factoryIds: [factoryId],
      ...(assignedMachineIds ? { assignedMachineIds } : {}),
    });
  };
  seedUser('USER-001', 'admin', 'Quản trị viên', ['ADMIN']);
  seedUser('USER-002', 'supervisor', 'Trưởng ca', ['SUPERVISOR']);
  seedUser('USER-003', 'operator', 'Công nhân vận hành', ['OPERATOR'], machineIds.slice(0, 10));

  store.downtimeReasons.push(
    { code: 'MATERIAL_SHORTAGE', label: 'Thiếu nguyên liệu' },
    { code: 'MACHINE_FAILURE', label: 'Hỏng máy' },
    { code: 'CHANGEOVER', label: 'Chuyển đổi sản phẩm' },
    { code: 'QUALITY_CHECK', label: 'Kiểm tra chất lượng' },
    { code: 'BREAK', label: 'Nghỉ giữa ca' },
    { code: 'OTHER', label: 'Khác' },
  );

  // 30 Job: các máy đầu (của operator) có đủ trạng thái để test flow mobile.
  for (let i = 1; i <= 30; i++) {
    const machineId = machineIds[(i - 1) % machineIds.length]!;
    const machine = store.machines.get(machineId)!;
    const id = `JOB-${String(i).padStart(3, '0')}`;
    const planned = 500 + Math.floor(rand() * 10) * 100;
    let status: Job['status'] = 'PENDING';
    if (i > 10 && i <= 16 && machine.status === 'RUNNING' && machine.currentJobId === null) status = 'RUNNING';
    else if (i > 16 && i <= 20) status = 'COMPLETED';
    const job: Job = {
      id,
      code: id,
      machineId,
      operatorId: status === 'PENDING' ? null : 'USER-003',
      productCode: pick(PRODUCTS, rand),
      plannedQuantity: planned,
      actualQuantity: status === 'COMPLETED' ? planned : status === 'RUNNING' ? Math.floor(planned * rand()) : 0,
      status,
      startTime: status === 'PENDING' ? null : iso(-3_600_000 - Math.floor(rand() * 3_600_000)),
      endTime: status === 'COMPLETED' ? iso(-Math.floor(rand() * 1_800_000)) : null,
      pauseReasonCode: null,
      updatedAt: iso(-Math.floor(rand() * 600_000)),
    };
    store.jobs.set(id, job);
    if (status === 'RUNNING') machine.currentJobId = id;
  }

  let alertNo = 0;
  for (const machine of store.machines.values()) {
    if (machine.status !== 'STOPPED' && machine.status !== 'OFFLINE') continue;
    alertNo++;
    const alert: AndonAlert = {
      id: `ALR-${String(alertNo).padStart(4, '0')}`,
      factoryId,
      machineId: machine.id,
      type: machine.status === 'STOPPED' ? 'MACHINE_STOPPED' : 'MACHINE_OFFLINE',
      severity: machine.status === 'STOPPED' ? 'WARNING' : 'CRITICAL',
      status: 'OPEN',
      message: machine.status === 'STOPPED' ? `${machine.code} đã dừng` : `${machine.code} mất tín hiệu`,
      createdAt: machine.updatedAt,
      acknowledgedAt: null,
      acknowledgedBy: null,
      resolvedAt: null,
      resolvedBy: null,
      resolutionNote: null,
    };
    store.alerts.set(alert.id, alert);
  }
}
