// „Frag Smutje“ over HTTP: one AI call for a wish or question on a tap; needs a session, every account may ask; the key never leaves the server (M6, ADR-039, ADR-029).
import { randomUUID } from 'node:crypto';
import { askPlanner } from '../../app/plan-ai.ts';
import { planAskRequest } from '../../domain/contract/plan-ask.ts';
import type { AiClient, AiUsageStore, DocumentStore } from '../../domain/ports.ts';
import type { ApiResponse, Route } from '../http/router.ts';

const badRequest: ApiResponse = { status: 400, body: { error: 'bad-request' } };
const unauthorized: ApiResponse = { status: 401, body: { error: 'unauthorized' } };

export function planAskRoutes(options: {
  documents: DocumentStore;
  aiUsage: AiUsageStore;
  aiClient: AiClient;
  today: () => string;
  now?: () => string;
  newId?: () => string;
}): Route[] {
  const { documents: store, aiUsage: usage, aiClient: client, today } = options;
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? randomUUID;

  return [
    {
      method: 'POST',
      pattern: '/api/plan/ask',
      handler: async (request) => {
        if (request.session === undefined) return unauthorized;
        const parsed = planAskRequest.safeParse(request.body);
        if (!parsed.success) return badRequest;
        const at = now();
        const result = await askPlanner(
          { store, usage, client, now: at },
          { by: request.session.accountId, now: at, newId },
          parsed.data,
          today(),
        );
        if (result.ok) return { status: 200, body: result.value };
        if (result.reason === 'conflict') {
          return { status: 409, body: { error: 'conflict', actualVersion: result.actualVersion } };
        }
        if (result.reason === 'not-found') return { status: 404, body: { error: 'not-found' } };
        return { status: 422, body: { error: 'invalid', findings: result.findings } };
      },
    },
  ];
}
