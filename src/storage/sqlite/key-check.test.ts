// Tests the stored key check (ADR-007).
import { expect, it } from 'vitest';
import { createDataCipher } from '../crypto/data-cipher.ts';
import { migrate, openDatabase } from './database.ts';
import { checkDataKey } from './key-check.ts';
import { migrations } from './migrations.ts';

it('stores the check first, accepts the same key and refuses another', () => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const cipher = createDataCipher(new Uint8Array(32).fill(1));
  expect(checkDataKey(db, cipher)).toBe('stored');
  expect(checkDataKey(db, cipher)).toBe('ok');
  expect(checkDataKey(db, createDataCipher(new Uint8Array(32).fill(2)))).toBe('mismatch');
});
