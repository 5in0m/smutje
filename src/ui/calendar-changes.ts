// Texts of the changes from the calendar: kind, „vorher“ and „nachher“ as day, time and title, the note of the status (T6, ADR-040).
import type { CalendarChangeView } from '../domain/contract/connections.ts';
import { de } from './i18n/de.ts';

type Shape = NonNullable<CalendarChangeView['before']>;

const dayFormat = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

/** „Do., 3. Dez., 18:00 · Abend: Linsensuppe“; without a time only the day. */
export function shapeText(shape: Shape): string {
  const day = dayFormat.format(new Date(`${shape.date}T00:00:00Z`));
  const when = shape.time === undefined ? day : `${day}, ${shape.time}`;
  return shape.summary === '' ? when : `${when} · ${shape.summary}`;
}

export function kindText(kind: CalendarChangeView['kind']): string {
  return de.changes[kind];
}

/** The note under a card; undefined when nothing needs saying. */
export function statusNote(status: CalendarChangeView['status']): string | undefined {
  if (status === 'read-only') return de.changes.readOnly;
  if (status === 'changed-meanwhile') return de.changes.changedMeanwhile;
  if (status === 'recipe-to-text') return de.changes.recipeToText;
  return undefined;
}

/** Only these can be applied; the others only discarded. */
export const canApply = (status: CalendarChangeView['status']): boolean =>
  status === 'ok' || status === 'recipe-to-text';
