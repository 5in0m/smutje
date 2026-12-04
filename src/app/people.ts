// Use cases of the people of the household: list for every account, create, rename, preferences (M1), delete (with the ratings, M2) as undoable commands; a person with an account stays (ADR-004).
import type { PersonView, UpdatePreferencesRequest } from '../domain/contract/accounts.ts';
import { PERSON_NAME_MAX } from '../domain/contract/accounts.ts';
import type { Finding } from '../domain/model/result.ts';
import { personSchema, type AvoidGroup, type Person } from '../domain/model/schema.ts';
import type { AccountStore, DocumentStore } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { getFood } from './foods.ts';
import { ratingDeleteOps } from './ratings.ts';

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Every valid person by name (de), then id, with the account that belongs to it. */
export function listPeople(store: DocumentStore, accounts: AccountStore): { people: PersonView[] } {
  const accountOf = new Map(accounts.listAccounts().map((a) => [a.personId, a.id]));
  const people: PersonView[] = [];
  for (const doc of store.list('person')) {
    const parsed = personSchema.safeParse(doc.data);
    if (!parsed.success) continue;
    const { id, name } = parsed.data;
    people.push({ id, name, accountId: accountOf.get(id) ?? null, version: doc.version });
  }
  people.sort((a, b) => a.name.localeCompare(b.name, 'de') || compareText(a.id, b.id));
  return { people };
}

/** The trimmed name, or the finding for one that is empty or too long. */
function checkName(name: string): { ok: true; name: string } | { ok: false; findings: Finding[] } {
  const trimmed = name.trim();
  if (trimmed.length >= 1 && trimmed.length <= PERSON_NAME_MAX) return { ok: true, name: trimmed };
  return {
    ok: false,
    findings: [
      { level: 'error', path: 'name', code: 'length', params: { min: 1, max: PERSON_NAME_MAX } },
    ],
  };
}

function readPerson(store: DocumentStore, id: string): Person | undefined {
  const parsed = personSchema.safeParse(store.get('person', id)?.data);
  return parsed.success ? parsed.data : undefined;
}

export function createPerson(
  store: DocumentStore,
  ctx: CommandContext,
  input: { name: string },
): CommandResult<{ id: string; version: number; tx: number }> {
  const checked = checkName(input.name);
  if (!checked.ok) return { ok: false, reason: 'invalid', findings: checked.findings };
  const person: Person = {
    id: ctx.newId(),
    name: checked.name,
    diet: 'all',
    dislikes: [],
    intolerances: [],
    favorites: [],
  };
  const result = store.write({ command: 'person.create', by: ctx.by, at: ctx.now }, [
    { type: 'put', kind: 'person', id: person.id, expectedVersion: null, data: person },
  ]);
  if (!result.ok) return conflictOf(result);
  const version = result.documents[0]?.version ?? 1;
  return { ok: true, value: { id: person.id, version, tx: result.tx } };
}

/** Any account may rename any person, its own too; the other fields stay. */
export function renamePerson(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  input: { name: string; version: number },
): CommandResult<{ version: number; tx: number }> {
  const checked = checkName(input.name);
  if (!checked.ok) return { ok: false, reason: 'invalid', findings: checked.findings };
  const person = readPerson(store, id);
  if (person === undefined) return { ok: false, reason: 'not-found' };
  const result = store.write({ command: 'person.rename', by: ctx.by, at: ctx.now }, [
    {
      type: 'put',
      kind: 'person',
      id,
      expectedVersion: input.version,
      data: { ...person, name: checked.name },
    },
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { version: result.documents[0]?.version ?? 0, tx: result.tx } };
}

/** One valid person with its version, for every account. */
export function getPerson(
  store: DocumentStore,
  id: string,
): { person: Person; version: number } | undefined {
  const doc = store.get('person', id);
  const parsed = personSchema.safeParse(doc?.data);
  return doc !== undefined && parsed.success
    ? { person: parsed.data, version: doc.version }
    : undefined;
}

/** A finding for every food in the list the database does not know. */
function unknownFoods(store: DocumentStore, path: string, foodIds: readonly string[]): Finding[] {
  return foodIds.flatMap((foodId, index) =>
    getFood(store, foodId) === undefined
      ? [{ level: 'error', path: `${path}.${String(index)}`, code: 'unknown-food' } as const]
      : [],
  );
}

/** One entry per group: duplicates merge, their exceptions are joined (ADR-059). */
function mergeGroups(groups: readonly AvoidGroup[]): AvoidGroup[] {
  const merged = new Map<AvoidGroup['group'], Set<string>>();
  for (const g of groups) {
    const set = merged.get(g.group) ?? new Set<string>();
    g.except.forEach((e) => set.add(e));
    merged.set(g.group, set);
  }
  return [...merged].map(([group, except]) => ({ group, except: [...except] }));
}

/** Command `person.update-preferences`: any account, for any person; duplicates are dropped, the other fields stay. */
export function updatePreferences(
  store: DocumentStore,
  ctx: CommandContext,
  id: string,
  input: UpdatePreferencesRequest,
): CommandResult<{ version: number; tx: number }> {
  const current = getPerson(store, id);
  if (current === undefined) return { ok: false, reason: 'not-found' };
  const dislikes = [...new Set(input.dislikes)];
  const intolerances = [...new Set(input.intolerances)];
  const avoidGroups = input.avoidGroups === undefined ? undefined : mergeGroups(input.avoidGroups);
  const findings = [
    ...unknownFoods(store, 'dislikes', dislikes),
    ...unknownFoods(store, 'intolerances', intolerances),
    ...(avoidGroups ?? []).flatMap((g, i) =>
      unknownFoods(store, `avoidGroups.${String(i)}.except`, g.except),
    ),
  ];
  if (findings.length > 0) return { ok: false, reason: 'invalid', findings };
  const { sex: oldSex, activity: oldActivity, ...rest } = current.person;
  const sex = input.sex === undefined ? oldSex : (input.sex ?? undefined);
  const activity = input.activity === undefined ? oldActivity : (input.activity ?? undefined);
  const person: Person = {
    ...rest,
    diet: input.diet,
    dislikes,
    intolerances,
    ...(avoidGroups === undefined ? {} : { avoidGroups }),
    ...(sex === undefined ? {} : { sex }),
    ...(activity === undefined ? {} : { activity }),
  };
  const result = store.write({ command: 'person.update-preferences', by: ctx.by, at: ctx.now }, [
    { type: 'put', kind: 'person', id, expectedVersion: input.version, data: person },
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { version: result.documents[0]?.version ?? 0, tx: result.tx } };
}

/** Only a person without account; the account is removed first. The ratings of the person go with it (M2). */
export function deletePerson(
  store: DocumentStore,
  accounts: AccountStore,
  ctx: CommandContext,
  id: string,
  version: number,
): CommandResult<{ tx: number }> {
  if (store.get('person', id) === undefined) return { ok: false, reason: 'not-found' };
  if (accounts.listAccounts().some((a) => a.personId === id)) {
    return {
      ok: false,
      reason: 'invalid',
      findings: [{ level: 'error', path: '', code: 'has-account' }],
    };
  }
  const result = store.write({ command: 'person.delete', by: ctx.by, at: ctx.now }, [
    { type: 'delete', kind: 'person', id, expectedVersion: version },
    ...ratingDeleteOps(store, { personId: id }),
  ]);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { tx: result.tx } };
}
