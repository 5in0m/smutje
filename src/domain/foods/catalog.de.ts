// German food catalog: spellings, aisle, season months (Germany, open field or unheated), months available in shops and diet, household articles last (ADR-009, ADR-022, ADR-049). Assembled from the parts in `catalog/`.
import type { Food } from '../model/schema.ts';
import { amerika } from './catalog/amerika.ts';
import { asien } from './catalog/asien.ts';
import { basisFrisch } from './catalog/basis-frisch.ts';
import { basisKuehl } from './catalog/basis-kuehl.ts';
import { basisVorrat } from './catalog/basis-vorrat.ts';
import { europaOrient } from './catalog/europa-orient.ts';
import { grundbedarf } from './catalog/grundbedarf.ts';
import { haushalt } from './catalog/haushalt.ts';
import { snacks } from './catalog/snacks.ts';

/** The parts by file name without `.ts`; each has at most 220 entries. */
export const CATALOG_PARTS: Readonly<Record<string, readonly Food[]>> = {
  'basis-frisch': basisFrisch,
  'basis-kuehl': basisKuehl,
  'basis-vorrat': basisVorrat,
  snacks,
  asien,
  amerika,
  'europa-orient': europaOrient,
  grundbedarf,
  haushalt,
};

export const foodCatalog: readonly Food[] = Object.values(CATALOG_PARTS).flat();
