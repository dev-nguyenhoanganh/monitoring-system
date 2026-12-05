import type { WsChannel } from '@factory-pulse/contracts';
import type { ServerEventMessage } from './types';

/**
 * Envelope không mang tên kênh → client suy ra message thuộc kênh nào từ type + payload,
 * khớp với cách mock-server/backend publish (xem mock-server/src/realtime, domain/job-service).
 */
export function messageMatchesChannel(msg: ServerEventMessage, channel: WsChannel): boolean {
  if (channel === 'jobs') return msg.type === 'JOB_STATUS_CHANGED' || msg.type === 'SYNC_COMPLETED';
  const sep = channel.indexOf(':');
  const kind = channel.slice(0, sep);
  const id = channel.slice(sep + 1);
  const payload = msg.payload as { machineId?: unknown; factoryId?: unknown };
  if (kind === 'machine') return payload.machineId === id;
  if (kind === 'factory') return msg.type !== 'JOB_STATUS_CHANGED' && msg.type !== 'SYNC_COMPLETED' && payload.factoryId === id;
  return false;
}
