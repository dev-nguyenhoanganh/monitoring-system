import { createHmac, timingSafeEqual } from 'node:crypto';
import type { AccessTokenClaims } from '@factory-pulse/contracts';

/**
 * JWT HS256 tối giản, đủ cho mock. Backend thật (Phase 5) dùng thư viện (jjwt).
 * Frontend có thể decode payload để đọc `exp`, nhưng KHÔNG được tin nó thay cho server.
 */
const b64url = (input: Buffer | string): string => Buffer.from(input).toString('base64url');

const HEADER = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));

export function signJwt(claims: AccessTokenClaims, secret: string): string {
  const body = b64url(JSON.stringify(claims));
  const signature = createHmac('sha256', secret).update(`${HEADER}.${body}`).digest('base64url');
  return `${HEADER}.${body}.${signature}`;
}

export type VerifyResult =
  | { ok: true; claims: AccessTokenClaims }
  | { ok: false; reason: 'MALFORMED' | 'BAD_SIGNATURE' | 'EXPIRED' };

export function verifyJwt(token: string, secret: string, nowSec = Math.floor(Date.now() / 1000)): VerifyResult {
  const parts = token.split('.');
  if (parts.length !== 3) return { ok: false, reason: 'MALFORMED' };
  const [header, body, signature] = parts as [string, string, string];
  const expected = createHmac('sha256', secret).update(`${header}.${body}`).digest();
  const actual = Buffer.from(signature, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return { ok: false, reason: 'BAD_SIGNATURE' };
  }
  let claims: AccessTokenClaims;
  try {
    claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as AccessTokenClaims;
  } catch {
    return { ok: false, reason: 'MALFORMED' };
  }
  if (typeof claims.exp !== 'number' || claims.exp <= nowSec) return { ok: false, reason: 'EXPIRED' };
  return { ok: true, claims };
}
