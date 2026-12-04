import { randomUUID } from 'node:crypto';

export const nowIso = (): string => new Date().toISOString();
export const newId = (): string => randomUUID();

/** PRNG có seed (mulberry32) để seed data lặp lại được giữa các lần chạy. */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));
export const round = (v: number, digits = 1): number => Math.round(v * 10 ** digits) / 10 ** digits;

export function pick<T>(items: readonly T[], rand: () => number = Math.random): T {
  const item = items[Math.floor(rand() * items.length)];
  if (item === undefined) throw new Error('pick() trên mảng rỗng');
  return item;
}

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Hash chuỗi → số ổn định, dùng sinh số liệu mô phỏng deterministic. */
export function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
