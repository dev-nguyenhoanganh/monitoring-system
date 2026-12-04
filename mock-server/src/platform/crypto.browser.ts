/**
 * Bản trình duyệt của `crypto.ts` (cùng API), dùng cho bản demo chạy mock ngay trong tab.
 *
 * - Web Crypto (`crypto.subtle`) chỉ có HMAC dạng async, trong khi router kiểm tra token đồng bộ
 *   → tự cài SHA-256/HMAC bằng JS thuần (ngắn, đủ cho demo; có test so với `node:crypto`).
 * - Không dùng `crypto.randomUUID()` vì nó chỉ có trong secure context (https/localhost);
 *   `crypto.getRandomValues()` thì có ở mọi nơi.
 * - Password: bản demo công khai password mẫu nên chỉ "hash" giả. KHÔNG dùng cách này cho hệ thống thật.
 */

const randomBytes = (n: number): Uint8Array => crypto.getRandomValues(new Uint8Array(n));

export function randomId(): string {
  const b = randomBytes(16);
  b[6] = (b[6]! & 0x0f) | 0x40; // version 4
  b[8] = (b[8]! & 0x3f) | 0x80; // variant RFC 4122
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const bytesToBase64url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const randomToken = (bytes: number): string => bytesToBase64url(randomBytes(bytes));

export const base64urlEncode = (text: string): string => bytesToBase64url(new TextEncoder().encode(text));

export function base64urlDecode(input: string): string {
  const binary = atob(input.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

// ---------- SHA-256 (FIPS 180-4) ----------

// Hằng số = 32 bit đầu phần thập phân của căn bậc 2 (H0) / bậc 3 (K) của các số nguyên tố đầu tiên.
const PRIMES = [...Array(312).keys()].filter((n) => n > 1 && [...Array(n).keys()].slice(2).every((d) => n % d !== 0));
const frac32 = (x: number) => ((x - Math.floor(x)) * 2 ** 32) >>> 0;
const H0 = PRIMES.slice(0, 8).map((p) => frac32(Math.sqrt(p)));
const K = PRIMES.slice(0, 64).map((p) => frac32(Math.cbrt(p)));

const rotateRight = (x: number, n: number) => (x >>> n) | (x << (32 - n));

function sha256(data: Uint8Array): Uint8Array {
  // Padding: thêm bit 1, các bit 0, rồi độ dài (bit) 64-bit big-endian → bội số của 64 byte.
  const padded = new Uint8Array(Math.ceil((data.length + 9) / 64) * 64);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(data.length / 2 ** 29));
  view.setUint32(padded.length - 4, (data.length * 8) >>> 0);

  const h = [...H0];
  const w = new Array<number>(64);
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4);
    for (let i = 16; i < 64; i++) {
      const w15 = w[i - 15]!;
      const w2 = w[i - 2]!;
      const s0 = rotateRight(w15, 7) ^ rotateRight(w15, 18) ^ (w15 >>> 3);
      const s1 = rotateRight(w2, 17) ^ rotateRight(w2, 19) ^ (w2 >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) | 0;
    }
    let [a, b, c, d, e, f, g, hh] = h as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25)) + ((e & f) ^ (~e & g)) + K[i]! + w[i]!) | 0;
      const t2 = ((rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      [hh, g, f, e, d, c, b, a] = [g, f, e, (d + t1) | 0, c, b, a, (t1 + t2) | 0];
    }
    [a, b, c, d, e, f, g, hh].forEach((v, i) => (h[i] = (h[i]! + v) | 0));
  }
  const out = new DataView(new ArrayBuffer(32));
  h.forEach((v, i) => out.setUint32(i * 4, v >>> 0));
  return new Uint8Array(out.buffer);
}

export function hmacSha256(secret: string, data: string): string {
  const encoder = new TextEncoder();
  let key: Uint8Array = encoder.encode(secret);
  if (key.length > 64) key = sha256(key);
  const block = new Uint8Array(64);
  block.set(key);
  const pad = (byte: number, rest: Uint8Array) => {
    const out = new Uint8Array(64 + rest.length);
    block.forEach((k, i) => (out[i] = k ^ byte));
    out.set(rest, 64);
    return out;
  };
  const inner = sha256(pad(0x36, encoder.encode(data)));
  return bytesToBase64url(sha256(pad(0x5c, inner)));
}

// ---------- password (chỉ cho demo) ----------

export const hashPassword = (password: string): string => `demo$${password}`;
export const verifyPassword = (password: string, stored: string): boolean => stored === `demo$${password}`;
