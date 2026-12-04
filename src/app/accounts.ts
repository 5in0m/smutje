// Use cases of the accounts: list, create, reset, role, remove (admin, checked by the route) and the own password and sessions; no commands, accounts are no documents (ADR-004, ADR-032).
import type { AccountView, CreateAccountRequest } from '../domain/contract/accounts.ts';
import { passwordSchema } from '../domain/contract/auth.ts';
import { validate, type Finding } from '../domain/model/result.ts';
import { personSchema } from '../domain/model/schema.ts';
import type { Account, AccountStore, ApiKeyStore, DocumentStore, Role } from '../domain/ports.ts';
import type { Auth } from './auth.ts';

export interface AccountsDeps {
  auth: Auth;
  accounts: AccountStore;
  documents: DocumentStore;
  keys: ApiKeyStore;
}

type Refusal<R extends string> = { ok: false; reason: R };

function nameOf(documents: DocumentStore, personId: string): string {
  const parsed = personSchema.safeParse(documents.get('person', personId)?.data);
  return parsed.success ? parsed.data.name : '';
}

function toView(deps: AccountsDeps, account: Account, actorId: string): AccountView {
  return {
    id: account.id,
    login: account.login,
    role: account.role,
    name: nameOf(deps.documents, account.personId),
    createdAt: account.createdAt,
    isSelf: account.id === actorId,
  };
}

/** True if the account is the only admin left. */
function isLastAdmin(deps: AccountsDeps, account: Account): boolean {
  return account.role === 'admin' && deps.accounts.countAdmins() <= 1;
}

export function listAccounts(deps: AccountsDeps, actorId: string): AccountView[] {
  return deps.accounts.listAccounts().map((account) => toView(deps, account, actorId));
}

/** A member with a new person and a random password of 20 characters, shown only now. */
export async function createAccountByAdmin(
  deps: AccountsDeps,
  actorId: string,
  request: CreateAccountRequest,
): Promise<{ ok: true; account: AccountView; password: string } | Refusal<'login-taken'>> {
  const result = await deps.auth.addAccount(request.login, request.name, actorId);
  if (result.ok) {
    return { ok: true, account: toView(deps, result.account, actorId), password: result.password };
  }
  // The request schema already checked login and name; only a taken login is left.
  return { ok: false, reason: 'login-taken' };
}

/** A new random password; every session of the account ends. The own one goes through „Mein Konto“. */
export async function resetPasswordByAdmin(
  deps: AccountsDeps,
  actorId: string,
  id: string,
): Promise<{ ok: true; password: string } | Refusal<'not-found' | 'self'>> {
  const account = deps.accounts.findById(id);
  if (account === undefined) return { ok: false, reason: 'not-found' };
  if (account.id === actorId) return { ok: false, reason: 'self' };
  const result = await deps.auth.resetPassword(account.login);
  return result.ok ? result : { ok: false, reason: 'not-found' };
}

/** Some account must stay admin. */
export function setAccountRole(
  deps: AccountsDeps,
  id: string,
  role: Role,
): { ok: true } | Refusal<'not-found' | 'last-admin'> {
  const account = deps.accounts.findById(id);
  if (account === undefined) return { ok: false, reason: 'not-found' };
  if (role !== 'admin' && isLastAdmin(deps, account)) return { ok: false, reason: 'last-admin' };
  deps.accounts.setRole(id, role);
  return { ok: true };
}

/** The person stays as one without account; sessions and keys go with the account. */
export function removeAccount(
  deps: AccountsDeps,
  actorId: string,
  id: string,
): { ok: true } | Refusal<'not-found' | 'self' | 'last-admin'> {
  const account = deps.accounts.findById(id);
  if (account === undefined) return { ok: false, reason: 'not-found' };
  if (isLastAdmin(deps, account)) return { ok: false, reason: 'last-admin' };
  if (account.id === actorId) return { ok: false, reason: 'self' };
  return deps.accounts.deleteAccount(id) ? { ok: true } : { ok: false, reason: 'not-found' };
}

/** A wrong current password is a failed login; afterwards only the asking session lives on. */
export async function changeOwnPassword(
  deps: AccountsDeps,
  accountId: string,
  currentTokenHash: string,
  request: { current: string; next: string },
): Promise<
  | { ok: true }
  | Refusal<'wrong-password'>
  | { ok: false; reason: 'too-many'; retryAfterSeconds: number }
  | { ok: false; reason: 'invalid'; findings: Finding[] }
> {
  const next = validate(passwordSchema, request.next);
  if (!next.ok) {
    return {
      ok: false,
      reason: 'invalid',
      findings: next.findings.map((f) => ({ ...f, path: 'next' })),
    };
  }
  const checked = await deps.auth.checkPassword(accountId, request.current);
  if (!checked.ok) return checked;
  await deps.auth.setPassword(accountId, next.value);
  deps.accounts.deleteSessionsExcept(accountId, currentTokenHash);
  return { ok: true };
}

/** Every session of the account ends, the asking one too; API keys stay. */
export function logoutEverywhere(deps: AccountsDeps, accountId: string): void {
  deps.accounts.deleteSessionsOf(accountId);
}
