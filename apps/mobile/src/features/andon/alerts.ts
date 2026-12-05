import type { AndonAlert, AndonSeverity } from '@factory-pulse/contracts';

/**
 * CRITICAL phải phân biệt được KHÔNG chỉ bằng màu (ROADMAP bài UX 4: mù màu, ánh sáng xưởng):
 * ký hiệu riêng + chữ in hoa + viền dày. Màu chỉ là lớp thứ ba.
 */
export const SEVERITY_META: Record<AndonSeverity, { symbol: string; label: string; tone: string; rank: number }> = {
  CRITICAL: { symbol: '‼', label: 'NGHIÊM TRỌNG', tone: 'critical', rank: 0 },
  WARNING: { symbol: '⚠', label: 'Cảnh báo', tone: 'warning', rank: 1 },
  INFO: { symbol: 'ℹ', label: 'Thông tin', tone: 'info', rank: 2 },
};

export const ALERT_STATUS_LABEL: Record<AndonAlert['status'], string> = {
  OPEN: 'Chưa xử lý',
  ACKNOWLEDGED: 'Đã tiếp nhận',
  RESOLVED: 'Đã xử lý',
};

/** Operator chỉ cần thấy cảnh báo còn hiệu lực. */
export const isActive = (a: AndonAlert) => a.status !== 'RESOLVED';

/** Chưa xử lý lên đầu, trong đó nghiêm trọng trước; cùng nhóm thì mới nhất trước. */
export function sortAlerts(list: AndonAlert[]): AndonAlert[] {
  const open = (a: AndonAlert) => (a.status === 'OPEN' ? 0 : 1);
  return [...list].sort(
    (a, b) => open(a) - open(b) || SEVERITY_META[a.severity].rank - SEVERITY_META[b.severity].rank || b.createdAt.localeCompare(a.createdAt),
  );
}

export interface FeedSnapshot {
  alerts: AndonAlert[];
  /** Id cảnh báo mới chưa xem (badge). */
  unseen: string[];
}

/** Trạng thái chỉ đi một chiều OPEN → ACKNOWLEDGED → RESOLVED. */
const STATUS_RANK: Record<AndonAlert['status'], number> = { OPEN: 0, ACKNOWLEDGED: 1, RESOLVED: 2 };

export interface LoadOptions {
  /**
   * `true` khi snapshot đến sau reconnect: cảnh báo OPEN chưa từng thấy là cảnh báo lỡ lúc mất kết nối,
   * nên vẫn báo (banner / rung) như sự kiện realtime. Lần load đầu sau đăng nhập để `false` để không báo dồn.
   */
  notify?: boolean;
}

/**
 * Danh sách cảnh báo của Operator, TS thuần để test không cần Pinia/uni.
 * - `load`: snapshot REST (server đã lọc theo máy được giao). Cảnh báo OPEN chưa biết → chưa xem (badge).
 * - `apply`: sự kiện realtime; cảnh báo MỚI mới tính là chưa xem và gọi `onNew` (rung / banner).
 * - Máy không thuộc `machineIds` bị bỏ qua (phòng khi server gửi rộng hơn quyền). Không có danh sách máy
 *   thì không nhận gì (fail-closed): app chỉ dành cho Operator, mà Operator luôn có `assignedMachineIds`.
 * - Sự kiện/snapshot cũ đến muộn không được kéo trạng thái lùi (RESOLVED không quay lại OPEN).
 * - Giới hạn: snapshot lấy tối đa 100 cảnh báo; cảnh báo cũ hơn ngoài trang đầu sẽ rời feed ở lần resync.
 */
export class AlertFeed {
  private alerts = new Map<string, AndonAlert>();
  private unseen = new Set<string>();

  constructor(
    private machineIds: () => readonly string[] | undefined,
    private readonly onNew: (alert: AndonAlert) => void = () => undefined,
  ) {}

  private mine(alert: AndonAlert): boolean {
    return this.machineIds()?.includes(alert.machineId) ?? false;
  }

  /** Giữ bản có trạng thái "xa" hơn; trả về bản được giữ. */
  private merge(alert: AndonAlert): AndonAlert {
    const current = this.alerts.get(alert.id);
    const kept = current && STATUS_RANK[current.status] > STATUS_RANK[alert.status] ? current : alert;
    this.alerts.set(alert.id, kept);
    return kept;
  }

  load(list: AndonAlert[], options: LoadOptions = {}): void {
    const previous = this.alerts;
    this.alerts = new Map();
    for (const a of list.filter((x) => this.mine(x))) {
      const old = previous.get(a.id);
      if (old) this.alerts.set(a.id, old);
      const kept = this.merge(a);
      if (!old && kept.status === 'OPEN') {
        this.unseen.add(kept.id);
        if (options.notify) this.onNew(kept);
      }
    }
    for (const id of [...this.unseen]) if (!this.alerts.get(id) || !isActive(this.alerts.get(id)!)) this.unseen.delete(id);
  }

  apply(type: 'ANDON_ALERT_CREATED' | 'ANDON_ALERT_ACKNOWLEDGED' | 'ANDON_ALERT_RESOLVED', alert: AndonAlert): void {
    if (!this.mine(alert)) return;
    const known = this.alerts.has(alert.id);
    const kept = this.merge(alert);
    if (type === 'ANDON_ALERT_CREATED' && !known && kept.status === 'OPEN') {
      this.unseen.add(kept.id);
      this.onNew(kept);
    }
    if (!isActive(kept)) this.unseen.delete(kept.id);
  }

  markAllSeen(): void {
    this.unseen.clear();
  }

  /** Đăng xuất: xoá hết, lần đăng nhập sau bắt đầu lại từ đầu. */
  reset(): void {
    this.alerts.clear();
    this.unseen.clear();
  }

  snapshot(): FeedSnapshot {
    return { alerts: sortAlerts([...this.alerts.values()].filter(isActive)), unseen: [...this.unseen] };
  }
}
