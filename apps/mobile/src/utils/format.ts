const pad = (n: number) => String(n).padStart(2, '0');

/** `HH:mm dd/MM` theo giờ máy. Tự format thay vì Intl vì Intl trên một số WebView Android cũ thiếu locale. */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
}
