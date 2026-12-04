// Tests the scrypt password hashes: format, wrong password, manipulated hashes (ADR-004).
import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './password.ts';

describe('hashPassword', () => {
  it('uses N 32768, r 8, p 1 by default', async () => {
    expect(await hashPassword('erfundenes-passwort-1')).toMatch(
      /^scrypt\$32768\$8\$1\$[A-Za-z0-9+/]{22}==\$[A-Za-z0-9+/]{43}=$/,
    );
  });

  it('salts every hash', async () => {
    expect(await hashPassword('gleich-gleich', 1024)).not.toBe(
      await hashPassword('gleich-gleich', 1024),
    );
  });
});

describe('verifyPassword', () => {
  it('accepts the right and refuses a wrong password', async () => {
    const hash = await hashPassword('erfundenes-passwort-1', 1024);
    expect(await verifyPassword('erfundenes-passwort-1', hash)).toBe(true);
    expect(await verifyPassword('erfundenes-passwort-2', hash)).toBe(false);
  });

  it('refuses manipulated hashes without throwing', async () => {
    const hash = await hashPassword('erfundenes-passwort-1', 1024);
    const parts = hash.split('$');
    const variants = [
      '',
      'kaputt',
      hash.replace('scrypt$', 'bcrypt$'),
      hash.replace('$1024$', '$1000$'),
      hash.replace('$1024$', '$1073741824$'),
      hash.replace('$8$1$', '$9$1$'),
      [...parts.slice(0, 4), 'AAAA', parts[5]].join('$'),
      [...parts.slice(0, 5), 'AAAA'].join('$'),
      `${hash}$mehr`,
    ];
    for (const variant of variants) {
      expect(await verifyPassword('erfundenes-passwort-1', variant), variant).toBe(false);
    }
  });
});
