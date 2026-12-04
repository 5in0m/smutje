// Tests the parameters and texts of the page "Zugriff erlauben" and of the connections (ADR-052).
import { expect, it } from 'vitest';
import { de } from './i18n/de.ts';
import { authorizeQuery, grantDetails, isOAuthPath, refusalText } from './oauth-view.ts';

it('knows the path of the consent', () => {
  expect(isOAuthPath('/oauth/authorize')).toBe(true);
  expect(isOAuthPath('/oauth/authorize/')).toBe(true);
  expect(isOAuthPath('/oauth/authorized')).toBe(false);
  expect(isOAuthPath('/rezepte')).toBe(false);
});

it('takes only the known parameters, the first value of each', () => {
  const search =
    '?response_type=code&client_id=smc_a&redirect_uri=http%3A%2F%2F127.0.0.1%3A5555%2Fcallback' +
    '&code_challenge=x&code_challenge_method=S256&state=s%201&state=s2&prompt=consent';
  expect(authorizeQuery(search)).toEqual({
    client_id: 'smc_a',
    redirect_uri: 'http://127.0.0.1:5555/callback',
    response_type: 'code',
    code_challenge: 'x',
    code_challenge_method: 'S256',
    state: 's 1',
  });
  expect(authorizeQuery('')).toEqual({});
});

it('names every refusal; an unreadable request counts as unknown', () => {
  expect(refusalText('bad-redirect')).toBe(de.oauth.error['bad-redirect']);
  expect(refusalText('off')).toBe(de.oauth.error.off);
  expect(refusalText('invalid')).toBe(de.oauth.error['unknown-client']);
});

it('shows since, last use and, for admin, the account', () => {
  const grant = {
    id: 'g1',
    clientName: 'Claude',
    createdAt: '2026-11-20T10:00:00.000Z',
    lastUsedAt: null,
    login: 'maat',
  };
  expect(grantDetails(grant, false)).toEqual(['seit 20.11.2026', de.keys.neverUsed]);
  expect(grantDetails({ ...grant, lastUsedAt: '2026-11-24T10:00:00.000Z' }, true)).toEqual([
    'seit 20.11.2026',
    'zuletzt benutzt 24.11.2026',
    'gehört maat',
  ]);
});
