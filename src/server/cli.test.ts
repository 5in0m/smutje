// Tests the server commands: generate-key, rotate-key, reset-password, add-account, list-accounts, demo-recipes, import-recipes, assign-foods, disconnect (ADR-004, ADR-007, ADR-010, ADR-031, ADR-033, ADR-040).
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { seedFoods } from '../app/foods.ts';
import { setGoogleClient } from '../app/google-connection.ts';
import { demoRecipes } from '../domain/model/demo.ts';
import { parseDataKey } from '../storage/crypto/data-cipher.ts';
import { runCli } from './cli.ts';
import { openAppData, StartError } from './data.ts';
import { RUNNING_FILE } from './running.ts';

let dir: string;
let env: Record<string, string>;
let out: string[];
let err: string[];
const io = {
  out: (line: string) => out.push(line),
  err: (line: string) => err.push(line),
};
const run = (...args: string[]) => runCli(args, env, io, { hasherCost: 1024 });

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'smutje-cli-'));
  env = { SMUTJE_DATA_DIR: dir, SMUTJE_DATA_KEY: 'A'.repeat(43) };
  out = [];
  err = [];
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('runCli', () => {
  it('generate-key prints 43 characters that parseDataKey accepts, without configuration', async () => {
    expect(await runCli(['generate-key'], {}, io)).toBe(0);
    expect(out).toHaveLength(1);
    expect(out[0]).toHaveLength(43);
    expect(parseDataKey(out[0] ?? '')).toBeDefined();
  });

  it('reset-password with an unknown login ends with exit code 1', async () => {
    expect(await run('reset-password', 'niemand')).toBe(1);
    expect(err).toEqual(['Unknown login: niemand']);
  });

  it('adds, lists and resets accounts', async () => {
    expect(await run('add-account', 'Maat', 'Maat')).toBe(0);
    expect(out[0]).toMatch(/^Account maat added\. Password: [A-Za-z2-9]{20}$/);
    expect(await run('list-accounts')).toBe(0);
    expect(out[1]).toMatch(/^maat\tmember\tMaat\t\d{4}-/);
    expect(await run('reset-password', 'MAAT')).toBe(0);
    expect(out[2]).toMatch(/^New password for maat: [A-Za-z2-9]{20}$/);
    expect(await run('add-account', 'maat', 'Noch einer')).toBe(1);
    expect(err).toEqual(['Cannot add the account: login-taken']);
  });

  it('demo-recipes loads seven recipes once', async () => {
    expect(await run('demo-recipes')).toBe(0);
    expect(out).toEqual(['7 demo recipes loaded']);
    expect(await run('demo-recipes')).toBe(1);
    expect(err).toEqual(['There are recipes already.']);
    expect(await run('demo-recipes', 'mehr')).toBe(2);
  });

  it('shows the usage for unknown commands', async () => {
    expect(await run('gibt-es-nicht')).toBe(2);
    expect(err[0]).toMatch(/^Usage:/);
  });

  it('needs the data key for commands on the database', async () => {
    expect(await runCli(['list-accounts'], { SMUTJE_DATA_DIR: dir }, io)).toBe(1);
    expect(err).toEqual(['SMUTJE_DATA_KEY: missing-data-key']);
  });

  it('refuses a data key that does not match the database', async () => {
    await run('list-accounts');
    expect(
      await runCli(['list-accounts'], { ...env, SMUTJE_DATA_KEY: `${'B'.repeat(42)}A` }, io),
    ).toBe(1);
    expect(err).toEqual(['SMUTJE_DATA_KEY does not match this database.']);
  });

  const exchangeText = JSON.stringify({
    format: 'smutje.recipes',
    version: 1,
    recipes: demoRecipes.slice(0, 2).map((recipe, n) => ({
      ...recipe,
      source: { kind: 'pdf', key: `demo#${String(n)}` },
    })),
  });

  it('import-recipes with an invalid file ends with exit code 1 and lists the findings', async () => {
    const file = path.join(dir, 'bad.json');
    writeFileSync(file, '{"format":"smutje.recipes","version":3,"recipes":[]}');
    expect(await run('import-recipes', file)).toBe(1);
    expect(err.length).toBeGreaterThan(0);
    expect(err.length).toBeLessThanOrEqual(20);
    expect(err[0]).toMatch(/^\S* \S+$/);
    writeFileSync(file, 'kein json');
    err = [];
    expect(await run('import-recipes', file)).toBe(1);
    expect(err).toEqual([' bad-json']);
    expect(await run('import-recipes', path.join(dir, 'missing.json'))).toBe(1);
  });

  it('import-recipes reads a file and standard input and skips what is there', async () => {
    const file = path.join(dir, 'bestand.json');
    writeFileSync(file, exchangeText);
    expect(await run('import-recipes', file)).toBe(0);
    expect(out).toEqual(['created 2, skipped 0 (already there)']);
    const viaStdin = (text: string) =>
      runCli(['import-recipes', '-'], env, io, { hasherCost: 1024, readStdin: () => text });
    expect(await viaStdin(exchangeText)).toBe(0);
    expect(out[1]).toBe('created 0, skipped 2 (already there)');
    expect(await run('import-recipes')).toBe(2);
  });

  it('disconnect google forgets the connection and its records without network', async () => {
    const key = parseDataKey(env['SMUTJE_DATA_KEY'] ?? '') ?? new Uint8Array();
    const data = openAppData({ dataDir: dir, dataKey: key }, { hasherCost: 1024 });
    const ctx = { by: 'test', now: '2026-12-02T10:00:00.000Z', newId: () => 'unused' };
    setGoogleClient(data.documents, ctx, {
      clientId: 'erfunden-client-id',
      clientSecret: 'erfunden-geheimnis',
    });
    data.documents.write({ at: ctx.now, by: 'test', command: 'calendar-sync.update' }, [
      {
        type: 'put',
        kind: 'calendar-sync',
        id: 'google',
        expectedVersion: null,
        data: { records: [], seenForeign: [] },
      },
    ]);
    data.db.close();
    expect(await run('disconnect', 'google')).toBe(0);
    expect(await run('disconnect', 'google')).toBe(0);
    expect(out).toEqual(['google disconnected', 'no google connection']);
    expect(await run('disconnect', 'outlook')).toBe(2);
    const after = openAppData({ dataDir: dir, dataKey: key }, { hasherCost: 1024 });
    expect(after.documents.get('connection', 'google')).toBeUndefined();
    expect(after.documents.get('calendar-sync', 'google')).toBeUndefined();
    after.db.close();
  });

  it('assign-foods assigns once and then has nothing to do', async () => {
    const key = parseDataKey(env['SMUTJE_DATA_KEY'] ?? '') ?? new Uint8Array();
    const data = openAppData({ dataDir: dir, dataKey: key }, { hasherCost: 1024 });
    const at = '2026-11-23T10:00:00.000Z';
    seedFoods(data.documents, { by: 'system', now: at, newId: () => 'unused' });
    const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    data.documents.write({ at, by: 'test', command: 'import.recipes' }, [
      {
        type: 'put',
        kind: 'recipe',
        id: id(1),
        expectedVersion: null,
        data: {
          id: id(1),
          title: 'Testauflauf',
          basis: { kind: 'person' },
          ingredients: [
            { amount: 200, unit: 'ml', name: 'Vollmilch' },
            { amount: 100, unit: 'g', name: 'Gouda' },
          ],
          steps: ['Backen.'],
          tags: [],
          source: { kind: 'pdf' },
          reviewNotes: [],
          status: 'approved',
        },
      },
      {
        type: 'put',
        kind: 'pantry-item',
        id: id(2),
        expectedVersion: null,
        data: { id: id(2), name: 'Vollmilch', locationId: 'vorratsschrank', staple: false },
      },
    ]);
    data.db.close();
    expect(await run('assign-foods')).toBe(0);
    expect(await run('assign-foods')).toBe(0);
    expect(out).toEqual([
      'assigned 2 ingredients in 1 recipes, 1 pantry items (1 moved)',
      'nothing to assign',
    ]);
    expect(await run('assign-foods', 'extra')).toBe(2);
  });

  it('assign-foods --all reassigns once and then has nothing to do', async () => {
    const key = parseDataKey(env['SMUTJE_DATA_KEY'] ?? '') ?? new Uint8Array();
    const data = openAppData({ dataDir: dir, dataKey: key }, { hasherCost: 1024 });
    const at = '2026-11-25T10:00:00.000Z';
    seedFoods(data.documents, { by: 'system', now: at, newId: () => 'unused' });
    const id = '00000000-0000-4000-8000-000000000001';
    data.documents.write({ at, by: 'test', command: 'import.recipes' }, [
      {
        type: 'put',
        kind: 'recipe',
        id,
        expectedVersion: null,
        data: {
          id,
          title: 'Testcurry',
          basis: { kind: 'person' },
          ingredients: [{ amount: 200, unit: 'ml', name: 'Kokosmilch', foodId: 'milch' }],
          steps: ['Kochen.'],
          tags: [],
          source: { kind: 'pdf' },
          reviewNotes: [],
          status: 'approved',
        },
      },
    ]);
    data.db.close();
    expect(await run('assign-foods', '--all')).toBe(0);
    expect(await run('assign-foods', '--all')).toBe(0);
    expect(out).toEqual([
      'reassigned 1 ingredients in 1 recipes, 0 pantry items (0 moved)',
      'nothing to reassign',
    ]);
    expect(await run('assign-foods', '--alles')).toBe(2);
    expect(err.length).toBeGreaterThan(0);
  });

  describe('rotate-key', () => {
    const PERSON = '00000000-0000-4000-8000-000000000001';
    const oldKey = () => parseDataKey(env['SMUTJE_DATA_KEY'] ?? '') ?? new Uint8Array();
    const database = () => readFileSync(path.join(dir, 'smutje.db'));

    beforeEach(() => {
      const data = openAppData({ dataDir: dir, dataKey: oldKey() }, { hasherCost: 1024 });
      data.documents.write(
        { at: '2026-11-22T10:00:00.000Z', by: 'test', command: 'person.create' },
        [
          {
            type: 'put',
            kind: 'person',
            id: PERSON,
            expectedVersion: null,
            data: { name: 'Erna' },
          },
        ],
      );
      data.db.close();
    });

    it('refuses while smutje.running is fresh and leaves the database alone', async () => {
      writeFileSync(path.join(dir, RUNNING_FILE), new Date().toISOString());
      const before = database();
      expect(await run('rotate-key')).toBe(1);
      expect(err).toEqual([
        'Smutje is running. Stop it first (docker compose stop), then run rotate-key again.',
      ]);
      expect(out).toEqual([]);
      expect(database().equals(before)).toBe(true);
    });

    it('re-encrypts with a new key, prints it once and keeps a backup with the old key', async () => {
      expect(await run('rotate-key')).toBe(0);
      expect(out[0]).toBe('New SMUTJE_DATA_KEY (shown only once):');
      const newKey = parseDataKey(out[1] ?? '');
      expect(out[1]).toHaveLength(43);
      expect(newKey).toBeDefined();
      expect(out[2]).toBe('Re-encrypted: 1 documents, 1 change entries.');
      expect(out[3]).toMatch(/^Backup with the old key: .*smutje-\d{4}-\d{2}-\d{2}-rotate\.db$/);
      expect(out[4]).toBe(
        'Put the new key into .env, then start Smutje. Keep the old key as long as you keep older backups.',
      );
      expect(existsSync(out[3]?.replace('Backup with the old key: ', '') ?? '')).toBe(true);

      const fresh = openAppData({ dataDir: dir, dataKey: newKey ?? new Uint8Array() });
      expect(fresh.documents.get('person', PERSON)?.data).toEqual({ name: 'Erna' });
      fresh.db.close();
      expect(() => openAppData({ dataDir: dir, dataKey: oldKey() })).toThrow(StartError);
    });

    it('takes no arguments', async () => {
      expect(await run('rotate-key', 'mehr')).toBe(2);
    });
  });
});
