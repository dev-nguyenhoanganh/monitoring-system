import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';

/**
 * Mọi thứ phụ thuộc `node:crypto` của mock-server nằm ở đây.
 *
 * Code còn lại import qua `#crypto` (field `imports` trong package.json):
 * - Node (tsx, vitest) dùng file này.
 * - Bundler cho trình duyệt (Vite, bản demo của apps/web) chọn `crypto.browser.ts` nhờ điều kiện `browser`.
 * Hai file phải export cùng API.
 */

export const randomId = (): string => randomUUID();

/** Chuỗi ngẫu nhiên dạng base64url, dùng làm refresh token. */
export const randomToken = (bytes: number): string => randomBytes(bytes).toString('base64url');

export const base64urlEncode = (text: string): string => Buffer.from(text, 'utf8').toString('base64url');
export const base64urlDecode = (input: string): string => Buffer.from(input, 'base64url').toString('utf8');

/** HMAC-SHA256, kết quả base64url (chữ ký JWT HS256). */
export const hmacSha256 = (secret: string, data: string): string => createHmac('sha256', secret).update(data).digest('base64url');

/** SRS 8.3: password phải được hash. Mock dùng scrypt có sẵn trong Node. */
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 32);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, saltHex, hashHex] = stored.split('$');
  if (scheme !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return timingSafeEqual(actual, expected);
}
