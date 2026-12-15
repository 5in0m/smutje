// Rows of the section „Anlässe“ and the federal state on the household page: lists as comma-separated text, new kinds get an id from their name, the required kinds cannot be removed (T3, ADR-024).
import { REQUIRED_OCCASION_TYPES } from '../domain/model/occasion-types.ts';
import { REGIONS, type OccasionType, type Region } from '../domain/model/schema.ts';
import { parseDecimal } from '../domain/model/decimal.ts';
import { slugFromName } from '../domain/model/slug.ts';
import { de } from './i18n/de.ts';

/** `id` is empty for a row added on this page; lists as typed, separated by commas. */
export interface OccasionTypeRow {
  id: string;
  name: string;
  tags: string;
  /** As typed (P54); read with `parseDecimal` when saving. */
  leadDays: string;
  match: string;
}

export const MAX_OCCASION_TYPES = 30;

export const regionOptions = (): { value: Region | ''; label: string }[] => [
  { value: '', label: de.settings.regionNone },
  ...REGIONS.map((code) => ({ value: code, label: de.region[code] })),
];

/** True for a kind Smutje needs: it can be changed, not removed. */
export const isRequiredType = (id: string): boolean =>
  (REQUIRED_OCCASION_TYPES as readonly string[]).includes(id);

export function toOccasionRows(types: readonly OccasionType[]): OccasionTypeRow[] {
  return types.map((type) => ({
    id: type.id,
    name: type.name,
    tags: type.tags.join(', '),
    leadDays: String(type.leadDays),
    match: type.match.join(', '),
  }));
}

/** „Kuchen, Torte,“ → ['kuchen', 'torte']: trimmed, lower case, without empty ones and duplicates. */
export function splitList(text: string): string[] {
  const words = text
    .split(',')
    .map((word) => word.trim().toLowerCase())
    .filter((word) => word !== '');
  return [...new Set(words)];
}

/** What the page sends; kept rows keep their id, new rows get one from their name. */
export function fromOccasionRows(rows: readonly OccasionTypeRow[]): OccasionType[] {
  const taken = new Set(rows.filter((row) => row.id !== '').map((row) => row.id));
  return rows.map((row) => {
    const name = row.name.trim();
    let id = row.id;
    if (id === '') {
      id = slugFromName(name, taken, 'anlass');
      taken.add(id);
    }
    return {
      id,
      name,
      tags: splitList(row.tags),
      leadDays: parseDecimal(row.leadDays) ?? 0,
      match: splitList(row.match),
    };
  });
}

export const emptyOccasionRow = (): OccasionTypeRow => ({
  id: '',
  name: '',
  tags: '',
  leadDays: '0',
  match: '',
});
