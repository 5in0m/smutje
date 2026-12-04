// Labels for the plan info at a recipe: "Mi. 25.11. Abendessen" and "12.11.2026" (U5, ARCHITECTURE.md §8).
const weekday = new Intl.DateTimeFormat('de-DE', { weekday: 'short', timeZone: 'UTC' });

/** `2026-11-25` and `Abendessen` give `Mi. 25.11. Abendessen`; without a meal name only the date. */
export function planDayLabel(date: string, mealName: string): string {
  const [, month = '', day = ''] = date.split('-');
  // Newer ICU data writes "Mi" without the dot; the label always has it.
  const short = weekday.format(new Date(`${date}T00:00:00Z`));
  const label = `${short.endsWith('.') ? short : `${short}.`} ${day}.${month}.`;
  return mealName === '' ? label : `${label} ${mealName}`;
}

/** `2026-11-12` gives `12.11.2026`. */
export function cookedDateLabel(date: string): string {
  const [year = '', month = '', day = ''] = date.split('-');
  return `${day}.${month}.${year}`;
}
