// Texts and parameters of the page "Zugriff erlauben" and of the connections on the page "Schlüssel" (ADR-052).
import type { AuthorizeCheckResponse, GrantView } from '../domain/contract/oauth.ts';
import { de, fill } from './i18n/de.ts';

/** The page of the consent; the path of `authorization_endpoint` in the metadata. */
export const OAUTH_AUTHORIZE_PATH = '/oauth/authorize';

/** The parameters the server knows; others a client may send are left out (the format is strict). */
const AUTHORIZE_KEYS = [
  'client_id',
  'redirect_uri',
  'response_type',
  'code_challenge',
  'code_challenge_method',
  'state',
  'scope',
  'resource',
] as const;

export function isOAuthPath(pathname: string): boolean {
  return pathname === OAUTH_AUTHORIZE_PATH || pathname.startsWith(`${OAUTH_AUTHORIZE_PATH}/`);
}

/** The known parameters from the query as sent by the assistant; the first value of each counts. */
export function authorizeQuery(search: string): Record<string, string> {
  const query = new URLSearchParams(search);
  const params: Record<string, string> = {};
  for (const key of AUTHORIZE_KEYS) {
    const value = query.get(key);
    if (value !== null) params[key] = value;
  }
  return params;
}

type Refusal = Exclude<Extract<AuthorizeCheckResponse, { ok: false }>['reason'], 'redirect'>;

/** The text of a refusal; a request the server cannot read counts as unknown. */
export function refusalText(reason: Refusal | 'invalid'): string {
  return de.oauth.error[reason === 'invalid' ? 'unknown-client' : reason];
}

const dateFormat = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium' });

/** Since, last used and, for admin, the account, in this order. */
export function grantDetails(grant: GrantView, showOwner: boolean): string[] {
  const details = [
    fill(de.keys.grantSince, { date: dateFormat.format(new Date(grant.createdAt)) }),
    grant.lastUsedAt === null
      ? de.keys.neverUsed
      : fill(de.keys.lastUsed, { date: dateFormat.format(new Date(grant.lastUsedAt)) }),
  ];
  if (showOwner && grant.login !== undefined) {
    details.push(fill(de.keys.owner, { login: grant.login }));
  }
  return details;
}
