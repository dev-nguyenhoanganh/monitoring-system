const timeFmt = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
const numberFmt = new Intl.NumberFormat('vi-VN');

const pad = (n: number) => String(n).padStart(2, '0');

/** "04/12 08:30:15" (giờ local). */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${timeFmt.format(d)}`;
}
export const formatTime = (iso: string | null | undefined) => (iso ? timeFmt.format(new Date(iso)) : '—');
export const formatNumber = (n: number | null | undefined, digits = 0) =>
  n === null || n === undefined ? '—' : digits ? n.toFixed(digits) : numberFmt.format(n);

/** "1 giờ 5 phút", "3 phút 20 giây"… */
export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h) return `${h} giờ ${m} phút`;
  if (m) return `${m} phút ${sec} giây`;
  return `${sec} giây`;
}
