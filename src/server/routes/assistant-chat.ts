// „Mit eigenem Chat planen“ over HTTP: the text for a chat and the pasted answer as a stored proposal; session only, no key, every account may use them (Z4, ADR-037).
import { randomUUID } from 'node:crypto';
import { chatContext, pasteProposal } from '../../app/assistant/chat.ts';
import {
  chatContextRequest,
  PASTE_MAX_BYTES,
  pasteProposalRequest,
} from '../../domain/contract/assistant.ts';
import type { Finding } from '../../domain/model/result.ts';
import type { DocumentStore } from '../../domain/ports.ts';
import type { ApiResponse, Route } from '../http/router.ts';

const badRequest: ApiResponse = { status: 400, body: { error: 'bad-request' } };
const unauthorized: ApiResponse = { status: 401, body: { error: 'unauthorized' } };

const invalid = (findings: Finding[]): ApiResponse => ({
  status: 422,
  body: { error: 'invalid', findings },
});
const failure = (code: string, path = ''): ApiResponse => invalid([{ level: 'error', path, code }]);

export function assistantChatRoutes(options: {
  documents: DocumentStore;
  today: () => string;
  now?: () => string;
  newId?: () => string;
}): Route[] {
  const { documents: store, today } = options;
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? randomUUID;

  return [
    {
      method: 'POST',
      pattern: '/api/assistant/context',
      handler: (request) => {
        if (request.session === undefined) return unauthorized;
        const parsed = chatContextRequest.safeParse(request.body);
        if (!parsed.success) return badRequest;
        const result = chatContext(store, parsed.data, today());
        return result.ok ? { status: 200, body: result.value } : invalid(result.findings);
      },
    },
    {
      method: 'POST',
      pattern: '/api/plan/proposals/paste',
      body: { kind: 'json', maxBytes: PASTE_MAX_BYTES },
      handler: (request) => {
        if (request.session === undefined) return unauthorized;
        const parsed = pasteProposalRequest.safeParse(request.body);
        if (!parsed.success) return badRequest;
        const ctx = { by: request.session.accountId, now: now(), newId };
        const result = pasteProposal(store, ctx, parsed.data.text, today());
        if (result.ok) {
          const { id, accepted, dropped } = result;
          return { status: 201, body: { id, accepted, dropped } };
        }
        if (result.code === 'invalid') {
          return invalid(result.paths.map((path) => ({ level: 'error', path, code: 'invalid' })));
        }
        return failure(result.code);
      },
    },
  ];
}
