// Tests the formats of accounts, the own account and the people (ADR-004).
import { describe, expect, it } from 'vitest';
import {
  accountView,
  changePasswordRequest,
  createAccountRequest,
  createAccountResponse,
  listPeopleResponse,
  renamePersonRequest,
  setRoleRequest,
} from './accounts.ts';

const view = {
  id: '00000000-0000-4000-8000-000000000001',
  login: 'crew',
  role: 'admin',
  name: 'Crew',
  createdAt: '2026-11-19T10:00:00.000Z',
  isSelf: true,
};

describe('accounts', () => {
  it('takes an account and refuses extra fields such as the hash', () => {
    expect(accountView.parse(view)).toEqual(view);
    expect(accountView.safeParse({ ...view, passwordHash: 'x' }).success).toBe(false);
    expect(createAccountResponse.safeParse({ account: view, password: 'p' }).success).toBe(true);
  });

  it('lower-cases the login and trims the name', () => {
    expect(createAccountRequest.parse({ login: ' Maat ', name: ' Maat ' })).toEqual({
      login: 'maat',
      name: 'Maat',
    });
    expect(createAccountRequest.safeParse({ login: 'mit leer', name: 'X' }).success).toBe(false);
    expect(createAccountRequest.safeParse({ login: 'maat', name: ' ' }).success).toBe(false);
    expect(createAccountRequest.safeParse({ login: 'maat', name: 'x'.repeat(61) }).success).toBe(
      false,
    );
  });

  it('knows only the two roles', () => {
    expect(setRoleRequest.safeParse({ role: 'member' }).success).toBe(true);
    expect(setRoleRequest.safeParse({ role: 'owner' }).success).toBe(false);
  });

  it('wants a new password of at least 10 characters', () => {
    expect(changePasswordRequest.safeParse({ current: 'x', next: '0123456789' }).success).toBe(
      true,
    );
    expect(changePasswordRequest.safeParse({ current: 'x', next: '012345678' }).success).toBe(
      false,
    );
    expect(changePasswordRequest.safeParse({ current: '', next: '0123456789' }).success).toBe(
      false,
    );
  });
});

describe('people', () => {
  it('takes people with and without account', () => {
    const people = [
      { id: view.id, name: 'Crew', accountId: view.id, version: 1 },
      { id: '00000000-0000-4000-8000-000000000002', name: 'Kind', accountId: null, version: 2 },
    ];
    expect(listPeopleResponse.parse({ people })).toEqual({ people });
  });

  it('needs a name and a version to rename', () => {
    expect(renamePersonRequest.safeParse({ name: 'Neu', version: 1 }).success).toBe(true);
    expect(renamePersonRequest.safeParse({ name: 'Neu' }).success).toBe(false);
    expect(renamePersonRequest.safeParse({ name: '', version: 1 }).success).toBe(false);
  });
});
