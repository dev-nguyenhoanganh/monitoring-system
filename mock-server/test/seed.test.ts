import { describe, expect, it } from 'vitest';
import { seedStore } from '../src/data/seed';
import { Store } from '../src/domain/store';

describe('seed data', () => {
  it('tên máy bắt đầu bằng đúng loại máy', () => {
    const store = new Store();
    seedStore(store, { seed: 42, machineCount: 50 });
    for (const machine of store.machines.values()) {
      expect(machine.name.startsWith(`${machine.type} #`)).toBe(true);
    }
  });
});
