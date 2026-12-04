// The suggestion list's helpers: the request from the plan form, sentences of reasons and blocks with the first two names joined (P9, ADR-018).
import type { SuggestRequest, Suggestion } from '../domain/contract/suggest.ts';
import { de, fill } from './i18n/de.ts';

type Params = Readonly<Record<string, string | number>>;
type Reason = Suggestion['reasons'][number];
type Block = Suggestion['blocks'][number];

/** `food` and `food2` (or `name`, `name2`) as „A und B“. */
function joined(params: Params, key: string): string {
  const first = params[key];
  const second = params[`${key}2`];
  if (first === undefined) return '';
  return second === undefined
    ? String(first)
    : `${String(first)}${de.suggest.and}${String(second)}`;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function values(params: Params): Record<string, string | number> {
  const avg = params['avg'];
  const date = params['date'];
  const day = params['day'];
  return {
    ...params,
    food: joined(params, 'food'),
    name: joined(params, 'name'),
    ...(typeof avg === 'number' ? { avg: avg.toLocaleString('de-DE') } : {}),
    // „23.11.“ (M4: a leftover keeps until then).
    ...(typeof date === 'string' && ISO_DATE.test(date)
      ? { date: `${date.slice(8, 10)}.${date.slice(5, 7)}.` }
      : {}),
    // „Do., 26.11.“ (M5: where an entry moves).
    ...(typeof day === 'string' && ISO_DATE.test(day) ? { day: shortDay(day) } : {}),
  };
}

const SHORT_DAY = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short',
  day: 'numeric',
  month: 'numeric',
  timeZone: 'UTC',
});

function shortDay(date: string): string {
  return SHORT_DAY.format(new Date(`${date}T00:00:00Z`));
}

const REASONS: Partial<Record<Reason['code'], string>> = {
  expiring: de.reason.expiring,
  pantry: de.reason.pantry,
  season: de.reason.season,
  favorite: de.reason.favorite,
  stars: de.reason.stars,
  dislike: de.reason.dislike,
  'too-soon': de.reason.tooSoon,
  'unknown-time': de.reason.unknownTime,
  review: de.reason.review,
  leftover: de.reason.leftover,
  occasion: de.reason.occasion,
  replacement: de.reason.replacement,
  moved: de.reason.moved,
  dropped: de.reason.dropped,
  'too-much-meat': de.reason.tooMuchMeat,
  'too-much-fish': de.reason.tooMuchFish,
  'fish-missing': de.reason.fishMissing,
  'legumes-missing': de.reason.legumesMissing,
  vegetables: de.reason.vegetables,
  wholegrain: de.reason.wholegrain,
};

const BLOCKS: Partial<Record<Block['code'], string>> = {
  veto: de.block.veto,
  unavailable: de.block.unavailable,
  'too-long': de.block.tooLong,
  'fixed-basis': de.block.fixedBasis,
};

/** The sentence of a reason; a code without text (later steps) gives an empty string. */
export function reasonText(reason: Reason): string {
  // „Umplanen“ names the day an ingredient expires (M5).
  const template =
    reason.code === 'expiring' && reason.params['date'] !== undefined
      ? de.reason.expiresBefore
      : REASONS[reason.code];
  if (template === undefined) return '';
  const text = fill(template, values(reason.params));
  const days = reason.params['days'];
  // „Passt zu Advent: Advent (in 3 Tagen)“ (T4).
  return reason.code === 'occasion' && typeof days === 'number' && days > 0
    ? `${text} ${fill(de.reason.occasionIn, { days })}`
    : text;
}

export function blockText(block: Block): string {
  const template = BLOCKS[block.code];
  return template === undefined ? '' : fill(template, values(block.params));
}

/** Health penalties of the week (M8): shown only when they outweigh the plus points (P43). */
const HEALTH_PENALTIES: ReadonlySet<Reason['code']> = new Set(['too-much-meat', 'too-much-fish']);

/** At most `max` reasons with a text, most points first; health penalties only when they outweigh the plus points, then first (P43). */
export function shownReasons(reasons: readonly Reason[], max = 3): Reason[] {
  const texted = reasons.filter((reason) => reasonText(reason) !== '');
  const health = texted.filter((reason) => HEALTH_PENALTIES.has(reason.code));
  const others = texted.filter((reason) => !HEALTH_PENALTIES.has(reason.code));
  const plus = others.reduce((sum, reason) => sum + Math.max(reason.points, 0), 0);
  const penalty = health.reduce((sum, reason) => sum - Math.min(reason.points, 0), 0);
  return (penalty > plus ? [...health, ...others] : others).slice(0, max);
}

/** Page size of the list (P9). */
export const PAGE = 5;

/** By hand (mode 3) unless `mode` says `auto` (M5: a replacement); persons only when the field holds a valid number, the entry itself not as an earlier meal. */
export function suggestBody(
  form: { date: string; mealId: string; persons: string; personIds: readonly string[] | undefined },
  entryId: string | undefined,
  offset: number,
  mode: SuggestRequest['mode'] = 'manual',
): SuggestRequest {
  const persons = Number(form.persons.trim());
  return {
    date: form.date,
    mealId: form.mealId,
    mode,
    offset,
    limit: PAGE,
    ...(Number.isInteger(persons) && persons >= 1 && persons <= 100 ? { persons } : {}),
    ...(form.personIds === undefined ? {} : { personIds: [...form.personIds] }),
    ...(entryId === undefined ? {} : { entryId }),
  };
}
