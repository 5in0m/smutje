// Tests that only an admin signed in with a cookie passes requireAdmin; a key never does (ADR-032).
import { expect, it } from 'vitest';
import type { ApiRequest } from '../http/router.ts';
import { requireAdmin } from './admin.ts';

const request = (session?: NonNullable<ApiRequest['session']>): ApiRequest => {
  const base: ApiRequest = {
    method: 'GET',
    path: '/api/x',
    params: {},
    query: new URLSearchParams(),
    headers: {},
    body: undefined,
  };
  return session === undefined ? base : { ...base, session };
};
const ids = {
  accountId: '00000000-0000-4000-8000-000000000001',
  personId: '00000000-0000-4000-8000-000000000002',
};
const forbidden = { status: 403, body: { error: 'forbidden' } };

it('refuses a member', () => {
  expect(requireAdmin(request({ ...ids, role: 'member', via: 'cookie' }))).toEqual(forbidden);
});

it('refuses an admin signed in with a key', () => {
  expect(requireAdmin(request({ ...ids, role: 'admin', via: 'key' }))).toEqual(forbidden);
});

it('refuses a request without session', () => {
  expect(requireAdmin(request())).toEqual(forbidden);
});

it('lets an admin with a cookie through', () => {
  expect(requireAdmin(request({ ...ids, role: 'admin', via: 'cookie' }))).toBeUndefined();
});
