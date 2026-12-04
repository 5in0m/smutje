// Build step for the service worker: fills the file list and the version into sw.js after the bundle is complete (ADR-017).
// Pure parts (list, version, marks) are tested in vite-sw.test.ts; the plugin itself runs in `pnpm build`.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

const PRECACHE_MARK = '__SMUTJE_PRECACHE__';
const VERSION_MARK = '__SMUTJE_VERSION__';
const SW_FILE = 'sw.js';

/** `/`, `/index.html` and all other files with a leading slash, sorted; no sw.js and no source maps. */
export function precacheList(
  bundleFiles: readonly string[],
  publicFiles: readonly string[],
): string[] {
  const files = [...bundleFiles, ...publicFiles].filter(
    (file) => file !== SW_FILE && !file.endsWith('.map'),
  );
  return [...new Set(['/', '/index.html', ...files.map((file) => `/${file}`)])].sort();
}

/** The first 12 hex characters of SHA-256 over all paths and contents, in the order of the paths. */
export function swVersion(
  entries: readonly { path: string; content: string | Uint8Array }[],
): string {
  const hash = createHash('sha256');
  for (const entry of [...entries].sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
  )) {
    // A zero byte after the path and after the content keeps the pieces apart.
    hash.update(entry.path).update('\0').update(entry.content).update('\0');
  }
  return hash.digest('hex').slice(0, 12);
}

/**
 * What the version is made of: every listed file except `/` (the same page as /index.html) and
 * the code of sw.js itself, so that a change to the worker alone also gets a new cache.
 * A listed file without content stops the build.
 */
export function versionEntries(
  list: readonly string[],
  contents: ReadonlyMap<string, string | Uint8Array>,
  swCode: string,
): { path: string; content: string | Uint8Array }[] {
  const entries = list
    .filter((file) => file !== '/')
    .map((file) => {
      const content = contents.get(file);
      if (content === undefined) throw new Error(`sw.js: no content for ${file}.`);
      return { path: file, content };
    });
  return [...entries, { path: `/${SW_FILE}`, content: swCode }];
}

const precacheArray = new RegExp(`\\[(["'\`])${PRECACHE_MARK}\\1\\]`, 'g');

/** Puts the file list and the version into the code of sw.js; each mark must occur exactly once. */
export function fillMarks(code: string, list: readonly string[], version: string): string {
  const arrays = code.match(precacheArray)?.length ?? 0;
  if (arrays !== 1)
    throw new Error(`sw.js: the mark ${PRECACHE_MARK} must occur once, found ${String(arrays)}.`);
  const versions = code.split(VERSION_MARK).length - 1;
  if (versions !== 1)
    throw new Error(`sw.js: the mark ${VERSION_MARK} must occur once, found ${String(versions)}.`);
  return code
    .replace(precacheArray, () => JSON.stringify(list))
    .replace(VERSION_MARK, () => version);
}

/** Relative paths of all files below `dir`, with `/` as separator; empty if `dir` does not exist. */
function readTree(dir: string, base = dir): string[] {
  if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory()
      ? readTree(full, base)
      : [path.relative(base, full).split(path.sep).join('/')];
  });
}

/** Build only: completes sw.js. The entry `sw` of the build must not import anything. */
export function serviceWorker(): Plugin {
  let publicDir = '';
  return {
    name: 'smutje-service-worker',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const sw = bundle[SW_FILE];
        if (sw?.type !== 'chunk') return; // the server build has no service worker
        if (sw.imports.length > 0 || sw.dynamicImports.length > 0) {
          throw new Error('sw.js must not import anything: it is built as one file.');
        }
        // Registered as a classic script, where `export` is a syntax error.
        if (sw.exports.length > 0) throw new Error('sw.js must not export anything.');
        const publicFiles = readTree(publicDir);
        const list = precacheList(Object.keys(bundle), publicFiles);
        const contents = new Map<string, string | Uint8Array>();
        for (const [file, item] of Object.entries(bundle)) {
          if (item.type === 'chunk') contents.set(`/${file}`, item.code);
          else contents.set(`/${file}`, item.source);
        }
        for (const file of publicFiles)
          contents.set(`/${file}`, readFileSync(path.join(publicDir, file)));
        sw.code = fillMarks(sw.code, list, swVersion(versionEntries(list, contents, sw.code)));
      },
    },
  };
}
