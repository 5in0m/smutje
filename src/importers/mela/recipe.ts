// Turns one Mela recipe (parsed JSON) into a recipe draft; Mela files are untrusted input (ARCHITECTURE.md §9, §11, ADR-010).
import { z } from 'zod';
import { parseIngredientLines } from '../../domain/ingredients/parse-line.ts';
import { parseYield, toPerPerson } from '../../domain/ingredients/yield.ts';
import { validate } from '../../domain/model/result.ts';
import type { Finding, Result } from '../../domain/model/result.ts';
import { recipeDraftSchema } from '../../domain/model/schema.ts';
import type { RecipeDraft } from '../../domain/model/schema.ts';
import { normalizeRecipeUrl } from '../link/normalize-url.ts';

const MAX_MINUTES = 10000;

const melaSchema = z.looseObject({
  id: z.string().optional(),
  title: z.string().optional(),
  text: z.string().optional(),
  link: z.string().optional(),
  yield: z.string().optional(),
  prepTime: z.string().optional(),
  cookTime: z.string().optional(),
  totalTime: z.string().optional(),
  ingredients: z.string().optional(),
  instructions: z.string().optional(),
  notes: z.string().optional(),
  nutrition: z.string().optional(),
  categories: z.array(z.string()).optional(),
  images: z.array(z.unknown()).optional(),
});

/** Free-text durations ("1 h 30 min", "1:30", "90") as whole minutes, or `undefined`. */
export function parseFreeDuration(input: string | undefined): number | undefined {
  const text = input?.trim().toLowerCase() ?? '';
  let minutes: number | undefined;
  const clock = /^(\d{1,3}):(\d{1,2})$/.exec(text);
  const words = /^(?:(\d+)\s*(?:h|std\.?|stunden?))?\s*(?:(\d+)\s*(?:min\.?|minuten?))?$/.exec(
    text,
  );
  if (clock !== null) minutes = Number(clock[1]) * 60 + Number(clock[2]);
  else if (/^\d+$/.test(text)) minutes = Number(text);
  else if (words !== null && (words[1] !== undefined || words[2] !== undefined)) {
    minutes = Number(words[1] ?? 0) * 60 + Number(words[2] ?? 0);
  }
  return minutes === undefined || minutes > MAX_MINUTES ? undefined : minutes;
}

function lines(text: string | undefined): string[] {
  return (text ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
}

function sourceOf(id: string | undefined, link: string | undefined, title: string) {
  const url = link !== undefined && link.length <= 2000 ? normalizeRecipeUrl(link) : undefined;
  const raw = id?.trim() ?? '';
  const key = raw !== '' ? raw : (url ?? title.toLowerCase());
  return {
    kind: 'mela' as const,
    ...(url === undefined ? {} : { url: link?.trim() }),
    key: `mela:${key}`.slice(0, 200),
  };
}

export function melaToDraft(input: unknown): Result<RecipeDraft> {
  const read = validate(melaSchema, input);
  if (!read.ok) return read;
  const mela = read.value;
  const title = mela.title?.trim() ?? '';
  if (title === '')
    return { ok: false, findings: [{ level: 'error', path: 'title', code: 'missing-title' }] };

  const parsedYield = parseYield(mela.yield);
  const tags = [
    ...new Set(
      (mela.categories ?? [])
        .map((tag) => tag.trim().slice(0, 40).trim())
        .filter((tag) => tag !== ''),
    ),
  ].slice(0, 30);
  const notes = [mela.text, mela.notes, mela.nutrition]
    .map((part) => part?.trim() ?? '')
    .filter((part) => part !== '')
    .join('\n\n')
    .slice(0, 10000);
  const draft: Record<string, unknown> = {
    title: title.slice(0, 200),
    basis: parsedYield.basis,
    ingredients: toPerPerson(
      parseIngredientLines(mela.ingredients ?? '').slice(0, 200),
      parsedYield,
    ),
    steps: lines(mela.instructions)
      .slice(0, 100)
      .map((step) => step.slice(0, 5000)),
    prepMinutes: parseFreeDuration(mela.prepTime),
    cookMinutes: parseFreeDuration(mela.cookTime),
    totalMinutes: parseFreeDuration(mela.totalTime),
    tags,
    notes: notes === '' ? undefined : notes,
    source: sourceOf(mela.id, mela.link, title),
    reviewNotes: parsedYield.notes,
  };
  if (parsedYield.sourceServings !== undefined)
    draft['sourceServings'] = parsedYield.sourceServings;

  const checked = validate(recipeDraftSchema, draft);
  if (!checked.ok) return checked;
  const count = mela.images?.length ?? 0;
  const findings: Finding[] =
    count > 0
      ? [{ level: 'warning', path: 'images', code: 'images-skipped', params: { count } }]
      : [];
  return { ok: true, value: checked.value, findings };
}
