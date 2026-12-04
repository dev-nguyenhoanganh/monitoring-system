import { readJson, writeJson } from '@/utils/storage';

const KEY = 'fp.deviceId';

function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  // Fallback cho context không phải HTTPS/localhost (randomUUID chỉ có ở secure context).
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Định danh thiết bị (FR-01 Device identification), sinh một lần và giữ trong localStorage. */
export function getDeviceId(): string {
  const existing = readJson<string>(KEY);
  if (existing) return existing;
  const id = `WEB-${uuid()}`;
  writeJson(KEY, id);
  return id;
}
