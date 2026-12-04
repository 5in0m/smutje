// Tests the MCP access over real HTTP with invented keys: both protocol versions, rights per template, limits, and a log without content (ADR-036).
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedFoods } from '../../app/foods.ts';
import { createRecipe } from '../../app/recipes.ts';
import { createKeyResponse } from '../../domain/contract/keys.ts';
import { createDataCipher } from '../../storage/crypto/data-cipher.ts';
import { migrate, openDatabase } from '../../storage/sqlite/database.ts';
import { checkDataKey } from '../../storage/sqlite/key-check.ts';
import { migrations } from '../../storage/sqlite/migrations.ts';
import { createAppServer } from '../app.ts';
import { createPasswordHasher } from '../auth/password.ts';
import { createAppData, type AppData } from '../data.ts';
import { createRoutes } from '../start.ts';
import { mcpRoutes } from './mcp.ts';

const CODE = 'TEST-TEST-2345-6789';
const TITLE = 'Geheime Kürbissuppe';
const RECIPE_ID = '00000000-0000-4000-8000-00000000c001';
const BIG_ID = '00000000-0000-4000-8000-00000000c002';
const MODERN = '2026-07-28';
let server: Server;
let origin: string;
let cookie: string;
let data: AppData;
let now = 1_000_000;
const lines: string[] = [];

beforeAll(async () => {
  const db = openDatabase(':memory:');
  migrate(db, migrations);
  const key = new Uint8Array(32).fill(7);
  checkDataKey(db, createDataCipher(key));
  data = createAppData(db, key, createPasswordHasher(1024));
  const ctx = { by: 'system', now: '2026-11-25T10:00:00.000Z', newId: () => RECIPE_ID };
  seedFoods(data.documents, ctx);
  const created = createRecipe(data.documents, ctx, {
    title: TITLE,
    basis: { kind: 'person' },
    ingredients: [{ amount: 200, unit: 'g', name: 'Kürbis' }],
    steps: ['Kochen.'],
    tags: ['Suppe'],
    source: { kind: 'editor' },
    reviewNotes: [],
  });
  if (!created.ok) throw new Error(created.reason);
  const big = createRecipe(
    data.documents,
    { ...ctx, newId: () => BIG_ID },
    {
      title: 'Lang',
      basis: { kind: 'person' },
      ingredients: [],
      steps: Array.from({ length: 60 }, () => 'x'.repeat(5000)),
      tags: [],
      source: { kind: 'editor' },
      reviewNotes: [],
    },
  );
  if (!big.ok) throw new Error(big.reason);
  server = createAppServer({
    routes: createRoutes(data, {
      setupCode: CODE,
      publicUrl: undefined,
      clock: () => now,
      // A fixed day: „Geheime Kürbissuppe“ is in season in November, not on the real day of a run.
      today: () => '2026-11-25',
      log: (line) => lines.push(line),
    }),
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

async function newKey(template: string, name = 'Claude'): Promise<{ id: string; secret: string }> {
  const response = await fetch(`${origin}/api/keys`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ name, template }),
  });
  const created = createKeyResponse.parse(await response.json());
  return { id: created.key.id, secret: created.secret };
}

function post(body: unknown, headers: Record<string, string>): Promise<Response> {
  return fetch(`${origin}/api/mcp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const bearer = (secret: string) => ({ Authorization: `Bearer ${secret}` });
const rpc = (id: number, method: string, params?: object) =>
  params === undefined ? { jsonrpc: '2.0', id, method } : { jsonrpc: '2.0', id, method, params };
const meta = {
  _meta: {
    'io.modelcontextprotocol/protocolVersion': MODERN,
    'io.modelcontextprotocol/clientCapabilities': {},
  },
};

/** A request of 2026-07-28 with headers and `_meta` as the specification asks. */
function modern(secret: string, id: number, method: string, params: Record<string, unknown> = {}) {
  const headers: Record<string, string> = {
    ...bearer(secret),
    'MCP-Protocol-Version': MODERN,
    'Mcp-Method': method,
  };
  if (typeof params['name'] === 'string') headers['Mcp-Name'] = params['name'];
  return post(rpc(id, method, { ...params, ...meta }), headers);
}

describe('version 2025-11-25 with initialize', () => {
  let secret = '';
  beforeAll(async () => {
    secret = (await newKey('assistant-read')).secret;
  });

  it('answers initialize with version, tools and German instructions', async () => {
    const response = await post(
      rpc(1, 'initialize', {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'x', version: '1' },
      }),
      bearer(secret),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(response.headers.get('mcp-session-id')).toBeNull();
    const body = (await response.json()) as { result: Record<string, unknown> };
    expect(body.result).toMatchObject({
      protocolVersion: '2025-11-25',
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'smutje', title: 'Smutje' },
    });
    expect(body.result['instructions']).toContain('Rezepte suchen und lesen');
  });

  it('takes notifications/initialized with 202 and no body', async () => {
    const response = await post(
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      {
        ...bearer(secret),
        'MCP-Protocol-Version': '2025-11-25',
      },
    );
    expect(response.status).toBe(202);
    expect(await response.text()).toBe('');
  });

  it('lists the reading tools with object schemas', async () => {
    const response = await post(rpc(2, 'tools/list'), {
      ...bearer(secret),
      'MCP-Protocol-Version': '2025-11-25',
    });
    const body = (await response.json()) as {
      result: { tools: { name: string; inputSchema: { type: string } }[] };
    };
    expect(body.result.tools.map((tool) => tool.name)).toEqual([
      'search_recipes',
      'get_recipe',
      'list_foods',
      'get_household',
      'get_pantry',
      'get_plan',
      'get_shopping_list',
    ]);
    expect(body.result.tools.every((tool) => tool.inputSchema.type === 'object')).toBe(true);
  });

  it('reads a recipe', async () => {
    const response = await post(
      rpc(3, 'tools/call', { name: 'get_recipe', arguments: { id: RECIPE_ID } }),
      bearer(secret),
    );
    const body = (await response.json()) as {
      result: { structuredContent: { title: string }; isError: boolean };
    };
    expect(body.result.structuredContent.title).toBe(TITLE);
    expect(body.result.isError).toBe(false);
  });

  it('answers ping, an unknown method with -32601 and an unknown tool with -32602', async () => {
    expect(await (await post(rpc(4, 'ping'), bearer(secret))).json()).toEqual({
      jsonrpc: '2.0',
      id: 4,
      result: {},
    });
    const unknown = await post(rpc(5, 'resources/list'), bearer(secret));
    expect(unknown.status).toBe(200);
    expect(await unknown.json()).toMatchObject({ id: 5, error: { code: -32601 } });
    const tool = await post(
      rpc(6, 'tools/call', { name: 'delete_all', arguments: {} }),
      bearer(secret),
    );
    expect(await tool.json()).toMatchObject({ id: 6, error: { code: -32602 } });
  });

  it('answers a wrong input as a tool error the AI can read', async () => {
    const response = await post(
      rpc(7, 'tools/call', { name: 'search_recipes', arguments: { limit: 99 } }),
      bearer(secret),
    );
    const body = (await response.json()) as {
      result: { isError: boolean; content: { text: string }[] };
    };
    expect(body.result.isError).toBe(true);
    expect(body.result.content[0]?.text).toBe('Die Eingabe passt nicht: limit.');
  });

  it('answers a recipe over 256 KiB as too-large', async () => {
    const response = await post(
      rpc(9, 'tools/call', { name: 'get_recipe', arguments: { id: BIG_ID } }),
      bearer(secret),
    );
    expect(await response.json()).toMatchObject({
      result: {
        isError: true,
        content: [{ text: 'Die Antwort wäre zu groß. Bitte enger suchen.' }],
      },
    });
  });

  it('answers an unknown recipe with not-found', async () => {
    const response = await post(
      rpc(8, 'tools/call', {
        name: 'get_recipe',
        arguments: { id: '00000000-0000-4000-8000-000000000999' },
      }),
      bearer(secret),
    );
    expect(await response.json()).toMatchObject({
      result: { isError: true, content: [{ text: 'Das gibt es in Smutje nicht.' }] },
    });
  });
});

describe('version 2026-07-28 without sessions', () => {
  let secret = '';
  beforeAll(async () => {
    secret = (await newKey('assistant-propose')).secret;
  });

  it('answers server/discover', async () => {
    const response = await modern(secret, 1, 'server/discover');
    expect(response.status).toBe(200);
    const body = (await response.json()) as { result: Record<string, unknown> };
    expect(body.result).toMatchObject({
      resultType: 'complete',
      supportedVersions: [MODERN],
      capabilities: { tools: { listChanged: false } },
      cacheScope: 'private',
      _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'smutje' } },
    });
    expect(typeof body.result['ttlMs']).toBe('number');
  });

  it('searches recipes and marks the result complete', async () => {
    const response = await modern(secret, 2, 'tools/call', {
      name: 'search_recipes',
      arguments: { query: 'kürbis' },
    });
    const body = (await response.json()) as {
      result: {
        resultType: string;
        structuredContent: { recipes: { title: string; inSeason: boolean }[] };
      };
    };
    expect(body.result.resultType).toBe('complete');
    expect(body.result.structuredContent.recipes).toEqual([
      expect.objectContaining({ title: TITLE, inSeason: true }),
    ]);
  });

  it('answers an unknown method with 404 and -32601', async () => {
    const response = await modern(secret, 3, 'initialize');
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { code: -32601 } });
  });

  it.each([
    ['a method header that differs', { 'Mcp-Method': 'tools/list' }, -32020],
    ['a name header that differs', { 'Mcp-Name': 'get_recipe' }, -32020],
  ])('refuses %s with 400', async (_, override, code) => {
    const body = rpc(4, 'tools/call', { name: 'search_recipes', arguments: {}, ...meta });
    const response = await post(body, {
      ...bearer(secret),
      'MCP-Protocol-Version': MODERN,
      'Mcp-Method': 'tools/call',
      'Mcp-Name': 'search_recipes',
      ...override,
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ id: 4, error: { code } });
  });

  it('refuses a request with _meta but without version header, and one without _meta', async () => {
    const noHeader = await post(rpc(5, 'tools/list', meta), {
      ...bearer(secret),
      'Mcp-Method': 'tools/list',
    });
    expect(noHeader.status).toBe(400);
    expect(await noHeader.json()).toMatchObject({ error: { code: -32020 } });
    const noMeta = await post(rpc(6, 'tools/list'), {
      ...bearer(secret),
      'MCP-Protocol-Version': MODERN,
      'Mcp-Method': 'tools/list',
    });
    expect(noMeta.status).toBe(400);
    expect(await noMeta.json()).toMatchObject({ error: { code: -32602 } });
  });

  it('refuses an unknown version with -32022 and the supported ones', async () => {
    const response = await post(rpc(7, 'tools/list'), {
      ...bearer(secret),
      'MCP-Protocol-Version': '1999-01-01',
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { code: -32022, data: { supported: [MODERN, '2025-11-25'], requested: '1999-01-01' } },
    });
  });
});

describe('access', () => {
  it('refuses a shortcut key with 403', async () => {
    const { secret } = await newKey('shortcut-import');
    const response = await post(rpc(1, 'tools/list'), bearer(secret));
    expect(response.status).toBe(403);
  });

  it('refuses a valid session cookie without key with 403', async () => {
    const response = await post(rpc(1, 'tools/list'), { Cookie: cookie });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'forbidden' });
  });

  it('refuses a revoked key with 401', async () => {
    const { id, secret } = await newKey('assistant-read');
    await fetch(`${origin}/api/keys/${id}`, { method: 'DELETE', headers: { Cookie: cookie } });
    expect((await post(rpc(1, 'tools/list'), bearer(secret))).status).toBe(401);
  });

  it('answers GET with 405 and Allow: POST', async () => {
    const { secret } = await newKey('assistant-read');
    const response = await fetch(`${origin}/api/mcp`, { headers: bearer(secret) });
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('POST');
  });

  it('answers broken JSON with -32700 and a batch with -32600', async () => {
    const { secret } = await newKey('assistant-read');
    const broken = await post('{"jsonrpc":', bearer(secret));
    expect(broken.status).toBe(400);
    expect(await broken.json()).toEqual({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: 'Parse error' },
    });
    const batch = await post([rpc(1, 'ping'), rpc(2, 'ping')], bearer(secret));
    expect(batch.status).toBe(400);
    expect(await batch.json()).toMatchObject({ id: null, error: { code: -32600 } });
  });

  it('refuses the 61st call in a minute with 429 and Retry-After', async () => {
    const { secret } = await newKey('assistant-read');
    now = 5_000_000;
    for (let n = 0; n < 60; n += 1) {
      expect((await post(rpc(n, 'ping'), bearer(secret))).status).toBe(200);
    }
    const refused = await post(rpc(60, 'ping'), bearer(secret));
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get('retry-after'))).toBeGreaterThan(0);
    now += 60_000;
    expect((await post(rpc(61, 'ping'), bearer(secret))).status).toBe(200);
  });
});

describe('propose_plan', () => {
  const FUTURE = '2099-01-05';
  const proposal = (changes: object[]) => ({
    format: 'smutje.plan-proposal',
    version: 1,
    changes,
  });
  const call = (secret: string, id: number, args: object) =>
    post(rpc(id, 'tools/call', { name: 'propose_plan', arguments: args }), bearer(secret));

  it('is hidden from assistant-read and unknown to its call', async () => {
    const { secret } = await newKey('assistant-read');
    const list = (await (await post(rpc(1, 'tools/list'), bearer(secret))).json()) as {
      result: { tools: { name: string }[] };
    };
    expect(list.result.tools.map((tool) => tool.name)).not.toContain('propose_plan');
    const response = await call(secret, 2, {
      proposal: proposal([{ op: 'add', date: FUTURE, mealId: 'abend', recipeId: RECIPE_ID }]),
    });
    expect(await response.json()).toMatchObject({ error: { code: -32602 } });
  });

  it('lists the meals of the household in its description', async () => {
    const { secret } = await newKey('assistant-propose');
    const list = (await (await post(rpc(1, 'tools/list'), bearer(secret))).json()) as {
      result: { tools: { name: string; description: string; annotations: object }[] };
    };
    const tool = list.result.tools.find((t) => t.name === 'propose_plan');
    expect(tool?.description).toContain('abend (');
    expect(tool?.annotations).toEqual({ readOnlyHint: false });
  });

  it('stores what fits, names what dropped, and the household sees it with its origin', async () => {
    const { secret } = await newKey('assistant-propose', 'Testschlüssel');
    const response = await call(secret, 3, {
      proposal: proposal([
        { op: 'add', date: FUTURE, mealId: 'abend', recipeId: RECIPE_ID },
        { op: 'add', date: FUTURE, mealId: 'abend', recipeId: BIG_ID.replace('c002', 'c0ff') },
      ]),
    });
    const body = (await response.json()) as {
      result: {
        isError: boolean;
        structuredContent: { proposalId: string; accepted: number; dropped: object[] };
      };
    };
    expect(body.result.isError).toBe(false);
    expect(body.result.structuredContent).toMatchObject({
      accepted: 1,
      dropped: [{ index: 1, code: 'unknown-recipe' }],
    });
    const { proposalId } = body.result.structuredContent;
    const listed = (await (
      await fetch(`${origin}/api/plan/proposals`, { headers: { Cookie: cookie } })
    ).json()) as { proposals: { id: string; source: string }[] };
    expect(listed.proposals).toContainEqual(
      expect.objectContaining({ id: proposalId, source: 'external' }),
    );
    const preview = (await (
      await fetch(`${origin}/api/plan/proposals/${proposalId}`, { headers: { Cookie: cookie } })
    ).json()) as { from: object };
    expect(preview.from).toEqual({ channel: 'mcp', keyName: 'Testschlüssel' });
  });

  it('answers with a tool error when nothing fits or the source is named', async () => {
    const { secret } = await newKey('assistant-propose');
    const past = await call(secret, 4, {
      proposal: proposal([{ op: 'add', date: '2000-01-03', mealId: 'abend', text: 'Brot' }]),
    });
    expect(await past.json()).toMatchObject({
      result: { isError: true, content: [{ text: 'Keine Änderung passte zum Bestand: past.' }] },
    });
    const named = await call(secret, 5, {
      proposal: {
        ...proposal([{ op: 'add', date: FUTURE, mealId: 'abend', text: 'Brot' }]),
        source: 'planner',
      },
    });
    expect(await named.json()).toMatchObject({ result: { isError: true } });
  });
});

describe('areas', () => {
  const call = (secret: string, id: number, name: string, args: object = {}) =>
    post(rpc(id, 'tools/call', { name, arguments: args }), bearer(secret));
  const toolNames = async (secret: string): Promise<string[]> => {
    const list = (await (await post(rpc(1, 'tools/list'), bearer(secret))).json()) as {
      result: { tools: { name: string }[] };
    };
    return list.result.tools.map((tool) => tool.name);
  };
  async function switchAreas(areas: Record<string, boolean>): Promise<number> {
    const current = (await (
      await fetch(`${origin}/api/settings/household`, { headers: { Cookie: cookie } })
    ).json()) as { settings: object; version: number | null };
    const response = await fetch(`${origin}/api/settings/household`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        settings: { ...current.settings, assistant: areas },
        version: current.version,
      }),
    });
    return response.status;
  }
  const allOn = { pantry: true, plan: true, shopping: true, diet: true };

  it('reads pantry, plan, shopping list, household and foods', async () => {
    const { secret } = await newKey('assistant-read');
    for (const [index, name] of [
      'get_pantry',
      'get_plan',
      'get_shopping_list',
      'get_household',
      'list_foods',
    ].entries()) {
      const body = (await (await call(secret, index + 2, name)).json()) as {
        result: { isError: boolean };
      };
      expect(body.result.isError).toBe(false);
    }
    const plan = (await (
      await call(secret, 9, 'get_plan', { from: '2026-11-25', to: '2027-02-01' })
    ).json()) as { result: { isError: boolean; content: { text: string }[] } };
    expect(plan.result).toMatchObject({
      isError: true,
      content: [
        { text: 'Der Zeitraum ist zu lang (höchstens 42 Tage) oder endet vor seinem Anfang.' },
      ],
    });
  });

  it('hides the pantry once admin switches it off and refuses a call with area-off', async () => {
    const { secret } = await newKey('assistant-read');
    expect(await toolNames(secret)).toContain('get_pantry');
    expect(await switchAreas({ ...allOn, pantry: false })).toBe(200);
    const names = await toolNames(secret);
    expect(names).not.toContain('get_pantry');
    expect(names).toContain('get_plan');
    expect(await (await call(secret, 3, 'get_pantry')).json()).toMatchObject({
      result: {
        isError: true,
        content: [{ text: 'Der Haushalt hat diesen Bereich für KI-Assistenten abgeschaltet.' }],
      },
    });
    expect(await switchAreas(allOn)).toBe(200);
    expect(await toolNames(secret)).toContain('get_pantry');
  });

  it('leaves out the diet when it is switched off', async () => {
    const { secret } = await newKey('assistant-read');
    expect(await switchAreas({ ...allOn, diet: false })).toBe(200);
    const body = (await (await call(secret, 4, 'get_household')).json()) as {
      result: { structuredContent: object };
    };
    expect(body.result.structuredContent).not.toHaveProperty('diet');
    expect(await switchAreas(allOn)).toBe(200);
  });
});

it('logs one line per call without title, search text or key', () => {
  expect(lines.length).toBeGreaterThan(10);
  expect(
    lines.some((line) => /^mcp tools\/call get_recipe key=smk_.{4}… status=ok 0ms$/.test(line)),
  ).toBe(true);
  for (const line of lines) {
    expect(line).toMatch(/^mcp \S+ \S+ key=smk_.{4}… status=\S+ \d+ms$/);
    expect(line).not.toContain('Kürbis');
    expect(line).not.toContain('kürbis');
    expect(line).not.toMatch(/smk_[A-Za-z0-9_-]{5}/);
  }
  expect(lines.some((line) => line.includes('status=error'))).toBe(true);
  expect(lines.some((line) => line.includes('status=429'))).toBe(true);
});

it('answers a call over the time limit with -32603 timeout', async () => {
  const logged: string[] = [];
  const [route] = mcpRoutes({
    documents: data.documents,
    today: () => '2026-11-25',
    version: '0.0.0',
    log: (line) => logged.push(line),
    timeoutMs: 5,
    handle: () => new Promise(() => undefined),
  });
  const answer = await route?.handler({
    method: 'POST',
    path: '/api/mcp',
    params: {},
    query: new URLSearchParams(),
    headers: {},
    body: rpc(1, 'tools/list'),
    session: {
      accountId: 'a',
      personId: 'p',
      role: 'member',
      via: 'key',
      key: { id: 'k', name: 'Claude', hint: 'smk_abcd…', template: 'assistant-read' },
    },
  });
  expect(answer).toEqual({
    status: 200,
    body: { jsonrpc: '2.0', id: 1, error: { code: -32603, message: 'timeout' } },
  });
  expect(logged).toEqual([
    expect.stringMatching(/^mcp tools\/list - key=smk_abcd… status=-32603 \d+ms$/),
  ]);
});

describe('add_recipe', () => {
  const call = (secret: string, id: number, args: object) =>
    post(rpc(id, 'tools/call', { name: 'add_recipe', arguments: args }), bearer(secret));
  const recipe = {
    title: 'Chat-Eintopf',
    basis: { kind: 'person' },
    ingredients: [{ amount: 200, unit: 'ml', name: 'Vollmilch' }],
    steps: ['Kochen.'],
    tags: [],
  };

  it('is hidden from assistant-read and unknown to its call', async () => {
    const { secret } = await newKey('assistant-read');
    const list = (await (await post(rpc(1, 'tools/list'), bearer(secret))).json()) as {
      result: { tools: { name: string }[] };
    };
    expect(list.result.tools.map((tool) => tool.name)).not.toContain('add_recipe');
    expect(await (await call(secret, 2, { recipe })).json()).toMatchObject({
      error: { code: -32602 },
    });
  });

  it('saves a recipe for review with assistant-propose', async () => {
    const { secret } = await newKey('assistant-propose');
    const body = (await (await call(secret, 3, { recipe })).json()) as {
      result: { isError: boolean; structuredContent: { status: string; title: string } };
    };
    expect(body.result.isError).toBe(false);
    expect(body.result.structuredContent).toMatchObject({ status: 'saved', title: 'Chat-Eintopf' });
  });
});
