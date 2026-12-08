// Which logo „Heute“ shows on a date: a festive one on fixed days of the year, else the usual logo; a single day wins over a period (Y1, ADR-069).
import { de } from './i18n/de.ts';

/** The occasions with their own picture in public/anlass/<id>-320.png. */
export type OccasionId =
  | 'pizza-day'
  | 'pi-day'
  | 'april-fools'
  | 'towel-day'
  | 'midsummer'
  | 'cat-day'
  | 'pirate-day'
  | 'halloween'
  | 'advent'
  | 'new-years-eve';

export interface Occasion<Id extends string = OccasionId> {
  id: Id;
  /** First and last day as `MM-DD`, both included; `from` is never after `to` (no period across New Year). */
  from: string;
  to: string;
}

export const OCCASIONS: readonly Occasion[] = [
  { id: 'pizza-day', from: '02-09', to: '02-09' },
  { id: 'pi-day', from: '03-14', to: '03-14' },
  { id: 'april-fools', from: '04-01', to: '04-01' },
  { id: 'towel-day', from: '05-25', to: '05-25' },
  { id: 'midsummer', from: '06-21', to: '06-28' },
  { id: 'cat-day', from: '08-08', to: '08-08' },
  { id: 'pirate-day', from: '09-19', to: '09-19' },
  { id: 'halloween', from: '10-25', to: '10-31' },
  { id: 'advent', from: '12-01', to: '12-24' },
  { id: 'new-years-eve', from: '12-31', to: '12-31' },
];

/** The usual logo (ADR-055). */
export const LOGO_SRC = '/logo-320.png';

/** The occasion on `date` (`YYYY-MM-DD`): a single day wins over a period, otherwise the first in the list. */
export function occasionOn<Id extends string>(
  date: string,
  occasions: readonly Occasion<Id>[],
): Id | undefined {
  const day = date.slice(5, 10);
  const hits = occasions.filter((occasion) => occasion.from <= day && day <= occasion.to);
  return (hits.find((occasion) => occasion.from === occasion.to) ?? hits[0])?.id;
}

const ALT: Readonly<Record<OccasionId, string>> = de.brand.occasions;

/** Picture and text of the logo on „Heute“ for `date`. */
export function logoOn(date: string): { src: string; alt: string } {
  const id = occasionOn(date, OCCASIONS);
  return id === undefined
    ? { src: LOGO_SRC, alt: de.brand.logo }
    : { src: `/anlass/${id}-320.png`, alt: ALT[id] };
}
