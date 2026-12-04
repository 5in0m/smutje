// Tests the texts of the account pages: details of a row, errors of the server, the new password (ADR-004).
import { describe, expect, it } from 'vitest';
import { accountDetails, failureText, newPasswordProblem } from './accounts.ts';
import { de } from './i18n/de.ts';

const account = {
  id: '00000000-0000-4000-8000-000000000001',
  login: 'crew',
  role: 'admin' as const,
  name: 'Crew',
  createdAt: '2026-11-19T10:00:00.000Z',
  isSelf: true,
};

it('shows login, role and „du“ for the own account', () => {
  expect(accountDetails(account)).toEqual(['crew', de.accounts.roleAdmin, de.accounts.you]);
  expect(accountDetails({ ...account, role: 'member', isSelf: false })).toEqual([
    'crew',
    de.accounts.roleMember,
  ]);
});

describe('failureText', () => {
  it.each([
    ['last-admin', de.accounts.lastAdmin],
    ['self', de.accounts.self],
    ['login-taken', de.accounts.loginTaken],
    ['has-account', de.people.hasAccountError],
    ['wrong-password', de.myAccount.wrongPassword],
    ['network', de.errors.network],
  ])('%s', (error, text) => {
    expect(failureText({ ok: false, status: 422, error })).toBe(text);
  });

  it('names the minutes to wait', () => {
    expect(failureText({ ok: false, status: 429, error: 'too-many', retryAfterSeconds: 600 })).toBe(
      'Zu viele Versuche. Bitte warte 10 Minuten.',
    );
  });
});

it('wants 10 characters and the same password twice', () => {
  expect(newPasswordProblem('kurz', 'kurz')).toBe(de.errors.passwordTooShort);
  expect(newPasswordProblem('0123456789', '012345678x')).toBe(de.myAccount.mismatch);
  expect(newPasswordProblem('0123456789', '0123456789')).toBeUndefined();
});
