import type { AccessTokenClaims } from '@factory-pulse/contracts';
import { base64urlDecode, base64urlEncode, hmacSha256 } from '#crypto';

/**
 * JWT HS256 tối giản, đủ cho mock. Backend thật (Phase 5) dùng thư viện (jjwt).
 * Frontend có thể decode payload để đọc `exp`, nhưng KHÔNG được tin nó thay cho server.
 * Đồng bộ (không async) để router kiểm tra token ngay; `#crypto` có bản Node và bản trình duyệt.
 */
const HEADER = base64urlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));

export function signJwt(claims: AccessTokenClaims, secret: string): string {
  const body = base64urlEncode(JSON.stringify(claims));
  return `${HEADER}.${body}.${hmacSha256(secret, `${HEADER}.${body}`)}`;
}

export type VerifyResult =
  | { ok: true; claims: AccessTokenClaims }
  | { ok: false; reason: 'MALFORMED' | 'BAD_SIGNATURE' | 'EXPIRED' };

export function verifyJwt(token: string, secret: string, nowSec = Math.floor(Date.now() / 1000)): VerifyResult {
  const parts = token.split('.');
  if (parts.length !== 3) return { ok: false, reason: 'MALFORMED' };
  const [header, body, signature] = parts as [string, string, string];
  if (!constantTimeEqual(signature, hmacSha256(secret, `${header}.${body}`))) return { ok: false, reason: 'BAD_SIGNATURE' };
  let claims: AccessTokenClaims;
  try {
    claims = JSON.parse(base64urlDecode(body)) as AccessTokenClaims;
  } catch {
    return { ok: false, reason: 'MALFORMED' };
  }
  if (typeof claims.exp !== 'number' || claims.exp <= nowSec) return { ok: false, reason: 'EXPIRED' };
  return { ok: true, claims };
}

/** So sánh không dừng sớm ở ký tự khác đầu tiên → không lộ chữ ký đúng qua thời gian phản hồi (timing attack). */
function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
