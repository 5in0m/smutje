// Form of the measures of a food: „1 ml wiegt … g“ and „1 Stück / Zehe / Bund / Scheibe / Zweig / Blatt / Stange wiegt … g“; reads and writes `measures` (P38, step K7, ADR-057).
import { parseDecimal } from '../domain/model/decimal.ts';
import { measuresOf } from '../domain/foods/measures.ts';
import type { UnitCode } from '../domain/model/units.ts';
import {
  BUY_UNITS,
  foodMeasuresSchema,
  MEASURE_COUNT_UNITS,
  type Food,
  type FoodMeasures,
  type MeasureCountUnit,
} from '../domain/model/schema.ts';

export interface MeasuresForm {
  /** As typed, a comma is allowed; empty = no own value. */
  gPerMl: string;
  stueck: string;
  zehe: string;
  bund: string;
  scheibe: string;
  zweig: string;
  blatt: string;
  stange: string;
  /** A code of `MEASURE_COUNT_UNITS`, or empty = the default (K13). */
  bare: string;
  /** A code of `BUY_UNITS`, or empty = the default (K13). */
  buy: string;
  pieceOne: string;
  pieceMany: string;
}

const EMPTY: MeasuresForm = {
  gPerMl: '',
  stueck: '',
  zehe: '',
  bund: '',
  scheibe: '',
  zweig: '',
  blatt: '',
  stange: '',
  bare: '',
  buy: '',
  pieceOne: '',
  pieceMany: '',
};
const FIELDS = ['gPerMl', ...MEASURE_COUNT_UNITS] as const;

const text = (value: number | undefined): string =>
  value === undefined ? '' : String(value).replace('.', ',');

/** Only the own values of the food, with a comma; empty where it has none. */
export function measuresToForm(food: Pick<Food, 'measures'>): MeasuresForm {
  const own = food.measures;
  return {
    gPerMl: text(own?.gPerMl),
    stueck: text(own?.gPerUnit?.stueck),
    zehe: text(own?.gPerUnit?.zehe),
    bund: text(own?.gPerUnit?.bund),
    scheibe: text(own?.gPerUnit?.scheibe),
    zweig: text(own?.gPerUnit?.zweig),
    blatt: text(own?.gPerUnit?.blatt),
    stange: text(own?.gPerUnit?.stange),
    bare: own?.bare ?? '',
    buy: own?.buy ?? '',
    pieceOne: own?.piece?.one ?? '',
    pieceMany: own?.piece?.many ?? '',
  };
}

const isCountUnit = (value: string): value is MeasureCountUnit =>
  (MEASURE_COUNT_UNITS as readonly string[]).includes(value);
const isBuyUnit = (value: string): value is (typeof BUY_UNITS)[number] =>
  (BUY_UNITS as readonly string[]).includes(value);

/** Empty fields are left out, all empty gives `undefined`; a value outside the schema names its field. */
export function formToMeasures(
  form: MeasuresForm,
): { ok: true; measures: FoodMeasures | undefined } | { ok: false; field: keyof MeasuresForm } {
  const numbers: Partial<Record<keyof MeasuresForm, number>> = {};
  for (const field of FIELDS) {
    const typed = form[field].trim();
    if (typed === '') continue;
    const value = parseDecimal(typed);
    if (value === undefined) return { ok: false, field };
    numbers[field] = value;
  }
  const gPerUnit: Partial<Record<MeasureCountUnit, number>> = {};
  for (const unit of MEASURE_COUNT_UNITS) {
    const value = numbers[unit];
    if (value !== undefined) gPerUnit[unit] = value;
  }
  const one = form.pieceOne.trim();
  const many = form.pieceMany.trim();
  if (one !== '' && many === '') return { ok: false, field: 'pieceMany' };
  if (one === '' && many !== '') return { ok: false, field: 'pieceOne' };
  const bare = form.bare.trim();
  const buy = form.buy.trim();
  const candidate: FoodMeasures = {
    ...(numbers.gPerMl === undefined ? {} : { gPerMl: numbers.gPerMl }),
    ...(Object.keys(gPerUnit).length === 0 ? {} : { gPerUnit }),
    ...(isCountUnit(bare) ? { bare } : {}),
    ...(isBuyUnit(buy) ? { buy } : {}),
    ...(one === '' ? {} : { piece: { one, many } }),
  };
  if (Object.keys(candidate).length === 0) return { ok: true, measures: undefined };
  const parsed = foodMeasuresSchema.safeParse(candidate);
  if (parsed.success) return { ok: true, measures: parsed.data };
  // Name the field that broke the schema: check each value alone.
  for (const field of FIELDS) {
    const value = numbers[field];
    if (value === undefined) continue;
    const alone = field === 'gPerMl' ? { gPerMl: value } : { gPerUnit: { [field]: value } };
    if (!foodMeasuresSchema.safeParse(alone).success) return { ok: false, field };
  }
  if (
    candidate.piece !== undefined &&
    !foodMeasuresSchema.safeParse({ piece: candidate.piece }).success
  ) {
    return { ok: false, field: 'pieceOne' };
  }
  return { ok: false, field: 'gPerMl' };
}

/** The defaults that count without an own value (grey in the field); empty where there is none. */
export function measurePlaceholders(food: Pick<Food, 'id' | 'aisle'>): MeasuresForm {
  const own = measuresOf({ id: food.id, aisle: food.aisle });
  return {
    ...EMPTY,
    gPerMl: text(own.gPerMl),
    stueck: text(own.gPerUnit?.stueck),
    zehe: text(own.gPerUnit?.zehe),
    bund: text(own.gPerUnit?.bund),
    scheibe: text(own.gPerUnit?.scheibe),
    zweig: text(own.gPerUnit?.zweig),
    blatt: text(own.gPerUnit?.blatt),
    stange: text(own.gPerUnit?.stange),
    bare: '',
    buy: '',
    pieceOne: own.piece?.one ?? '',
    pieceMany: own.piece?.many ?? '',
  };
}

/** The defaults of the two choices: a number without unit means `bare` (no default = Stück), the list sums in `buy`. */
export function measureDefaults(food: Pick<Food, 'id' | 'aisle'>): {
  bare: UnitCode;
  buy: UnitCode | undefined;
} {
  const preset = measuresOf({ id: food.id, aisle: food.aisle });
  return { bare: preset.bare ?? 'stueck', buy: preset.buy };
}

/** The food with `measures` from the form; with no value the field is left out. */
export function withMeasures(
  food: Food,
  form: MeasuresForm,
): { ok: true; food: Food } | { ok: false; field: keyof MeasuresForm } {
  const result = formToMeasures(form);
  if (!result.ok) return result;
  const next: Food = { ...food };
  delete next.measures;
  const measures = result.measures;
  return {
    ok: true,
    food: measures === undefined ? next : { ...next, measures },
  };
}
