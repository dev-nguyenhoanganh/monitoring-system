/**
 * Chống quét trùng (FR-07 "Prevent duplicate scan submission"):
 * - Cùng một mã trong `windowMs` → bỏ qua (máy quét cứng hay bắn 2 lần, camera đọc liên tục).
 * - Đang xử lý một lần quét (gọi API, điều hướng) → bỏ qua mọi lần quét khác.
 * Thuần TS, nhận `now` từ ngoài để test không phụ thuộc đồng hồ thật.
 */
export class ScanGate {
  private lastCode: string | null = null;
  private lastAt = Number.NEGATIVE_INFINITY;
  private busy = false;

  constructor(private readonly windowMs = 2000) {}

  /** true nếu lần quét được chấp nhận; gọi `done()` khi xử lý xong. */
  tryAccept(code: string, now: number): boolean {
    if (this.busy) return false;
    if (code === this.lastCode && now - this.lastAt < this.windowMs) return false;
    this.lastCode = code;
    this.lastAt = now;
    this.busy = true;
    return true;
  }

  done(): void {
    this.busy = false;
  }
}
