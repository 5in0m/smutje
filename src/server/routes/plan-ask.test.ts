// Tests „Frag Smutje“ over real HTTP with an invented AI client and answer: 401, 400, switched off, a question answered as comment, no key in any answer (M6, ADR-039, ADR-029).
import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { planAskResponse } from '../../domain/contract/plan-ask.ts';
import type { AiClient } from '../../domain/ports.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { checkDataKey } from '../../storage/sqlite/key-check.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import { createAppServer } from '../app.ts';
import { createPasswordHasher } from '../auth/password.ts';
import { createAppData } from '../data.ts';
import { createRoutes } from '../start.ts';

const CODE = 'TEST-TEST-2345-6789';
const KEY = 'sk-erfunden-geheim-ask-0123456789';
const ANSWER = readFileSync(
  new URL('../../importers/ai/fixtures/plan-wish-comment.json', import.meta.url),
  'utf8',
);
let server: Server;
let origin: string;
let cookie: string;
const bodies: string[] = [];

const client: AiClient = {
  complete: () =>
    Promise.resolve({
      ok: true,
      content: ANSWER,
      costMicroUsd: 10,
      inputTokens: 1,
      outputTokens: 1,
    }),
  listModels: () => Promise.resolve({ ok: true, json: { data: [] } }),
};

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
  const text = await response.text();
  bodies.push(text);
  return { status: response.status, body: JSON.parse(text) as unknown };
}

beforeAll(async () => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const key = new Uint8Array(32).fill(9);
  checkDataKey(db, createDataCipher(key));
  const data = createAppData(db, key, createPasswordHasher(1024));
  server = createAppServer({
    routes: createRoutes(data, { setupCode: CODE, publicUrl: undefined, aiClient: client }),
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

const today = new Date().toISOString().slice(0, 10);
const wish = {
  wish: 'Was koche ich mit dem restlichen Kürbis?',
  slots: [{ date: today, mealId: 'abend' }],
};

describe('POST /api/plan/ask', () => {
  it('needs a session and a fitting body', async () => {
    expect((await call('POST', '/api/plan/ask', wish, false)).status).toBe(401);
    expect((await call('POST', '/api/plan/ask', { ...wish, wish: '  ' })).status).toBe(400);
    expect((await call('POST', '/api/plan/ask', { ...wish, extra: 1 })).status).toBe(400);
  });

  it('finds ai-planning-off while „Planen mit KI“ is off', async () => {
    const off = await call('POST', '/api/plan/ask', wish);
    expect(off).toEqual({
      status: 422,
      body: {
        error: 'invalid',
        findings: [{ level: 'error', path: 'aiPlanning', code: 'ai-planning-off' }],
      },
    });
  });

  it('answers no-key without a key, and the comment of the AI with one', async () => {
    expect((await call('PUT', '/api/ai/planning', { on: true })).status).toBe(200);
    const noKey = await call('POST', '/api/plan/ask', wish);
    expect(planAskResponse.parse(noKey.body)).toEqual({ ok: false, reason: 'no-key' });
    expect((await call('PUT', '/api/ai/key', { key: KEY })).status).toBe(200);
    const answer = await call('POST', '/api/plan/ask', wish);
    expect(answer.status).toBe(200);
    expect(planAskResponse.parse(answer.body)).toMatchObject({
      ok: true,
      id: null,
      proposal: null,
      dropped: 0,
    });
  });

  it('never sends the key of the AI in any answer', () => {
    expect(bodies.length).toBeGreaterThan(5);
    for (const body of bodies) expect(body).not.toContain(KEY);
  });
});
