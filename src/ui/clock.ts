// The clock of the interface: today's date where the device is; domain and app get it as a parameter (ARCHITECTURE.md §3).

const pad = (value: string): string => value.padStart(2, '0');

/** The calendar date `YYYY-MM-DD` of `iso` in `timeZone`. */
export function localDate(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('de-DE', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(iso));
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((entry) => entry.type === type)?.value ?? '';
  return `${part('year')}-${pad(part('month'))}-${pad(part('day'))}`;
}

/** Today on this device. */
export function today(): string {
  return localDate(new Date().toISOString(), Intl.DateTimeFormat().resolvedOptions().timeZone);
}
