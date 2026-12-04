// Household settings over HTTP: every account reads, only admin with a session changes the household; every account changes the list "Ohne Lebensmittel" (ADR-008, ADR-032).
import { randomUUID } from 'node:crypto';
import {
  getHouseholdSettings,
  getIgnoredTerms,
  setIgnoredTerms,
  updateHouseholdSettings,
} from '../../app/settings.ts';
import { setIgnoredTermsRequest, updateHouseholdRequest } from '../../domain/contract/settings.ts';
import type { DocumentStore } from '../../domain/ports.ts';
import { requireAdmin } from '../auth/admin.ts';
import type { ApiResponse, Route } from '../http/router.ts';

const badRequest: ApiResponse = { status: 400, body: { error: 'bad-request' } };
const unauthorized: ApiResponse = { status: 401, body: { error: 'unauthorized' } };

export function settingsRoutes(options: {
  documents: DocumentStore;
  now?: () => string;
  newId?: () => string;
}): Route[] {
  const { documents: store } = options;
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? randomUUID;

  return [
    {
      method: 'GET',
      pattern: '/api/settings/household',
      handler: (request) =>
        request.session === undefined
          ? unauthorized
          : { status: 200, body: getHouseholdSettings(store) },
    },
    {
      method: 'GET',
      pattern: '/api/settings/ignored-terms',
      handler: (request) =>
        request.session === undefined
          ? unauthorized
          : { status: 200, body: getIgnoredTerms(store) },
    },
    {
      method: 'PUT',
      pattern: '/api/settings/ignored-terms',
      handler: (request) => {
        if (request.session === undefined) return unauthorized;
        const parsed = setIgnoredTermsRequest.safeParse(request.body);
        if (!parsed.success) return badRequest;
        const ctx = { by: request.session.accountId, now: now(), newId };
        const result = setIgnoredTerms(store, ctx, parsed.data);
        if (result.ok) return { status: 200, body: result.value };
        if (result.reason === 'conflict') {
          return { status: 409, body: { error: 'conflict', actualVersion: result.actualVersion } };
        }
        if (result.reason === 'invalid') {
          return { status: 422, body: { error: 'invalid', findings: result.findings } };
        }
        return { status: 404, body: { error: 'not-found' } };
      },
    },
    {
      method: 'PUT',
      pattern: '/api/settings/household',
      handler: (request) => {
        if (request.session === undefined) return unauthorized;
        const refused = requireAdmin(request);
        if (refused !== undefined) return refused;
        const parsed = updateHouseholdRequest.safeParse(request.body);
        if (!parsed.success) return badRequest;
        const ctx = { by: request.session.accountId, now: now(), newId };
        const result = updateHouseholdSettings(store, ctx, parsed.data);
        if (result.ok) return { status: 200, body: result.value };
        if (result.reason === 'conflict') {
          return { status: 409, body: { error: 'conflict', actualVersion: result.actualVersion } };
        }
        if (result.reason === 'invalid') {
          return { status: 422, body: { error: 'invalid', findings: result.findings } };
        }
        return { status: 404, body: { error: 'not-found' } };
      },
    },
  ];
}
