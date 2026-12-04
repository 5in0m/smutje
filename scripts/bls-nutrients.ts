// Turns the BLS 4.0 table (CSV) into src/domain/foods/nutrients/values.ts: eight values per 100 g per catalog food (M11, ADR-060).
// Usage: node scripts/bls-nutrients.ts <path to csv>. The BLS file itself never goes into the repository.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BLS_CODES_1 } from '../src/domain/foods/nutrients/bls-codes-1.ts';
import { BLS_CODES_2 } from '../src/domain/foods/nutrients/bls-codes-2.ts';
import { NUTRIENT_KEYS, type NutrientsPer100g } from '../src/domain/foods/nutrients/types.ts';

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** Header start of each source column (ADR-060); the match is on the start of the header cell. */
const COLUMN_PREFIX: Readonly<
  Record<'kcal' | 'protein' | 'fat' | 'satFat' | 'carbs' | 'sugar' | 'fiber' | 'sodium', string>
> = {
  kcal: 'ENERCC ',
  protein: 'PROT625 ',
  fat: 'FAT ',
  satFat: 'FASAT ',
  carbs: 'CHO ',
  sugar: 'SUGAR ',
  fiber: 'FIBT ',
  sodium: 'NA ',
};
const CODE_PREFIX = 'BLS Code';
const NAME_PREFIX = 'Lebensmittelbezeichnung';
/** Cell values that mean "below detection or trace": counted as 0 (ADR-060). */
const ZERO_MARKS: readonly string[] = ['TR', '<LOD', '<LOQ', '<LOD or <LOQ'];

export type Columns = Record<keyof typeof COLUMN_PREFIX, number> & { code: number; name: number };

/** Splits CSV text into rows of cells (quotes, doubled quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charAt(i);
    if (quoted) {
      if (ch === '"' && text.charAt(i + 1) === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text.charAt(i + 1) === '\n') i += 1;
      row.push(cell);
      cell = '';
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

/** Finds the source columns in the header row; fails naming the first missing one. */
export function findColumns(header: readonly string[]): Result<Columns> {
  const find = (prefix: string): number => header.findIndex((h) => h.startsWith(prefix));
  const found: Record<string, number> = { code: find(CODE_PREFIX), name: find(NAME_PREFIX) };
  for (const [key, prefix] of Object.entries(COLUMN_PREFIX)) found[key] = find(prefix);
  for (const [key, index] of Object.entries(found)) {
    if (index < 0) return { ok: false, error: `Spalte fehlt: ${key}` };
  }
  return { ok: true, value: found as Columns };
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

function cellValue(raw: string | undefined): number | undefined {
  const text = (raw ?? '').trim();
  if (ZERO_MARKS.includes(text)) return 0;
  if (!/^\d+([.,]\d+)?([eE][+-]?\d+)?$/.test(text)) return undefined;
  return Number(text.replace(',', '.'));
}

/** Converts one table row into eight values per 100 g; fails with the code and the column on an unusable cell. */
export function rowToNutrients(columns: Columns, row: readonly string[]): Result<NutrientsPer100g> {
  const code = row[columns.code] ?? '';
  const read = (key: keyof typeof COLUMN_PREFIX): Result<number> => {
    const value = cellValue(row[columns[key]]);
    return value === undefined
      ? { ok: false, error: `${code}: Wert in Spalte ${key} unbrauchbar` }
      : { ok: true, value };
  };
  const out: Partial<NutrientsPer100g> = {};
  for (const key of ['kcal', 'protein', 'fat', 'satFat', 'carbs', 'sugar', 'fiber'] as const) {
    const r = read(key);
    if (!r.ok) return r;
    out[key] = round1(r.value);
  }
  const sodium = read('sodium');
  if (!sodium.ok) return sodium;
  out.salt = round1((sodium.value * 2.5) / 1000);
  return { ok: true, value: out as NutrientsPer100g };
}

const SOURCE =
  'Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 — Deutsche Nährstoffdatenbank. Karlsruhe. DOI: 10.25826/Data20251217-134202-0';

const key = (id: string): string => (/^[a-z][a-z0-9]*$/.test(id) ? id : `'${id}'`);

/** Builds the text of values.ts for the given id → BLS code map; fails (all problems, one per line) on a missing code or an unusable value. */
export function buildValuesFile(
  table: string[][],
  codes: Readonly<Record<string, string>>,
): Result<string> {
  const [header, ...rows] = table;
  if (header === undefined) return { ok: false, error: 'Tabelle ist leer' };
  const columns = findColumns(header);
  if (!columns.ok) return columns;
  const byCode = new Map(rows.map((r) => [r[columns.value.code] ?? '', r]));
  const lines: string[] = [];
  const errors: string[] = [];
  for (const id of Object.keys(codes).sort()) {
    const code = codes[id] ?? '';
    const row = byCode.get(code);
    if (row === undefined) {
      errors.push(`${id}: BLS-Code ${code} fehlt in der Datei`);
      continue;
    }
    const values = rowToNutrients(columns.value, row);
    if (!values.ok) {
      errors.push(`${id}: ${values.error}`);
      continue;
    }
    const body = NUTRIENT_KEYS.map((k) => `${k}: ${String(values.value[k])}`).join(', ');
    lines.push(`  ${key(id)}: { ${body} },`);
  }
  if (errors.length > 0) return { ok: false, error: errors.join('\n') };
  const head = [
    '// GENERATED by scripts/bls-nutrients.ts from the BLS 4.0 table; do not edit by hand (M11, ADR-060).',
    `// Quelle: ${SOURCE}`,
    '// Lizenz: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Geändert: acht Werte je 100 g ausgewählt und umgerechnet (Salz = Natrium × 2,5; eine Nachkommastelle).',
    "import type { NutrientsPer100g } from './types.ts';",
    '',
    '// prettier-ignore',
    'export const NUTRIENTS: Readonly<Record<string, NutrientsPer100g>> = {',
  ];
  return { ok: true, value: [...head, ...lines, '};', ''].join('\n') };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = process.argv[2];
  if (file === undefined) {
    console.error('Aufruf: node scripts/bls-nutrients.ts <BLS-Datei.csv>');
    process.exit(1);
  }
  const result = buildValuesFile(parseCsv(readFileSync(file, 'utf8')), {
    ...BLS_CODES_1,
    ...BLS_CODES_2,
  });
  if (!result.ok) {
    console.error(result.error);
    process.exit(1);
  }
  const target = fileURLToPath(new URL('../src/domain/foods/nutrients/values.ts', import.meta.url));
  writeFileSync(target, result.value);
  console.log(
    `${String(Object.keys({ ...BLS_CODES_1, ...BLS_CODES_2 }).length)} Einträge geschrieben.`,
  );
}
