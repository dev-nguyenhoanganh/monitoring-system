export interface BackoffOptions {
  /** Trần của lần thử đầu tiên (attempt = 0). */
  baseMs: number;
  /** Trần tối đa, không bao giờ chờ lâu hơn. */
  maxMs: number;
}

export const DEFAULT_BACKOFF: BackoffOptions = { baseMs: 1_000, maxMs: 30_000 };

/** Trần của khoảng chờ cho lần thử thứ `attempt` (0, 1, 2…): base · 2^attempt, không vượt maxMs. */
export function backoffCeiling(attempt: number, { baseMs, maxMs }: BackoffOptions = DEFAULT_BACKOFF): number {
  // Giới hạn số mũ để 2 ** attempt không thành Infinity khi mất kết nối rất lâu.
  const exp = Math.min(Math.max(0, Math.floor(attempt)), 30);
  return Math.min(maxMs, baseMs * 2 ** exp);
}

/**
 * Exponential backoff với "full jitter" (AWS Architecture Blog): chọn ngẫu nhiên trong [0, ceiling].
 * Jitter đầy đủ giúp hàng trăm client mất kết nối cùng lúc (server restart) không reconnect dồn cùng một thời điểm.
 */
export function computeBackoff(attempt: number, options: BackoffOptions = DEFAULT_BACKOFF, random: () => number = Math.random): number {
  const r = Math.min(1, Math.max(0, random()));
  return Math.round(r * backoffCeiling(attempt, options));
}
