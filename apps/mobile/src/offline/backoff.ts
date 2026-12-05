/**
 * Exponential backoff có jitter cho retry sync: 2s, 4s, 8s ... tối đa 60s, ±20%.
 * Jitter tránh việc nhiều PDA cùng có mạng lại một lúc rồi gửi dồn vào server cùng nhịp.
 */
export function backoffMs(attempt: number, { baseMs = 2000, maxMs = 60_000, random = Math.random } = {}): number {
  const exp = Math.min(maxMs, baseMs * 2 ** Math.max(0, attempt - 1));
  return Math.round(exp * (0.8 + random() * 0.4));
}
