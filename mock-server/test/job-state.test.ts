import { describe, expect, it } from 'vitest';
import { transition } from '../src/domain/job-state';

describe('job state machine', () => {
  it('đi hết luồng PENDING → RUNNING → PAUSED → RUNNING → COMPLETED', () => {
    expect(transition('PENDING', 'START')).toEqual({ ok: true, next: 'RUNNING' });
    expect(transition('RUNNING', 'PAUSE')).toEqual({ ok: true, next: 'PAUSED' });
    expect(transition('PAUSED', 'RESUME')).toEqual({ ok: true, next: 'RUNNING' });
    expect(transition('RUNNING', 'STOP')).toEqual({ ok: true, next: 'COMPLETED' });
    expect(transition('PAUSED', 'STOP')).toEqual({ ok: true, next: 'COMPLETED' });
  });

  it('chặn các chuyển trạng thái sai (FR-06 business rules)', () => {
    expect(transition('COMPLETED', 'START').ok).toBe(false);
    expect(transition('PENDING', 'RESUME').ok).toBe(false);
    expect(transition('PENDING', 'PAUSE').ok).toBe(false);
    expect(transition('RUNNING', 'START').ok).toBe(false);
  });
});
