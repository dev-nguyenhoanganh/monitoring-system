import type {
  AndonAlert,
  DowntimeReason,
  Job,
  JobEvent,
  Machine,
  MachineTelemetry,
  MachineTimelineSegment,
  ProductionLine,
  Role,
} from '@factory-pulse/contracts';

export interface UserRecord {
  id: string;
  username: string;
  displayName: string;
  passwordHash: string;
  roles: Role[];
  factoryIds: string[];
  assignedMachineIds?: string[];
}

export interface RefreshTokenRecord {
  token: string;
  userId: string;
  deviceId?: string;
  expiresAt: number;
}

/** Lưu trạng thái stream sync theo (deviceId, jobId). */
export interface SyncStreamState {
  lastSequence: number;
}

export interface DeviceSyncState {
  lastSyncedAt: string | null;
  processedEventCount: number;
}

const TELEMETRY_HISTORY_LIMIT = 3600;

/**
 * "Database" trong bộ nhớ. Restart server = reset dữ liệu (đúng ý đồ của mock).
 * Mọi thay đổi đi qua các service trong `domain/`, route chỉ đọc/ghi qua đây.
 */
export class Store {
  readonly factories = [{ id: 'FAC-001', name: 'Nhà máy Bình Dương' }];
  readonly lines = new Map<string, ProductionLine>();
  readonly users = new Map<string, UserRecord>();
  readonly machines = new Map<string, Machine>();
  readonly jobs = new Map<string, Job>();
  readonly alerts = new Map<string, AndonAlert>();
  readonly downtimeReasons: DowntimeReason[] = [];

  readonly refreshTokens = new Map<string, RefreshTokenRecord>();
  /** eventId → JobEvent: khoá idempotency dùng chung cho REST và sync. */
  readonly jobEvents = new Map<string, JobEvent>();
  readonly telemetry = new Map<string, MachineTelemetry[]>();
  readonly timelines = new Map<string, MachineTimelineSegment[]>();
  readonly syncStreams = new Map<string, SyncStreamState>();
  readonly deviceSync = new Map<string, DeviceSyncState>();

  findUserByUsername(username: string): UserRecord | undefined {
    for (const user of this.users.values()) if (user.username === username) return user;
    return undefined;
  }

  canAccessMachine(user: { roles: Role[]; factoryIds: string[]; sub?: string; id?: string }, machine: Machine): boolean {
    if (!user.factoryIds.includes(machine.factoryId)) return false;
    if (user.roles.includes('ADMIN') || user.roles.includes('SUPERVISOR')) return true;
    const record = this.users.get(user.sub ?? user.id ?? '');
    return record?.assignedMachineIds?.includes(machine.id) ?? false;
  }

  appendTelemetry(point: MachineTelemetry): void {
    const list = this.telemetry.get(point.machineId) ?? [];
    list.push(point);
    if (list.length > TELEMETRY_HISTORY_LIMIT) list.splice(0, list.length - TELEMETRY_HISTORY_LIMIT);
    this.telemetry.set(point.machineId, list);
  }

  /** Đóng segment hiện tại và mở segment mới khi status thay đổi. */
  recordStatusChange(machineId: string, status: Machine['status'], at: string): void {
    const segments = this.timelines.get(machineId) ?? [];
    const open = segments.at(-1);
    if (open && open.to === null) {
      if (open.status === status) return;
      open.to = at;
    }
    segments.push({ status, from: at, to: null });
    if (segments.length > 500) segments.splice(0, segments.length - 500);
    this.timelines.set(machineId, segments);
  }

  hasOpenAlert(machineId: string, type: AndonAlert['type']): boolean {
    for (const alert of this.alerts.values()) {
      if (alert.machineId === machineId && alert.type === type && alert.status !== 'RESOLVED') return true;
    }
    return false;
  }
}
