// Use cases of own special days and of birthdays: list, create, change, delete, set a person's birthday; every change is one undoable command (T3, P13, ADR-007, ADR-024).
import type { BirthdayEntry, OccasionEntry } from '../domain/contract/occasions.ts';
import { MAX_BIRTHDAYS } from '../domain/contract/occasions.ts';
import { calendarItems, nearOccasions, type NearOccasion } from '../domain/calendar/items.ts';
import { validate, type Finding } from '../domain/model/result.ts';
import {
  birthdaySchema,
  MAX_OCCASIONS,
  occasionSchema,
  personSchema,
  type Occasion,
  type Person,
  type Settings,
} from '../domain/model/schema.ts';
import { addDays } from '../domain/model/week.ts';
import type { DocumentStore } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { listFeedEvents } from './occasion-feed.ts';
import { getPerson } from './people.ts';
import { getSettings } from './settings.ts';

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
type Written = CommandResult<{ id: string; version: number; tx: number }>;
const invalid = (findings: Finding[]): Written => ({ ok: false, reason: 'invalid', findings });

/** All valid occasions by date, title, id; invalid documents are counted. */
export function listOccasions(store: DocumentStore): {
  occasions: OccasionEntry[];
  invalid: number;
} {
  const occasions: OccasionEntry[] = [];
  let bad = 0;
  for (const doc of store.list('occasion')) {
    const parsed = occasionSchema.safeParse(doc.data);
    if (parsed.success) occasions.push({ occasion: parsed.data, version: doc.version });
    else bad += 1;
  }
  occasions.sort(
    (a, b) =>
      compareText(a.occasion.date, b.occasion.date) ||
      a.occasion.title.localeCompare(b.occasion.title, 'de') ||
      compareText(a.occasion.id, b.occasion.id),
  );
  return { occasions: occasions.slice(0, MAX_OCCASIONS), invalid: bad };
}

export function getOccasion(store: DocumentStore, id: string): OccasionEntry | undefined {
  const doc = store.get('occasion', id);
  if (doc === undefined) return undefined;
  const parsed = occasionSchema.safeParse(doc.data);
  return parsed.success ? { occasion: parsed.data, version: doc.version } : undefined;
}

/** The birthdays of all valid people with one, by name; the name stays on the own device (T3). */
export function listBirthdays(store: DocumentStore): BirthdayEntry[] {
  const list: BirthdayEntry[] = [];
  for (const doc of store.list('person')) {
    const parsed = personSchema.safeParse(doc.data);
    if (!parsed.success || parsed.data.birthday === undefined) continue;
    const { id, name, birthday } = parsed.data;
    list.push({ personId: id, name, birthday });
  }
  list.sort((a, b) => a.name.localeCompare(b.name, 'de') || compareText(a.personId, b.personId));
  return list.slice(0, MAX_BIRTHDAYS);
}

/** The checked occasion, or its findings; the kind must be one of the settings (`unknown-type`). */
function check(store: DocumentStore, input: unknown, id: string): Written | Occasion {
  const base = typeof input === 'object' && input !== null ? input : {};
  const checked = validate(occasionSchema, { ...base, id });
  if (!checked.ok) return invalid(checked.findings);
  const types = getSettings(store).occasionTypes;
  if (!types.some((type) => type.id === checked.value.typeId)) {
    return invalid([{ level: 'error', path: 'typeId', code: 'unknown-type' }]);
  }
  return checked.value;
}

function written(
  store: DocumentStore,
  ctx: CommandContext,
  command: string,
  occasion: Occasion,
  expectedVersion: number | null,
): Written {
  const result = store.write({ command, by: ctx.by, at: ctx.now }, [
    { type: 'put', kind: 'occasion', id: occasion.id, expectedVersion, data: occasion },
  ]);
  if (!result.ok) return conflictOf(result);
  return {
    ok: true,
    value: { id: occasion.id, version: result.documents[0]?.version ?? 1, tx: result.tx },
  };
}

/** Command `occasion.create`; a sent id does not count; at most `MAX_OCCASIONS`. */
export function createOccasion(store: DocumentStore, ctx: CommandContext, input: unknown): Written {
  if (store.list('occasion').length >= MAX_OCCASIONS) {
    return invalid([{ level: 'error', path: '', code: 'too-many-occasions' }]);
  }
  const occasion = check(store, input, ctx.newId());
  if ('ok' in occasion) return occasion;
  return written(store, ctx, 'occasion.create', occasion, null);
}

/** Command `occasion.update`: the whole occasion as sent. */
export function updateOccasion(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  expectedVersion: number,
  input: unknown,
): Written {
  if (store.get('occasion', id) === undefined) return { ok: false, reason: 'not-found' };
  const occasion = check(store, input, id);
  if ('ok' in occasion) return occasion;
  return written(store, ctx, 'occasion.update', occasion, expectedVersion);
}

/** Command `occasion.delete`. */
export function deleteOccasion(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  expectedVersion: number,
): CommandResult<{ tx: number }> {
  if (store.get('occasion', id) === undefined) return { ok: false, reason: 'not-found' };
  const result = store.write({ command: 'occasion.delete', by: ctx.by, at: ctx.now }, [
    { type: 'delete', kind: 'occasion', id, expectedVersion },
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { tx: result.tx } };
}

/** Command `person.set-birthday`: any account, for any person; `null` removes it (finding `birthday`). */
export function setBirthday(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  input: { birthday: unknown; version: number },
): CommandResult<{ version: number; tx: number }> {
  const current = getPerson(store, id);
  if (current === undefined) return { ok: false, reason: 'not-found' };
  const person: Person = { ...current.person };
  delete person.birthday;
  if (input.birthday !== null) {
    const checked = validate(birthdaySchema, input.birthday);
    if (!checked.ok) {
      const findings = checked.findings.map((f) => ({
        ...f,
        path: f.path === '' ? 'birthday' : `birthday.${f.path}`,
      }));
      return { ok: false, reason: 'invalid', findings };
    }
    person.birthday = checked.value;
  }
  const result = store.write({ command: 'person.set-birthday', by: ctx.by, at: ctx.now }, [
    { type: 'put', kind: 'person', id, expectedVersion: input.version, data: person },
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { version: result.documents[0]?.version ?? 0, tx: result.tx } };
}

/** Longest lead time of a kind plus a margin for events that began earlier (T4). */
const NEAR_BEFORE_DAYS = 60;
const NEAR_AFTER_DAYS = 60;

/**
 * For each date the special days near it (own, birthdays, holidays of the region), nearest first;
 * asked once per date, for the occasion reason of the suggestions (T4, ADR-024).
 */
export function occasionsNear(
  store: DocumentStore,
  settings: Settings,
): (date: string) => NearOccasion[] {
  const occasions = listOccasions(store).occasions.map((o) => o.occasion);
  const birthdays = listBirthdays(store);
  const feedEvents = listFeedEvents(store);
  const cache = new Map<string, NearOccasion[]>();
  return (date) => {
    const known = cache.get(date);
    if (known !== undefined) return known;
    const items = calendarItems({
      from: addDays(date, -NEAR_BEFORE_DAYS),
      to: addDays(date, NEAR_AFTER_DAYS),
      entries: [],
      trips: [],
      recipeTitles: new Map(),
      meals: settings.meals,
      occasions,
      birthdays,
      region: settings.region,
      types: settings.occasionTypes,
      feedEvents,
    });
    const near = nearOccasions({ date, items, types: settings.occasionTypes });
    cache.set(date, near);
    return near;
  };
}
