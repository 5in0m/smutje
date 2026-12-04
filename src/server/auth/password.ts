// Password hashes with scrypt from node:crypto in the form scrypt$N$r$p$salt$hash (ADR-004).
import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import type { PasswordHasher } from '../../app/auth.ts';

const R = 8;
const P = 1;
const KEY_BYTES = 32;
const SALT_BYTES = 16;
const MAXMEM = 64 * 1024 * 1024;
/** Costs a stored hash may name; anything else is treated as manipulated. */
const MIN_COST = 1024;
const MAX_COST = 65536;

function derive(password: string, salt: Buffer, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_BYTES, options, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string, cost = 32768): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await derive(password, salt, { N: cost, r: R, p: P, maxmem: MAXMEM });
  return ['scrypt', cost, R, P, salt.toString('base64'), key.toString('base64')].join('$');
}

/** `false` for a wrong password and for any hash that is not in the expected form; never throws. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, costText = '', rText, pText, saltText = '', keyText = ''] = parts;
  const cost = Number(costText);
  const isPowerOfTwo = Number.isInteger(cost) && (cost & (cost - 1)) === 0;
  if (
    !isPowerOfTwo ||
    cost < MIN_COST ||
    cost > MAX_COST ||
    rText !== String(R) ||
    pText !== String(P)
  ) {
    return false;
  }
  const salt = Buffer.from(saltText, 'base64');
  const expected = Buffer.from(keyText, 'base64');
  if (salt.length !== SALT_BYTES || expected.length !== KEY_BYTES) return false;
  try {
    const key = await derive(password, salt, { N: cost, r: R, p: P, maxmem: MAXMEM });
    return timingSafeEqual(key, expected);
  } catch {
    return false;
  }
}

export function createPasswordHasher(cost = 32768): PasswordHasher {
  return { hash: (password) => hashPassword(password, cost), verify: verifyPassword };
}
