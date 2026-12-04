// Tests „Mit eigenem Chat planen“ over real HTTP with a session: 401, 400, the text for a chat, the pasted answer stored, every failure code, 413 (Z4, ADR-037).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedFoods } from '../../app/foods.ts';
import { chatContextResponse, pasteProposalResponse } from '../../domain/contract/assistant.ts';
import { previewProposalResponse } from '../../domain/contract/proposals.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { checkDataKey } from '../../storage/sqlite/key-check.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import { createAppServer } from '../app.ts';
import { createPasswordHasher } from '../auth/password.ts';
import { createAppData } from '../data.ts';
import { createRoutes } from '../start.ts';

const CODE = 'TEST-TEST-2345-6789';
let server: Server;
let origin: string;
let cookie: string;

beforeAll(async () => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const key = new Uint8Array(32).fill(6);
  checkDataKey(db, createDataCipher(key));
  const data = createAppData(db, key, createPasswordHasher(1024));
  seedFoods(data.documents, { by: 'system', now: '2026-11-23T10:00:00.000Z', newId: () => '' });
  server = createAppServer({
    routes: createRoutes(data, { setupCode: CODE, publicUrl: undefined }),
    staticRoot: '.',
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  const setup = await fetch(`${origin}/api/setup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      setupCode: CODE,
      login: 'crew',
      name: 'Crew',
      password: 'erfundenes-passwort-1',
    }),
  });
  cookie = (setup.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

async function call(
  method: string,
  path: string,
  body?: unknown,
  withSession = true,
): Promise<{ status: number; body: unknown }> {
  const headers: Record<string, string> = withSession ? { Cookie: cookie } : {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(origin + path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: (await response.json()) as unknown };
}

const slots = [{ date: '2099-03-02', mealId: 'abend' }];
const code = (result: { body: unknown }): string[] =>
  (result.body as { findings: { code: string }[] }).findings.map((f) => f.code);
const answer = (recipeId: string): string =>
  `Bitte:\n\`\`\`json\n${JSON.stringify({
    format: 'smutje.plan-proposal',
    version: 1,
    changes: [{ op: 'add', date: '2099-03-02', mealId: 'abend', recipeId, reason: 'Passt.' }],
  })}\n\`\`\``;

describe('Mit eigenem Chat planen over HTTP', () => {
  it('answers 401 without a session and 400 for a bad body', async () => {
    expect((await call('POST', '/api/assistant/context', { slots }, false)).status).toBe(401);
    expect((await call('POST', '/api/plan/proposals/paste', { text: 'x' }, false)).status).toBe(
      401,
    );
    expect((await call('POST', '/api/assistant/context', { slots: [] })).status).toBe(400);
    expect((await call('POST', '/api/assistant/context', { slots, extra: 1 })).status).toBe(400);
    expect((await call('POST', '/api/plan/proposals/paste', {})).status).toBe(400);
  });

  it('builds the text and stores a pasted answer as a proposal from a chat', async () => {
    const created = await call('POST', '/api/recipes', {
      recipe: {
        title: 'Zwiebelsuppe',
        basis: { kind: 'person' },
        ingredients: [{ amount: 100, unit: 'g', name: 'Zwiebel', foodId: 'zwiebel' }],
        steps: ['Kochen.'],
        tags: [],
        source: { kind: 'editor' },
        reviewNotes: [],
      },
    });
    expect(created.status).toBe(201);
    const recipeId = (created.body as { id: string }).id;
    const context = await call('POST', '/api/assistant/context', { slots });
    expect(context.status).toBe(200);
    const { text, truncated } = chatContextResponse.parse(context.body);
    expect(truncated).toBe(false);
    expect(text).toContain('smutje.plan-proposal');
    expect(text).toContain(recipeId);

    const pasted = await call('POST', '/api/plan/proposals/paste', { text: answer(recipeId) });
    expect(pasted.status).toBe(201);
    const { id, accepted } = pasteProposalResponse.parse(pasted.body);
    expect(accepted).toBe(1);
    const preview = previewProposalResponse.parse(
      (await call('GET', `/api/plan/proposals/${id}`)).body,
    );
    expect(preview.from).toEqual({ channel: 'paste' });
  });

  it('finds no-slots and names every failure of a pasted answer', async () => {
    const past = await call('POST', '/api/assistant/context', {
      slots: [{ date: '2000-01-01', mealId: 'abend' }],
    });
    expect([past.status, code(past)]).toEqual([422, ['no-slots']]);
    const paste = (text: string) => call('POST', '/api/plan/proposals/paste', { text });
    expect(code(await paste('Nichts.'))).toEqual(['no-json']);
    expect(code(await paste('{ "a": }'))).toEqual(['bad-json']);
    expect(code(await paste('x'.repeat(65_537)))).toEqual(['too-large']);
    expect(code(await paste('{"a":1}'))).toContain('invalid');
    const unknown = await paste(answer('00000000-0000-4000-8000-000000000999'));
    expect([unknown.status, code(unknown)]).toEqual([422, ['nothing-left']]);
  });

  it('refuses a body over 70 000 bytes with 413', async () => {
    expect(
      (await call('POST', '/api/plan/proposals/paste', { text: 'x'.repeat(70_001) })).status,
    ).toBe(413);
  });
});
