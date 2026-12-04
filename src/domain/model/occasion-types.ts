// Default kinds of occasions: recipe tags, lead days and words in titles; data the household can change (T3, ADR-024).
import type { OccasionType } from './schema.ts';

/** Kinds Smutje itself needs: they can be changed, not removed (finding `type-required`). */
export const REQUIRED_OCCASION_TYPES = ['geburtstag', 'feiertag', 'eigener'] as const;
/** The kind of an occasion whose own kind was removed. */
export const FALLBACK_OCCASION_TYPE = 'eigener';

export const defaultOccasionTypes: OccasionType[] = [
  {
    id: 'geburtstag',
    name: 'Geburtstag',
    tags: ['kuchen', 'torte'],
    leadDays: 7,
    match: ['geburtstag'],
  },
  { id: 'advent', name: 'Advent', tags: ['plaetzchen'], leadDays: 0, match: ['advent'] },
  {
    id: 'weihnachten',
    name: 'Weihnachten',
    tags: ['festessen'],
    leadDays: 0,
    match: ['weihnacht'],
  },
  { id: 'ostern', name: 'Ostern', tags: ['ostern'], leadDays: 7, match: ['ostern'] },
  {
    id: 'mitbringparty',
    name: 'Mitbringparty',
    tags: ['mitbringen', 'salat', 'fingerfood'],
    leadDays: 3,
    match: ['mitbring', 'potluck'],
  },
  {
    id: 'feier',
    name: 'Feier',
    tags: ['festessen', 'fingerfood'],
    leadDays: 3,
    match: ['feier', 'party'],
  },
  { id: 'feiertag', name: 'Feiertag', tags: [], leadDays: 0, match: [] },
  { id: 'eigener', name: 'Eigener Termin', tags: [], leadDays: 0, match: [] },
];
