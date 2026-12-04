// Tests the plan proposal endpoints over real HTTP with a session: 401, plan places, list, preview, apply, discard (P9, ADR-019).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedFoods } from '../../app/foods.ts';
import {
  applyProposalResponse,
  createProposalResponse,
  listProposalsResponse,
  previewProposalResponse,
} from '../../domain/contract/proposals.ts';
import { replanResponse } from '../../domain/contract/replan.ts';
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
  return { status: response.status, body: await response.json() };
}

const draft = (title: string) => ({
  recipe: {
    title,
    basis: { kind: 'person' },
    ingredients: [{ amount: 100, unit: 'g', name: 'Zwiebel', foodId: 'zwiebel' }],
    steps: ['Kochen.'],
    tags: [],
    source: { kind: 'editor' },
    reviewNotes: [],
  },
});
const ID = '00000000-0000-4000-8000-000000000001';
const slots = [
  { date: '2099-03-02', mealId: 'abend' },
  { date: '2099-03-03', mealId: 'abend' },
];

describe('plan proposals over HTTP', () => {
  it('answers 401 without a session on every endpoint', async () => {
    const endpoints: [string, string, unknown?][] = [
      ['POST', '/api/plan/proposals', { slots }],
      ['GET', '/api/plan/proposals'],
      ['GET', `/api/plan/proposals/${ID}`],
      ['POST', `/api/plan/proposals/${ID}/apply`, { accept: [0] }],
      ['DELETE', `/api/plan/proposals/${ID}?version=1`],
      ['POST', `/api/plan/${ID}/replan`, { replacement: null }],
    ];
    for (const [method, path, body] of endpoints) {
      expect(await call(method, path, body, false)).toEqual({
        status: 401,
        body: { error: 'unauthorized' },
      });
    }
  });

  it('plans places, lists, previews, applies one and discards another', async () => {
    for (const title of ['Suppe eins', 'Suppe zwei']) {
      expect((await call('POST', '/api/recipes', draft(title))).status).toBe(201);
    }
    const created = await call('POST', '/api/plan/proposals', { slots });
    expect(created.status).toBe(201);
    const made = createProposalResponse.parse(created.body);
    expect(made.proposal?.changes).toHaveLength(2);
    const list = listProposalsResponse.parse((await call('GET', '/api/plan/proposals')).body);
    expect(list.proposals.map((p) => p.id)).toEqual([made.id]);
    const preview = previewProposalResponse.parse(
      (await call('GET', `/api/plan/proposals/${made.id ?? ''}`)).body,
    );
    expect(preview.changes).toHaveLength(2);

    const applied = await call('POST', `/api/plan/proposals/${made.id ?? ''}/apply`, {
      accept: [1],
    });
    expect(applied.status).toBe(200);
    expect(applyProposalResponse.parse(applied.body)).toMatchObject({ applied: 1 });
    expect((await call('GET', '/api/plan?from=2099-03-02&to=2099-03-03')).body).toMatchObject({
      entries: [{ entry: { date: '2099-03-03', origin: 'auto' } }],
    });

    const again = createProposalResponse.parse(
      (await call('POST', '/api/plan/proposals', { slots })).body,
    );
    expect(again.dropped).toEqual([{ ...slots[1], code: 'slot-taken' }]);
    expect((await call('DELETE', `/api/plan/proposals/${again.id ?? ''}`)).status).toBe(400);
    expect(
      (
        await call(
          'DELETE',
          `/api/plan/proposals/${again.id ?? ''}?version=${String(again.version)}`,
        )
      ).status,
    ).toBe(200);
    expect(listProposalsResponse.parse((await call('GET', '/api/plan/proposals')).body)).toEqual({
      proposals: [],
    });
  });

  it('applies a handed-in proposal and refuses a bad one', async () => {
    const proposal = {
      format: 'smutje.plan-proposal',
      version: 1,
      source: 'external',
      changes: [{ op: 'add', date: '2099-03-05', mealId: 'abend', text: 'Pizza' }],
    };
    const applied = await call('POST', '/api/plan/proposals/apply', {
      proposal,
      entryVersions: {},
      accept: [0],
    });
    expect(applied.body).toMatchObject({ applied: 1 });
    expect((await call('GET', '/api/plan?from=2099-03-05&to=2099-03-05')).body).toMatchObject({
      entries: [{ entry: { text: 'Pizza', origin: 'manual' } }],
    });
    const bad = await call('POST', '/api/plan/proposals/apply', {
      proposal: { ...proposal, version: 2 },
      entryVersions: {},
      accept: [0],
    });
    expect(bad.status).toBe(400);
  });

  it('replans an entry, applies the first variant and refuses bad requests', async () => {
    const pizza = { date: '2099-03-09', mealId: 'abend', text: 'Lasagne', persons: 2 };
    const created = await call('POST', '/api/plan', { entry: pizza });
    const { id } = created.body as { id: string };
    const replanned = await call('POST', `/api/plan/${id}/replan`, {
      replacement: { text: 'Pizza essen gehen' },
    });
    expect(replanned.status).toBe(200);
    const [first] = replanResponse.parse(replanned.body).variants;
    expect(first?.kind).toBe('drop');
    const applied = await call('POST', '/api/plan/proposals/apply', {
      proposal: first?.proposal,
      entryVersions: first?.entryVersions,
      accept: [0, 1],
      allowEntryIds: [id],
    });
    expect(applied.body).toMatchObject({ applied: 2 });
    expect((await call('GET', '/api/plan?from=2099-03-09&to=2099-03-09')).body).toMatchObject({
      entries: [{ entry: { text: 'Pizza essen gehen', origin: 'manual' } }],
    });
    expect((await call('POST', `/api/plan/${ID}/replan`, { replacement: null })).body).toEqual({
      error: 'invalid',
      findings: [{ level: 'error', path: 'entryId', code: 'unknown-entry' }],
    });
    expect((await call('POST', `/api/plan/${id}/replan`, { replacement: '' })).status).toBe(400);
  });
});
