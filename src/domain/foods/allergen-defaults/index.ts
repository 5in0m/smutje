// The default allergen groups per food id, outside the catalog so existing households get them too (P40, ADR-059).
import type { AllergenCode } from '../../model/schema.ts';
import { ALLERGENS_TEIL1 } from './teil1.ts';
import { ALLERGENS_TEIL2 } from './teil2.ts';

export const ALLERGEN_DEFAULTS: Readonly<Record<string, readonly AllergenCode[]>> = {
  ...ALLERGENS_TEIL1,
  ...ALLERGENS_TEIL2,
};
