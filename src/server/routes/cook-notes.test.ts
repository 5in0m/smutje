// Tests the cooking note endpoints over real HTTP with an invented AI client and answer: 401, preview, apply, conflict, save as note, no key in any answer (N2, ADR-029).
import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cookNotesPreviewResponse } from '../../domain/contract/cook-notes.ts';
import { recipeResponse, writeResponse } from '../../domain/contract/recipes.ts';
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
const KEY = 'sk-erfunden-geheim-notes-0123456789';
const ANSWER = readFileSync(
  new URL('../../importers/ai/fixtures/notes-half.json', import.meta.url),
  'utf8',
);
let server: Server;
let origin: string;
let cookie: string;
let recipeId: string;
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
  const created = await call('POST', '/api/recipes', {
    recipe: {
      title: 'Erfundener Apfelkuchen',
      basis: { kind: 'person' },
      ingredients: [
        { name: 'Mehl', amount: 100, unit: 'g' },
        { name: 'Äpfel', amount: 1, unit: 'stueck' },
        { name: 'Zucker', amount: 50, unit: 'g' },
      ],
      steps: ['Teig rühren.', 'Äpfel schneiden.', 'Backen.'],
      tags: [],
      source: { kind: 'editor' },
      reviewNotes: [],
    },
  });
  recipeId = writeResponse.parse(created.body).id ?? '';
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

describe('cooking note routes', () => {
  it('need a session', async () => {
    const path = `/api/recipes/${recipeId}/notes/preview`;
    expect((await call('POST', path, { text: 'x' }, false)).status).toBe(401);
  });

  it('answer no-key before the AI is set up, and 400 for an empty text', async () => {
    const path = `/api/recipes/${recipeId}/notes/preview`;
    expect((await call('POST', path, { text: '   ' })).status).toBe(400);
    const off = await call('POST', path, { text: 'Weniger Zucker' });
    expect(cookNotesPreviewResponse.parse(off.body)).toEqual({ ok: false, reason: 'no-key' });
  });

  it('preview, apply one change, conflict on the old version', async () => {
    expect((await call('PUT', '/api/ai/key', { key: KEY })).status).toBe(200);
    const preview = await call('POST', `/api/recipes/${recipeId}/notes/preview`, {
      text: 'Die Hälfte Zucker reicht.',
    });
    expect(preview.status).toBe(200);
    const parsed = cookNotesPreviewResponse.parse(preview.body);
    if (!parsed.ok) throw new Error('preview');
    expect(parsed.changes).toHaveLength(2);

    const apply = { version: parsed.version, changes: parsed.changes.slice(0, 1) };
    const applied = await call('POST', `/api/recipes/${recipeId}/notes/apply`, apply);
    expect(applied.status).toBe(200);
    const read = recipeResponse.parse((await call('GET', `/api/recipes/${recipeId}`)).body);
    expect(read.recipe.ingredients[2]?.amount).toBe(25);
    expect((await call('POST', `/api/recipes/${recipeId}/notes/apply`, apply)).status).toBe(409);
    const wrong = { version: read.version, changes: [{ kind: 'wish' }] };
    expect((await call('POST', `/api/recipes/${recipeId}/notes/apply`, wrong)).status).toBe(400);
  });

  it('saves a text as note with the date', async () => {
    const read = recipeResponse.parse((await call('GET', `/api/recipes/${recipeId}`)).body);
    const saved = await call('POST', `/api/recipes/${recipeId}/notes/append`, {
      version: read.version,
      text: 'Lecker.',
    });
    expect(saved.status).toBe(200);
    const after = recipeResponse.parse((await call('GET', `/api/recipes/${recipeId}`)).body);
    expect(after.recipe.kitchenNotes).toMatch(/^\d\d\.\d\d\.\d{4}: Lecker\.$/);
  });

  it('never sends the key of the AI in any answer', () => {
    expect(bodies.length).toBeGreaterThan(8);
    for (const body of bodies) expect(body).not.toContain(KEY);
  });
});
