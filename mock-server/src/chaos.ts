import { config } from './config';

/**
 * Cấu hình "chaos" đổi được lúc runtime qua GET/PATCH /__chaos.
 * Mục tiêu: buộc frontend xử lý mạng chậm, lỗi, token hết hạn, message trùng/sai thứ tự.
 */
export interface ChaosConfig {
  enabled: boolean;
  rest: {
    minLatencyMs: number;
    maxLatencyMs: number;
    /** Tỉ lệ 0..1 request trả 500. */
    errorRate: number;
  };
  ws: {
    /** Tỉ lệ message được gửi 2 lần với cùng `id`. */
    duplicateRate: number;
    /** Tỉ lệ message bị giữ lại rồi gửi trễ (sau message mới hơn). */
    outOfOrderRate: number;
    outOfOrderDelayMs: number;
    /** Mỗi N giây chọn ngẫu nhiên 1 client để "làm hỏng" kết nối. 0 = tắt. */
    disconnectEverySec: number;
    /** close: đóng TCP; silent: giữ socket nhưng ngừng gửi mọi thứ, kể cả heartbeat ("chết im"). */
    disconnectMode: 'close' | 'silent';
  };
  sync: {
    /** Tỉ lệ event bị trả FAILED (retryable) để test retry. */
    failRate: number;
  };
}

const presetOn: ChaosConfig = {
  enabled: true,
  rest: { minLatencyMs: 100, maxLatencyMs: 1500, errorRate: 0.05 },
  ws: {
    duplicateRate: 0.05,
    outOfOrderRate: 0.05,
    outOfOrderDelayMs: 2500,
    disconnectEverySec: 45,
    disconnectMode: 'close',
  },
  sync: { failRate: 0.1 },
};

const presetOff: ChaosConfig = {
  enabled: false,
  rest: { minLatencyMs: 0, maxLatencyMs: 0, errorRate: 0 },
  ws: { duplicateRate: 0, outOfOrderRate: 0, outOfOrderDelayMs: 2500, disconnectEverySec: 0, disconnectMode: 'close' },
  sync: { failRate: 0 },
};

let current: ChaosConfig = structuredClone(config.chaosOnStart ? presetOn : presetOff);

export const getChaos = (): ChaosConfig => current;

export function setChaosPreset(preset: 'on' | 'off'): ChaosConfig {
  current = structuredClone(preset === 'on' ? presetOn : presetOff);
  return current;
}

/** Merge nông theo từng nhóm, ví dụ PATCH { "ws": { "duplicateRate": 0.5 } }. */
export function patchChaos(patch: Partial<{ [K in keyof ChaosConfig]: Partial<ChaosConfig[K]> | ChaosConfig[K] }>): ChaosConfig {
  const next = structuredClone(current);
  if (typeof patch.enabled === 'boolean') next.enabled = patch.enabled;
  if (patch.rest && typeof patch.rest === 'object') Object.assign(next.rest, patch.rest);
  if (patch.ws && typeof patch.ws === 'object') Object.assign(next.ws, patch.ws);
  if (patch.sync && typeof patch.sync === 'object') Object.assign(next.sync, patch.sync);
  current = next;
  return current;
}

/** true với xác suất `rate` khi chaos đang bật. */
export const roll = (rate: number): boolean => current.enabled && rate > 0 && Math.random() < rate;
