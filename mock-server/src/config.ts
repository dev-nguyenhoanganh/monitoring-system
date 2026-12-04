const num = (name: string, fallback: number): number => {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`Env ${name} phải là số, nhận được "${raw}"`);
  return value;
};

/** `--chaos` (chạy được cả trên PowerShell, không cần set env) = CHAOS=on + TOKEN_TTL_SEC=60. */
const chaosFlag = process.argv.includes('--chaos');

export const config = {
  port: num('PORT', 4000),
  host: process.env.HOST ?? '0.0.0.0',
  /** Secret chỉ dùng cho mock, KHÔNG dùng cho môi trường thật. */
  jwtSecret: process.env.JWT_SECRET ?? 'factory-pulse-mock-secret',
  accessTokenTtlSec: num('TOKEN_TTL_SEC', chaosFlag ? 60 : 15 * 60),
  refreshTokenTtlSec: num('REFRESH_TTL_SEC', 7 * 24 * 60 * 60),
  machineCount: num('MACHINE_COUNT', 50),
  telemetryIntervalMs: num('TELEMETRY_INTERVAL_MS', 1000),
  heartbeatIntervalMs: num('HEARTBEAT_INTERVAL_MS', 15_000),
  seed: num('SEED', 42),
  chaosOnStart: chaosFlag || process.env.CHAOS === 'on',
  /** Tắt log request khi chạy test. */
  logRequests: !process.env.VITEST && process.env.LOG_REQUESTS !== 'off',
} as const;
