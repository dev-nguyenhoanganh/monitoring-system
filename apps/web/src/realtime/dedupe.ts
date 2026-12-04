import type { ServerEventMessage } from './types';

/**
 * Tập id đã thấy gần đây, giới hạn kích thước (LRU theo thứ tự chèn).
 * Server có thể gửi trùng một message (chaos `duplicateRate`) → bỏ message có id đã xử lý.
 */
export class RecentIds {
  private readonly ids = new Set<string>();

  constructor(private readonly capacity = 2_000) {}

  /** true nếu id mới (và ghi nhớ nó); false nếu đã thấy. */
  add(id: string): boolean {
    if (this.ids.has(id)) {
      // Làm mới vị trí để id hay bị gửi trùng không bị đẩy ra sớm.
      this.ids.delete(id);
      this.ids.add(id);
      return false;
    }
    this.ids.add(id);
    if (this.ids.size > this.capacity) {
      const oldest = this.ids.values().next().value;
      if (oldest !== undefined) this.ids.delete(oldest);
    }
    return true;
  }

  has(id: string): boolean {
    return this.ids.has(id);
  }

  get size(): number {
    return this.ids.size;
  }

  clear(): void {
    this.ids.clear();
  }
}

/**
 * Quy tắc so sequence dùng chung cho client và store.
 * - Telemetry: sequence phải lớn hơn hẳn sequence hiện tại (bằng = bản tin đã áp dụng).
 * - Status change: mang sequence của telemetry gây ra nó → chấp nhận khi >= sequence hiện tại.
 */
export function isFreshSequence(kind: 'telemetry' | 'status', incoming: number, current: number | undefined): boolean {
  if (current === undefined) return true;
  return kind === 'telemetry' ? incoming > current : incoming >= current;
}

/** Bỏ telemetry/status có `sequence` cũ hơn bản tin đã nhận của cùng máy (message đến sai thứ tự). */
export class SequenceGuard {
  private readonly latest = new Map<string, number>();

  accept(msg: ServerEventMessage): boolean {
    let kind: 'telemetry' | 'status';
    if (msg.type === 'MACHINE_TELEMETRY_UPDATED') kind = 'telemetry';
    else if (msg.type === 'MACHINE_STATUS_CHANGED') kind = 'status';
    else return true;
    const { machineId, sequence } = msg.payload;
    if (!isFreshSequence(kind, sequence, this.latest.get(machineId))) return false;
    this.latest.set(machineId, Math.max(sequence, this.latest.get(machineId) ?? sequence));
    return true;
  }

  /** Gọi khi có kết nối mới: server có thể đã restart và đếm lại sequence từ đầu. */
  reset(): void {
    this.latest.clear();
  }
}
