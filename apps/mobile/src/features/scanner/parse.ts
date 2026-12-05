/**
 * Parse nội dung quét được (FR-07). Hỗ trợ:
 * - QR JSON theo SRS: `{"type":"MACHINE","machineCode":"MCH-001"}` hoặc `{"type":"JOB","jobCode":"JOB-001"}`.
 * - Mã thô (barcode 1D, nhập tay, máy quét cứng): `MCH-001`, `JOB-001`.
 * Chỉ kiểm tra định dạng; mã có tồn tại / thuộc máy được giao hay không do server trả lời.
 */
export type ScanResult =
  | { kind: 'MACHINE'; code: string }
  | { kind: 'JOB'; code: string }
  | { kind: 'INVALID'; reason: string };

const MACHINE_RE = /^MCH-\d{3,}$/;
const JOB_RE = /^JOB-\d{3,}$/;

const FORMAT_HINT = { MACHINE: 'MCH-xxx', JOB: 'JOB-xxx' } as const;

/** `expected` có khi mã đến từ QR JSON (đã biết loại); không có khi là mã thô. */
function classify(code: unknown, expected?: 'MACHINE' | 'JOB'): ScanResult {
  if (typeof code !== 'string' || code.trim() === '') return { kind: 'INVALID', reason: 'Thiếu mã trong QR' };
  const c = code.trim().toUpperCase();
  if (expected !== 'JOB' && MACHINE_RE.test(c)) return { kind: 'MACHINE', code: c };
  if (expected !== 'MACHINE' && JOB_RE.test(c)) return { kind: 'JOB', code: c };
  const hint = expected ? FORMAT_HINT[expected] : 'MCH-xxx hoặc JOB-xxx';
  return { kind: 'INVALID', reason: `Mã "${code.trim()}" không đúng định dạng ${hint}` };
}

export function parseScan(raw: string): ScanResult {
  // Máy quét cứng kiểu keyboard wedge thường gửi kèm \r\n hoặc tab ở cuối.
  const text = raw.replace(/[\r\n\t]+/g, '').trim();
  if (text === '') return { kind: 'INVALID', reason: 'Chưa có nội dung' };

  if (text.startsWith('{')) {
    let payload: unknown;
    try {
      payload = JSON.parse(text);
    } catch {
      return { kind: 'INVALID', reason: 'QR không phải JSON hợp lệ' };
    }
    const p = payload as { type?: unknown; machineCode?: unknown; jobCode?: unknown };
    if (p.type === 'MACHINE') return classify(p.machineCode, 'MACHINE');
    if (p.type === 'JOB') return classify(p.jobCode, 'JOB');
    return { kind: 'INVALID', reason: `Loại QR không hỗ trợ: ${String(p.type)}` };
  }
  return classify(text);
}
