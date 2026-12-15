// The household settings: the stored document `settings/household`, or the defaults; the household page changes part of it (ARCHITECTURE.md §6, ADR-008, ADR-032).
import {
  householdSettingsSchema,
  type HouseholdSettings,
  type UpdateHouseholdRequest,
} from '../domain/contract/settings.ts';
import { normalizeName } from '../domain/foods/normalize.ts';
import { validate, type Finding } from '../domain/model/result.ts';
import { settingsSchema, type Settings } from '../domain/model/schema.ts';
import { REQUIRED_OCCASION_TYPES } from '../domain/model/occasion-types.ts';
import { defaultSettings } from '../domain/model/settings.ts';
import type { DocumentKind, DocumentStore } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';

export const SETTINGS_ID = 'household';

/** True for a zone the runtime knows (`Intl.supportedValuesOf` leaves out `UTC`, T2). */
export function knownTimeZone(timeZone: string): boolean {
  return timeZone === 'UTC' || Intl.supportedValuesOf('timeZone').includes(timeZone);
}

/** Missing or invalid → `defaultSettings`. */
export function getSettings(store: DocumentStore): Settings {
  const parsed = settingsSchema.safeParse(store.get('settings', SETTINGS_ID)?.data);
  return parsed.success ? parsed.data : defaultSettings;
}

function householdPart(settings: Settings): HouseholdSettings {
  const { meals, weekStart, soonDays, locations, householdPersons, scaling, currency } = settings;
  const { openFoodFacts, leftoverDays, frozenDays, unknownRecipeMinutes } = settings;
  const { planWeights, assistant, weekView } = settings;
  const { health, tripDefaults, timeZone, region, occasionTypes } = settings;
  return {
    meals,
    weekStart,
    weekView,
    soonDays,
    locations,
    householdPersons,
    scaling,
    currency,
    openFoodFacts,
    leftoverDays,
    frozenDays,
    unknownRecipeMinutes,
    planWeights,
    health,
    tripDefaults,
    timeZone,
    occasionTypes,
    ...(region === undefined ? {} : { region }),
    ...(assistant === undefined ? {} : { assistant }),
  };
}

/** The fields of the household page; `version: null` while nothing is stored. */
export function getHouseholdSettings(store: DocumentStore): {
  settings: HouseholdSettings;
  version: number | null;
} {
  return {
    settings: householdPart(getSettings(store)),
    version: store.get('settings', SETTINGS_ID)?.version ?? null,
  };
}

/** How many documents of `kind` name each value of `field`. */
function usage(store: DocumentStore, kind: DocumentKind, field: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const doc of store.list(kind)) {
    const data = doc.data;
    if (typeof data !== 'object' || data === null || !(field in data)) continue;
    const value: unknown = (data as Record<string, unknown>)[field];
    if (typeof value === 'string') counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

/** A finding for every removed option that documents still use. */
function inUse(
  before: readonly { id: string }[],
  after: readonly { id: string }[],
  counts: Map<string, number>,
  path: string,
  code: string,
): Finding[] {
  const kept = new Set(after.map((option) => option.id));
  return before.flatMap(({ id }) => {
    const count = counts.get(id) ?? 0;
    return kept.has(id) || count === 0
      ? []
      : [{ level: 'error', path, code, params: { id, count } }];
  });
}

/**
 * Command `settings.update`: takes the household fields into the stored settings (or the defaults);
 * every other field stays. A removed storage place or meal that is still used is refused.
 */
export function updateHouseholdSettings(
  store: DocumentStore,
  ctx: CommandContext,
  input: UpdateHouseholdRequest,
): CommandResult<{ version: number; tx: number }> {
  const part = validate(householdSettingsSchema, input.settings);
  if (!part.ok) return { ok: false, reason: 'invalid', findings: part.findings };
  const current = getSettings(store);
  const { region, ...rest } = part.value;
  const merged: Record<string, unknown> = { ...current, ...rest };
  if (region === null) delete merged['region'];
  else if (region !== undefined) merged['region'] = region;
  const whole = validate(settingsSchema, merged);
  if (!whole.ok) return { ok: false, reason: 'invalid', findings: whole.findings };
  if (!knownTimeZone(whole.value.timeZone)) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: 'timeZone', code: 'unknown-time-zone' }],
    };
  }
  const kept = new Set(whole.value.occasionTypes.map((type) => type.id));
  const findings: Finding[] = [
    ...REQUIRED_OCCASION_TYPES.filter((id) => !kept.has(id)).map((id): Finding => ({
      level: 'error',
      path: 'occasionTypes',
      code: 'type-required',
      params: { id },
    })),
    ...inUse(
      current.locations,
      whole.value.locations,
      usage(store, 'pantry-item', 'locationId'),
      'locations',
      'location-in-use',
    ),
    ...inUse(
      current.meals,
      whole.value.meals,
      usage(store, 'plan-entry', 'mealId'),
      'meals',
      'meal-in-use',
    ),
  ];
  if (findings.length > 0) return { ok: false, reason: 'invalid', findings };
  const result = store.write({ command: 'settings.update', by: ctx.by, at: ctx.now }, [
    {
      type: 'put',
      kind: 'settings',
      id: SETTINGS_ID,
      expectedVersion: input.version,
      data: whole.value,
    },
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { version: result.documents[0]?.version ?? 1, tx: result.tx } };
}

/** The normalized texts the import never matches to a food, and the version of the settings document. */
export function getIgnoredTerms(store: DocumentStore): {
  terms: string[];
  version: number | null;
} {
  return {
    terms: getSettings(store).ignoredTerms ?? [],
    version: store.get('settings', SETTINGS_ID)?.version ?? null,
  };
}

/** Command `settings.ignored-terms`: normalizes, drops empty and duplicate entries, sorts; for every account. */
export function setIgnoredTerms(
  store: DocumentStore,
  ctx: CommandContext,
  input: { terms: readonly string[]; version: number | null },
): CommandResult<{ version: number; tx: number }> {
  const terms = [...new Set(input.terms.map(normalizeName).filter((term) => term !== ''))].sort();
  const whole = validate(settingsSchema, { ...getSettings(store), ignoredTerms: terms });
  if (!whole.ok) return { ok: false, reason: 'invalid', findings: whole.findings };
  const result = store.write({ command: 'settings.ignored-terms', by: ctx.by, at: ctx.now }, [
    {
      type: 'put',
      kind: 'settings',
      id: SETTINGS_ID,
      expectedVersion: input.version,
      data: whole.value,
    },
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { version: result.documents[0]?.version ?? 1, tx: result.tx } };
}
