import { describe, expect, it } from 'vitest';
import { parseScan } from './parse';
import { ScanGate } from './scan-gate';

describe('parseScan', () => {
  it('nhận mã thô của máy và Job, không phân biệt hoa thường, bỏ ký tự xuống dòng của máy quét cứng', () => {
    expect(parseScan('MCH-001')).toEqual({ kind: 'MACHINE', code: 'MCH-001' });
    expect(parseScan(' job-012\r\n')).toEqual({ kind: 'JOB', code: 'JOB-012' });
  });

  it('parse QR JSON theo SRS', () => {
    expect(parseScan('{"type":"MACHINE","machineCode":"MCH-003"}')).toEqual({ kind: 'MACHINE', code: 'MCH-003' });
    expect(parseScan('{"type":"JOB","jobCode":"JOB-004"}')).toEqual({ kind: 'JOB', code: 'JOB-004' });
  });

  it('báo lỗi cho QR sai', () => {
    expect(parseScan('')).toMatchObject({ kind: 'INVALID' });
    expect(parseScan('ABC-123')).toMatchObject({ kind: 'INVALID' });
    expect(parseScan('{"type":"MACHINE"')).toMatchObject({ kind: 'INVALID', reason: 'QR không phải JSON hợp lệ' });
    expect(parseScan('{"type":"PALLET","code":"X"}')).toMatchObject({ kind: 'INVALID' });
    // Loại QR là MACHINE nhưng mã lại là mã Job → sai.
    expect(parseScan('{"type":"MACHINE","machineCode":"JOB-001"}')).toMatchObject({ kind: 'INVALID' });
    expect(parseScan('{"type":"JOB"}')).toMatchObject({ kind: 'INVALID', reason: 'Thiếu mã trong QR' });
  });
});

describe('ScanGate', () => {
  it('bỏ qua cùng mã trong cửa sổ thời gian', () => {
    const gate = new ScanGate(2000);
    expect(gate.tryAccept('JOB:JOB-001', 0)).toBe(true);
    gate.done();
    expect(gate.tryAccept('JOB:JOB-001', 1500)).toBe(false);
    expect(gate.tryAccept('JOB:JOB-001', 2500)).toBe(true);
  });

  it('bỏ qua mọi lần quét khi đang xử lý, nhận lại sau done()', () => {
    const gate = new ScanGate(2000);
    expect(gate.tryAccept('A', 0)).toBe(true);
    expect(gate.tryAccept('B', 10)).toBe(false);
    gate.done();
    expect(gate.tryAccept('B', 20)).toBe(true);
  });
});
