// File names and folder reading of the recipe collection tools; everything real stays in privat/ (ADR-010).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const DEFAULT_DIR = 'privat/sammlung';

export interface SectionName {
  name: string;
  from: number;
  to: number;
}

const pad = (page: number): string => String(page).padStart(3, '0');

export function sectionFileName(name: string, from: number, to: number): string {
  return `${name}.p${pad(from)}-${pad(to)}.json`;
}

/** `Buch.p001-020.json` → `{ name: 'Buch', from: 1, to: 20 }`. */
export function parseSectionName(file: string): SectionName | undefined {
  const found = /^(.+)\.p(\d{3,})-(\d{3,})\.json$/.exec(file);
  if (found?.[1] === undefined || found[2] === undefined || found[3] === undefined)
    return undefined;
  return { name: found[1], from: Number(found[2]), to: Number(found[3]) };
}

/** `--dir <path>` from the command line; the rest are plain arguments. */
export function readArgs(argv: readonly string[]): {
  dir: string;
  session?: string;
  rest: string[];
} {
  let dir = DEFAULT_DIR;
  let session: string | undefined;
  const rest: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? '';
    if (arg === '--dir') dir = argv[++i] ?? dir;
    else if (arg === '--session') session = argv[++i];
    else rest.push(arg);
  }
  return session === undefined ? { dir, rest } : { dir, session, rest };
}

export function listFiles(folder: string): string[] {
  return existsSync(folder) ? readdirSync(folder).sort() : [];
}

export function sourceNames(dir: string): string[] {
  return listFiles(join(dir, 'quelle'))
    .filter((file) => file.toLowerCase().endsWith('.pdf'))
    .map((file) => file.slice(0, -4));
}

export function sectionsOf(dir: string, name: string): SectionName[] {
  return listFiles(join(dir, 'erfasst'))
    .map(parseSectionName)
    .filter((section): section is SectionName => section?.name === name);
}

export function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8'));
}
