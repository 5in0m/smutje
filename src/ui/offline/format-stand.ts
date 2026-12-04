// When an area was last synced, as shown under its button: "heute 14:32", "gestern 18:05", "12.11. 09:10" (ADR-017).
import { de, fill } from '../i18n/de.ts';

interface LocalParts {
  year: number;
  month: number;
  day: number;
  time: string;
}

function localParts(iso: string, timeZone: string): LocalParts {
  const parts = new Intl.DateTimeFormat('de-DE', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((entry) => entry.type === type)?.value ?? '';
  return {
    year: Number(part('year')),
    month: Number(part('month')),
    day: Number(part('day')),
    time: `${part('hour')}:${part('minute')}`,
  };
}

/** Days between two calendar dates, counted in UTC so that summer time does not matter. */
const dayNumber = ({ year, month, day }: LocalParts): number =>
  Date.UTC(year, month - 1, day) / 86_400_000;

const pad = (value: number): string => String(value).padStart(2, '0');

export function formatStand(atIso: string, nowIso: string, timeZone: string): string {
  const at = localParts(atIso, timeZone);
  const now = localParts(nowIso, timeZone);
  const days = dayNumber(now) - dayNumber(at);
  if (days === 0) return fill(de.sync.today, { time: at.time });
  if (days === 1) return fill(de.sync.yesterday, { time: at.time });
  const date = `${pad(at.day)}.${pad(at.month)}.`;
  return at.year === now.year ? `${date} ${at.time}` : `${date}${String(at.year)} ${at.time}`;
}

/** Day and time without the year, e.g. "21.11. 10:15", for the two sides of a conflict. */
export function formatMoment(atIso: string, timeZone: string): string {
  const at = localParts(atIso, timeZone);
  return `${pad(at.day)}.${pad(at.month)}. ${at.time}`;
}
