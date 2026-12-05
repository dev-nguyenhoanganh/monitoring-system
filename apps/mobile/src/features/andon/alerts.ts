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

/**
 * Danh sách cảnh báo của Operator, TS thuần để test không cần Pinia/uni.
 * - `load`: snapshot REST (server đã lọc theo máy được giao).
 * - `apply`: sự kiện realtime; cảnh báo MỚI mới tính là chưa xem và gọi `onNew` (rung / banner).
 * - Máy không thuộc `machineIds` bị bỏ qua (phòng khi server gửi rộng hơn quyền).
 */
export class AlertFeed {
  private alerts = new Map<string, AndonAlert>();
  private unseen = new Set<string>();

  constructor(
    private machineIds: () => readonly string[] | undefined,
    private readonly onNew: (alert: AndonAlert) => void = () => undefined,
  ) {}

  private mine(alert: AndonAlert): boolean {
    const ids = this.machineIds();
    return !ids || ids.includes(alert.machineId);
  }

  load(list: AndonAlert[]): void {
    this.alerts = new Map(list.filter((a) => this.mine(a)).map((a) => [a.id, a]));
    for (const id of [...this.unseen]) if (!this.alerts.get(id) || !isActive(this.alerts.get(id)!)) this.unseen.delete(id);
  }

  apply(type: 'ANDON_ALERT_CREATED' | 'ANDON_ALERT_ACKNOWLEDGED' | 'ANDON_ALERT_RESOLVED', alert: AndonAlert): void {
    if (!this.mine(alert)) return;
    const known = this.alerts.has(alert.id);
    this.alerts.set(alert.id, alert);
    if (type === 'ANDON_ALERT_CREATED' && !known) {
      this.unseen.add(alert.id);
      this.onNew(alert);
    }
    if (!isActive(alert)) this.unseen.delete(alert.id);
  }

  markAllSeen(): void {
    this.unseen.clear();
  }

  snapshot(): FeedSnapshot {
    return { alerts: sortAlerts([...this.alerts.values()].filter(isActive)), unseen: [...this.unseen] };
  }
}
