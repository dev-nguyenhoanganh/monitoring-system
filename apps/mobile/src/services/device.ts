import { readJson, writeJson } from '@/utils/storage';
import { uuid } from '@/utils/id';

const KEY = 'fp.deviceId';

/** Định danh thiết bị (FR-01), sinh một lần và giữ trong storage. Gửi qua header `X-Device-Id`. */
export function getDeviceId(): string {
  const existing = readJson<string>(KEY);
  if (existing) return existing;
  const id = `MOB-${uuid()}`;
  writeJson(KEY, id);
  return id;
}
