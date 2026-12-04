// Commands on the server: generate-key, rotate-key, reset-password, list-accounts, add-account, demo-recipes, import-recipes, assign-foods, disconnect (ADR-004, ADR-007, ADR-010, ADR-031, ADR-033, ADR-040).
import { randomUUID } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadDemoRecipes } from '../app/demo.ts';
import { backfillFoods } from '../app/food-backfill.ts';
import { forgetConnection } from '../app/google-connection.ts';
import { importRecipes } from '../app/import-recipes.ts';
import { parseExchange } from '../domain/model/exchange.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { createDataCipher, generateDataKey, parseDataKey } from '../storage/crypto/data-cipher.ts';
import { backupBeforeRotate } from '../storage/sqlite/backup.ts';
import { rekeyDatabase } from '../storage/sqlite/rekey.ts';
import { readConfig } from './config.ts';
import { backupDir, openAppData, StartError, today, type AppData } from './data.ts';
import { isServerRunning } from './running.ts';

export interface CliIo {
  out(line: string): void;
  err(line: string): void;
}

const USAGE = [
  'Usage: node dist-server/cli.js <command>',
  '  generate-key                 print a new SMUTJE_DATA_KEY',
  '  rotate-key                   re-encrypt all personal data with a new key (server must be stopped)',
  '  reset-password <login>       set a new random password and end all sessions',
  '  list-accounts                list all accounts',
  '  add-account <login> <name>   add an account with a random password',
  '  demo-recipes                 load the invented demo recipes into an empty collection',
  '  import-recipes <file | ->    load a recipe exchange (file or standard input); recipes already there are skipped',
  '  assign-foods                 assign foods to recipes and pantry items without one ("Zuordnung nachholen")',
  '  assign-foods --all           re-assign foods to all recipes and pantry items, also assigned ones',
  '  disconnect google|caldav     forget a calendar connection, its records and waiting changes (no network)',
];

/** Runs one command; returns the exit code. */
export async function runCli(
  args: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
  io: CliIo,
  options: { hasherCost?: number; readStdin?: () => string } = {},
): Promise<number> {
  const [command, ...rest] = args;
  if (command === 'generate-key' && rest.length === 0) {
    io.out(generateDataKey());
    return 0;
  }
  const known =
    (command === 'rotate-key' && rest.length === 0) ||
    (command === 'reset-password' && rest.length === 1) ||
    (command === 'list-accounts' && rest.length === 0) ||
    (command === 'add-account' && rest.length === 2) ||
    (command === 'demo-recipes' && rest.length === 0) ||
    (command === 'import-recipes' && rest.length === 1) ||
    (command === 'disconnect' &&
      rest.length === 1 &&
      (rest[0] === 'google' || rest[0] === 'caldav')) ||
    (command === 'assign-foods' &&
      (rest.length === 0 || (rest.length === 1 && rest[0] === '--all')));
  if (!known) {
    for (const line of USAGE) io.err(line);
    return 2;
  }

  const config = readConfig(env);
  if (!config.ok) {
    for (const finding of config.findings) io.err(`${finding.path}: ${finding.code}`);
    return 1;
  }
  if (command === 'rotate-key' && isServerRunning(config.value.dataDir, Date.now())) {
    io.err('Smutje is running. Stop it first (docker compose stop), then run rotate-key again.');
    return 1;
  }
  let data;
  try {
    data = openAppData(config.value, options);
  } catch (error) {
    if (!(error instanceof StartError)) throw error;
    io.err(error.message);
    return 1;
  }
  try {
    const [first = '', second = ''] = rest;
    if (command === 'rotate-key') {
      return runRotateKey(data, config.value, io);
    }
    if (command === 'reset-password') {
      const result = await data.auth.resetPassword(first);
      if (!result.ok) {
        io.err(`Unknown login: ${first}`);
        return 1;
      }
      io.out(`New password for ${first.toLowerCase()}: ${result.password}`);
      io.out('All sessions of this account have ended.');
      return 0;
    }
    if (command === 'add-account') {
      const result = await data.auth.addAccount(first, second, 'cli');
      if (!result.ok) {
        io.err(`Cannot add the account: ${result.reason}`);
        return 1;
      }
      io.out(`Account ${result.account.login} added. Password: ${result.password}`);
      return 0;
    }
    if (command === 'demo-recipes') {
      const ctx = { by: 'system', now: new Date().toISOString(), newId: randomUUID };
      const result = loadDemoRecipes(data.documents, ctx);
      if (!result.ok) {
        io.err('There are recipes already.');
        return 1;
      }
      io.out(`${String(result.value.count)} demo recipes loaded`);
      return 0;
    }
    if (command === 'import-recipes') {
      return runImportRecipes(data.documents, first, io, options.readStdin);
    }
    if (command === 'disconnect') {
      const which = first === 'caldav' ? 'caldav' : 'google';
      const ctx = { by: 'system', now: new Date().toISOString(), newId: randomUUID };
      const result = forgetConnection(data.documents, ctx, which);
      if (!result.ok) {
        io.err(`Disconnect refused: ${result.reason}`);
        return 1;
      }
      io.out(result.value.found ? `${which} disconnected` : `no ${which} connection`);
      return 0;
    }
    if (command === 'assign-foods') {
      return runAssignFoods(data.documents, io, rest[0] === '--all');
    }
    for (const account of data.auth.listAccounts()) {
      io.out([account.login, account.role, account.name, account.createdAt].join('\t'));
    }
    return 0;
  } finally {
    data.db.close();
  }
}

function runRotateKey(
  data: AppData,
  config: { dataDir: string; dataKey: Uint8Array },
  io: CliIo,
): number {
  try {
    const backup = backupBeforeRotate(data.db, backupDir(config.dataDir), today());
    const newKey = generateDataKey();
    const newBytes = parseDataKey(newKey);
    if (newBytes === undefined) throw new Error('generateDataKey made an unusable key');
    const result = rekeyDatabase(
      data.db,
      createDataCipher(config.dataKey),
      createDataCipher(newBytes),
    );
    io.out('New SMUTJE_DATA_KEY (shown only once):');
    io.out(newKey);
    io.out(
      `Re-encrypted: ${String(result.documents)} documents, ${String(result.changes)} change entries.`,
    );
    io.out(`Backup with the old key: ${backup}`);
    io.out(
      'Put the new key into .env, then start Smutje. Keep the old key as long as you keep older backups.',
    );
    return 0;
  } catch (error) {
    // Nothing was changed (one transaction); the old key still holds.
    io.err(
      `rotate-key failed, nothing changed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return 1;
  }
}

function runImportRecipes(
  documents: DocumentStore,
  source: string,
  io: CliIo,
  readStdin: () => string = () => readFileSync(0, 'utf8'),
): number {
  let text: string;
  try {
    text = source === '-' ? readStdin() : readFileSync(source, 'utf8');
  } catch {
    io.err(`Cannot read ${source === '-' ? 'standard input' : source}`);
    return 1;
  }
  const parsed = parseExchange(text);
  if (!parsed.ok) {
    for (const finding of parsed.findings.slice(0, 20)) {
      io.err(`${finding.path} ${finding.code}`);
    }
    return 1;
  }
  const ctx = { by: 'system', now: new Date().toISOString(), newId: randomUUID };
  const result = importRecipes(documents, ctx, parsed.value);
  if (!result.ok) {
    io.err(`Import refused: ${result.reason}`);
    return 1;
  }
  io.out(
    `created ${String(result.value.created)}, skipped ${String(result.value.skipped)} (already there)`,
  );
  return 0;
}

function runAssignFoods(documents: DocumentStore, io: CliIo, all: boolean): number {
  const ctx = { by: 'system', now: new Date().toISOString(), newId: randomUUID };
  const result = backfillFoods(documents, ctx, all ? 'all' : 'missing');
  if (!result.ok) {
    io.err(`${all ? 'Reassign' : 'Assign'} refused: ${result.reason}`);
    return 1;
  }
  const { recipes, ingredients, pantryItems, moved, tx } = result.value;
  const verb = all ? 'reassigned' : 'assigned';
  io.out(
    tx === null
      ? `nothing to ${all ? 'reassign' : 'assign'}`
      : `${verb} ${String(ingredients)} ingredients in ${String(recipes)} recipes, ${String(pantryItems)} pantry items (${String(moved)} moved)`,
  );
  return 0;
}

function isEntryPoint(): boolean {
  const script = process.argv[1];
  if (script === undefined) return false;
  try {
    return realpathSync(script) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isEntryPoint()) {
  runCli(process.argv.slice(2), process.env, {
    out: (line) => {
      console.log(line);
    },
    err: (line) => {
      console.error(line);
    },
  }).then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      console.error(error);
      process.exitCode = 1;
    },
  );
}
