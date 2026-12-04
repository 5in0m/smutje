// Texts of the pages "Konten", "Mein Konto" and "Personen": role, errors of the server, check of the new password (ADR-004).
import type { AccountView } from '../domain/contract/accounts.ts';
import { PASSWORD_MIN } from '../domain/contract/auth.ts';
import type { ApiResult } from './api/client.ts';
import { de, fill } from './i18n/de.ts';

type Failure = Extract<ApiResult<unknown>, { ok: false }>;

/** Role and „du“ for one row of the account list. */
export function accountDetails(account: AccountView): string[] {
  const details = [
    account.login,
    account.role === 'admin' ? de.accounts.roleAdmin : de.accounts.roleMember,
  ];
  if (account.isSelf) details.push(de.accounts.you);
  return details;
}

/** The sentence for a refused change of accounts or people. */
export function failureText(failure: Failure): string {
  switch (failure.error) {
    case 'last-admin':
      return de.accounts.lastAdmin;
    case 'self':
      return de.accounts.self;
    case 'login-taken':
      return de.accounts.loginTaken;
    case 'has-account':
      return de.people.hasAccountError;
    case 'wrong-password':
      return de.myAccount.wrongPassword;
    case 'too-many':
      return fill(de.login.tooMany, {
        minutes: Math.max(1, Math.ceil((failure.retryAfterSeconds ?? 60) / 60)),
      });
    case 'conflict':
      return de.undo.failed;
    case 'invalid':
      return de.findings.other;
    default:
      return de.errors.network;
  }
}

/** Why the new password cannot be sent yet, or `undefined`. */
export function newPasswordProblem(next: string, repeat: string): string | undefined {
  if (next.length < PASSWORD_MIN) return de.errors.passwordTooShort;
  if (next !== repeat) return de.myAccount.mismatch;
  return undefined;
}
