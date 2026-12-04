// Tests the shared formats of setup and login (ADR-004).
import { describe, expect, it } from 'vitest';
import { loginRequestSchema, loginSchema, passwordSchema, setupRequestSchema } from './auth.ts';

describe('loginSchema', () => {
  it.each([
    ['crew', 'crew'],
    ['Crew', 'crew'],
    [' Anna.M_2-x ', 'anna.m_2-x'],
  ])('accepts %j as %j', (input, output) => {
    expect(loginSchema.parse(input)).toBe(output);
  });

  it.each(['', 'mit leer', 'ümlaut', 'a'.repeat(41), 'a@b'])('refuses %j', (input) => {
    expect(loginSchema.safeParse(input).success).toBe(false);
  });
});

describe('passwordSchema', () => {
  it('needs 10 to 200 characters', () => {
    expect(passwordSchema.safeParse('a'.repeat(9)).success).toBe(false);
    expect(passwordSchema.safeParse('a'.repeat(10)).success).toBe(true);
    expect(passwordSchema.safeParse('a'.repeat(200)).success).toBe(true);
    expect(passwordSchema.safeParse('a'.repeat(201)).success).toBe(false);
  });
});

describe('setupRequestSchema', () => {
  it('normalises the code, the login and the name', () => {
    expect(
      setupRequestSchema.parse({
        setupCode: ' test-test-2345-6789 ',
        login: 'Crew',
        name: ' Crew ',
        password: 'erfundenes-passwort-1',
      }),
    ).toEqual({
      setupCode: 'TEST-TEST-2345-6789',
      login: 'crew',
      name: 'Crew',
      password: 'erfundenes-passwort-1',
    });
  });

  it('refuses an empty name and unknown fields', () => {
    const base = { setupCode: 'X', login: 'crew', password: 'erfundenes-passwort-1' };
    expect(setupRequestSchema.safeParse({ ...base, name: ' ' }).success).toBe(false);
    expect(setupRequestSchema.safeParse({ ...base, name: 'C', role: 'admin' }).success).toBe(false);
  });
});

describe('loginRequestSchema', () => {
  it('takes short passwords and odd logins, so they count as failed logins', () => {
    expect(loginRequestSchema.parse({ login: 'Mit Leer', password: 'kurz' })).toEqual({
      login: 'mit leer',
      password: 'kurz',
    });
  });

  it('refuses empty fields', () => {
    expect(loginRequestSchema.safeParse({ login: '', password: 'x' }).success).toBe(false);
    expect(loginRequestSchema.safeParse({ login: 'x', password: '' }).success).toBe(false);
  });
});
