// Reads a .ics file into special days: a preview with duplicates and a guessed kind, then the chosen events as occasions in one undoable command (T5, P13, ADR-024).
import { MAX_IMPORT_PICKS } from '../domain/contract/connections.ts';
import { guessOccasionType, parseIcs, type SkipReason } from '../domain/calendar/ical-read.ts';
import { validate, type Finding } from '../domain/model/result.ts';
import {
  MAX_OCCASIONS,
  occasionSchema,
  type Occasion,
  type Settings,
} from '../domain/model/schema.ts';
import type { DocumentKind, DocumentStore, WriteOp } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { listOccasions } from './occasions.ts';
import { getSettings } from './settings.ts';

export { MAX_IMPORT_PICKS };

export interface PreviewEvent {
  index: number;
  title: string;
  date: string;
  endDate?: string;
  time?: string;
  repeat: Occasion['repeat'];
  typeId: string;
  duplicate: boolean;
}
export type IcsPreview =
  | {
      events: PreviewEvent[];
      skipped: { reason: SkipReason; title?: string }[];
      simplified: number;
    }
  | { error: 'not-ical' | 'too-many' };

/** The kind of document a Smutje key stands for, and its id. */
function keyTarget(key: string): { kind: DocumentKind; id: string } | undefined {
  const uuid = /^(meal|trip|occasion|birthday)-([0-9a-f-]{36})/.exec(key);
  if (uuid === null) return undefined;
  const kinds: Record<string, DocumentKind> = {
    meal: 'plan-entry',
    trip: 'shopping-trip',
    occasion: 'occasion',
    birthday: 'person',
  };
  const kind = kinds[uuid[1] ?? ''];
  return kind === undefined ? undefined : { kind, id: uuid[2] ?? '' };
}

/** The events of `text` with their guessed kind; `duplicate` if the same title and date exist or the Smutje key points to something there. */
export function previewIcs(store: DocumentStore, text: string, settings: Settings): IcsPreview {
  const parsed = parseIcs(text, { timeZone: settings.timeZone });
  if ('error' in parsed) return parsed;
  const known = new Set(
    listOccasions(store).occasions.map((o) => `${o.occasion.title}|${o.occasion.date}`),
  );
  const events = parsed.events.map((event, index): PreviewEvent => {
    const target = event.smutjeKey === undefined ? undefined : keyTarget(event.smutjeKey);
    const holiday = event.smutjeKey?.startsWith('holiday-') === true;
    const duplicate =
      known.has(`${event.title}|${event.date}`) ||
      holiday ||
      (target !== undefined && store.get(target.kind, target.id) !== undefined);
    return {
      index,
      title: event.title,
      date: event.date,
      ...(event.endDate === undefined ? {} : { endDate: event.endDate }),
      ...(event.time === undefined ? {} : { time: event.time }),
      repeat: event.repeat,
      typeId: guessOccasionType(event.title, settings.occasionTypes),
      duplicate,
    };
  });
  return { events, skipped: parsed.skipped, simplified: parsed.simplified };
}

const invalid = (code: string, path = ''): CommandResult<never> => ({
  ok: false,
  reason: 'invalid',
  findings: [{ level: 'error', path, code }],
});

/**
 * Command `occasion.import`: reads `text` again and creates one occasion per pick, all in one
 * undoable command; at most `MAX_IMPORT_PICKS` picks and `MAX_OCCASIONS` occasions in all.
 */
export function importOccasions(
  store: DocumentStore,
  ctx: CommandContext,
  input: { text: string; picks: readonly { index: number; typeId: string }[] },
): CommandResult<{ count: number; tx: number }> {
  if (input.picks.length === 0) return invalid('no-picks', 'picks');
  if (input.picks.length > MAX_IMPORT_PICKS) return invalid('too-many-picks', 'picks');
  if (store.list('occasion').length + input.picks.length > MAX_OCCASIONS) {
    return invalid('too-many-occasions');
  }
  const settings = getSettings(store);
  const parsed = parseIcs(input.text, { timeZone: settings.timeZone });
  if ('error' in parsed) return invalid(parsed.error, 'text');
  const types = new Set(settings.occasionTypes.map((type) => type.id));
  const seen = new Set<number>();
  const ops: WriteOp[] = [];
  const findings: Finding[] = [];
  for (const [n, pick] of input.picks.entries()) {
    const event = parsed.events[pick.index];
    if (event === undefined || seen.has(pick.index)) {
      findings.push({ level: 'error', path: `picks.${String(n)}.index`, code: 'index' });
      continue;
    }
    seen.add(pick.index);
    if (!types.has(pick.typeId)) {
      findings.push({ level: 'error', path: `picks.${String(n)}.typeId`, code: 'unknown-type' });
      continue;
    }
    const checked = validate(occasionSchema, {
      id: ctx.newId(),
      title: event.title,
      typeId: pick.typeId,
      date: event.date,
      ...(event.endDate === undefined ? {} : { endDate: event.endDate }),
      ...(event.time === undefined ? {} : { time: event.time }),
      ...(event.minutes === undefined ? {} : { minutes: event.minutes }),
      repeat: event.repeat,
    });
    if (!checked.ok) {
      findings.push(
        ...checked.findings.map((f) => ({ ...f, path: `picks.${String(n)}.${f.path}` })),
      );
      continue;
    }
    ops.push({
      type: 'put',
      kind: 'occasion',
      id: checked.value.id,
      expectedVersion: null,
      data: checked.value,
    });
  }
  if (findings.length > 0) return { ok: false, reason: 'invalid', findings };
  const result = store.write({ command: 'occasion.import', by: ctx.by, at: ctx.now }, ops);
  if (!result.ok) return conflictOf(result);
  return { ok: true, value: { count: ops.length, tx: result.tx } };
}
