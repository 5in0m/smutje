// Tests the monthly count of AI calls and cost (ADR-029).
import { describe, expect, it } from 'vitest';
import { createAiUsageStore } from './ai-usage-store.ts';
import { migrate, openDatabase } from './database.ts';
import { migrations } from './migrations.ts';

function newStore() {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  return createAiUsageStore(db);
}

describe('createAiUsageStore', () => {
  it('starts at zero', () => {
    expect(newStore().get('2026-11')).toEqual({ calls: 0, costMicroUsd: 0 });
  });

  it('sums two calls in the same month and keeps other months apart', () => {
    const usage = newStore();
    usage.add('2026-11', 1350);
    usage.add('2026-11', 650);
    usage.add('2026-12', 7);
    expect(usage.get('2026-11')).toEqual({ calls: 2, costMicroUsd: 2000 });
    expect(usage.get('2026-12')).toEqual({ calls: 1, costMicroUsd: 7 });
  });

  it('counts a call without cost', () => {
    const usage = newStore();
    usage.add('2026-11', 0);
    expect(usage.get('2026-11')).toEqual({ calls: 1, costMicroUsd: 0 });
  });
});
