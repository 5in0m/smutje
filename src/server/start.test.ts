// Tests the start: data file, daily backup, running marker, pruning of old changes, setup code in the log, refusal of a wrong data key (ADR-007, ADR-033).
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { getFood } from '../app/foods.ts';
import { foodCatalog } from '../domain/foods/catalog.de.ts';
import { previousDefaults } from '../domain/foods/catalog/previous.ts';
import type { ServerConfig } from './config.ts';
import { RUNNING_FILE } from './running.ts';
import { startServer } from './start.ts';

let dir: string;
let config: ServerConfig;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'smutje-start-'));
  config = {
    port: 0,
    host: '127.0.0.1',
    dataDir: path.join(dir, 'data'),
    staticDir: dir,
    dataKey: new Uint8Array(32).fill(1),
    setupCode: 'TEST-TEST-2345-6789',
  };
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

it('creates the database and a backup and logs the setup code', async () => {
  const lines: string[] = [];
  const started = await startServer(config, { hasherCost: 1024, log: (line) => lines.push(line) });
  await started.close();
  expect(existsSync(path.join(config.dataDir, 'smutje.db'))).toBe(true);
  expect(readdirSync(path.join(config.dataDir, 'backups'))).toEqual([
    expect.stringMatching(/^smutje-\d{4}-\d{2}-\d{2}\.db$/),
  ]);
  expect(lines).toEqual([
    `Foods added: ${String(foodCatalog.length)}`,
    'Setup code: TEST-TEST-2345-6789',
  ]);
});

it('makes up a setup code when none is configured', async () => {
  const lines: string[] = [];
  const withoutCode: ServerConfig = { ...config };
  delete withoutCode.setupCode;
  const started = await startServer(withoutCode, {
    hasherCost: 1024,
    log: (line) => lines.push(line),
  });
  await started.close();
  expect(lines).toEqual([
    expect.stringMatching(/^Foods added: /),
    expect.stringMatching(/^Setup code: [A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){3}$/),
  ]);
});

it('refuses a second start with another data key on the same file', async () => {
  await (await startServer(config, { hasherCost: 1024, log: () => undefined })).close();
  await expect(
    startServer({ ...config, dataKey: new Uint8Array(32).fill(2) }, { log: () => undefined }),
  ).rejects.toThrow('SMUTJE_DATA_KEY does not match this database.');
  // The right key still works.
  await (await startServer(config, { hasherCost: 1024, log: () => undefined })).close();
});

it('adds the default foods at the first start only', async () => {
  const first: string[] = [];
  const started = await startServer(config, { hasherCost: 1024, log: (line) => first.push(line) });
  const count = started.data.documents.list('food').length;
  await started.close();
  expect(count).toBe(foodCatalog.length);
  expect(first).toContain(`Foods added: ${String(foodCatalog.length)}`);
  const second: string[] = [];
  await (await startServer(config, { hasherCost: 1024, log: (line) => second.push(line) })).close();
  expect(second.some((line) => line.startsWith('Foods added'))).toBe(false);
});

it('replays an earlier default and logs it as updated', async () => {
  const first = await startServer(config, { hasherCost: 1024, log: () => undefined });
  const old = previousDefaults.find((food) => food.id === 'chips');
  const version = getFood(first.data.documents, 'chips')?.version ?? 0;
  first.data.documents.write({ command: 'test.old', by: 'crew', at: '2026-11-19T10:00:00.000Z' }, [
    { type: 'put', kind: 'food', id: 'chips', expectedVersion: version, data: old },
  ]);
  await first.close();
  const lines: string[] = [];
  const second = await startServer(config, { hasherCost: 1024, log: (line) => lines.push(line) });
  const name = getFood(second.data.documents, 'chips')?.food.name;
  await second.close();
  expect(lines).toContain('Foods updated: 1');
  expect(name).toBe('Kartoffelchips');
});

it('moves a staple to the minimum stock and logs only counts', async () => {
  const first = await startServer(config, { hasherCost: 1024, log: () => undefined });
  const item = {
    id: '00000000-0000-4000-8000-000000000501',
    name: 'Salz',
    foodId: 'salz',
    locationId: 'vorratsschrank',
    staple: true,
  };
  first.data.documents.write({ command: 'test.old', by: 'crew', at: '2026-11-19T10:00:00.000Z' }, [
    { type: 'put', kind: 'pantry-item', id: item.id, expectedVersion: null, data: item },
  ]);
  await first.close();
  const lines: string[] = [];
  const second = await startServer(config, { hasherCost: 1024, log: (line) => lines.push(line) });
  const keep = getFood(second.data.documents, 'salz')?.food.keep;
  await second.close();
  expect(lines).toContain('Staples moved: 1 foods, 1 items');
  expect(keep).toEqual({});
});

it('writes smutje.running while the server runs and removes it on close', async () => {
  const started = await startServer(config, { hasherCost: 1024, log: () => undefined });
  expect(existsSync(path.join(config.dataDir, RUNNING_FILE))).toBe(true);
  await started.close();
  expect(existsSync(path.join(config.dataDir, RUNNING_FILE))).toBe(false);
});

it('prunes change entries older than 30 days at the start', async () => {
  const first = await startServer(config, { hasherCost: 1024, log: () => undefined });
  const recent = first.data.documents.lastSeq();
  first.data.db
    .prepare(
      "INSERT INTO changes (tx, at, by, command, kind, id, version) VALUES (1, '2020-01-01T00:00:00.000Z', 'test', 'recipe.create', 'recipe', 'alt', 1)",
    )
    .run();
  await first.close();
  const lines: string[] = [];
  const second = await startServer(config, { hasherCost: 1024, log: (line) => lines.push(line) });
  const left = second.data.db.prepare("SELECT COUNT(*) AS n FROM changes WHERE id = 'alt'").get();
  const kept = second.data.db.prepare('SELECT COUNT(*) AS n FROM changes').get();
  await second.close();
  expect(lines).toContain('Changes pruned: 1');
  expect(left?.['n']).toBe(0);
  expect(kept?.['n']).toBe(recent);
});
