// Dữ liệu mẫu cho unit test (không dùng trong app).
import type { MachineStatus } from '@factory-pulse/contracts';
import type { ServerEventMessage } from './types';

export const telemetry = (machineId: string, sequence: number, id = `t-${machineId}-${sequence}`): ServerEventMessage => ({
  type: 'MACHINE_TELEMETRY_UPDATED',
  id,
  ts: '2026-12-04T00:00:00Z',
  payload: {
    eventId: id,
    factoryId: 'FAC-001',
    machineId,
    timestamp: '2026-12-04T00:00:00Z',
    sequence,
    status: 'RUNNING',
    temperature: 60,
    speed: 1200,
    productionCount: sequence * 10,
    defectCount: 0,
  },
});

export const status = (machineId: string, sequence: number, s: MachineStatus = 'STOPPED'): ServerEventMessage => ({
  type: 'MACHINE_STATUS_CHANGED',
  id: `s-${machineId}-${sequence}`,
  ts: '2026-12-04T00:00:00Z',
  payload: { machineId, factoryId: 'FAC-001', previousStatus: 'RUNNING', status: s, sequence, changedAt: '2026-12-04T00:00:00Z' },
});
