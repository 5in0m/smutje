// Pure helpers of the page "KI": amounts in German, dollar input as µ$, model search (ADR-029).
import type { AiModel } from '../domain/ai/config.ts';
import { de } from './i18n/de.ts';

/** What "Dieses Modell nehmen" sends; prices and images only for a model without price. */
export interface ModelChoice {
  modelId: string;
  inputMicroUsdPerMTok?: number;
  outputMicroUsdPerMTok?: number;
  images?: boolean;
}

/** At most this many models in the list. */
export const MODELS_SHOWN = 50;

const MICRO = 1_000_000;
const twoDigits = new Intl.NumberFormat('de-DE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Whole µ$ (or µ€) as an amount with 2 decimals and a decimal comma: 1_234_567 → "1,23". */
export function formatMicro(micro: number): string {
  return twoDigits.format(micro / MICRO);
}

/** Euro with 2 decimals: 2.5 → "2,50". */
export function formatEur(eur: number): string {
  return twoDigits.format(eur);
}

/** Dollars typed by hand ("0,25", "3.5", "12") as whole µ$; `undefined` if it is no amount up to 1000 $. */
export function parseDollars(text: string): number | undefined {
  const match = /^(\d{1,4})(?:[.,](\d{1,6}))?$/.exec(text.trim());
  if (match === null) return undefined;
  const [, whole = '0', fraction = ''] = match;
  const micro = Number(whole) * MICRO + Number(fraction.padEnd(6, '0'));
  return micro <= 1000 * MICRO ? micro : undefined;
}

/** Matches in id or name, ignoring case; with `onlyImages` only models that read images; the chosen first. */
export function filterModels(
  models: readonly AiModel[],
  query: string,
  onlyImages: boolean,
  chosenId: string,
): AiModel[] {
  const needle = query.trim().toLocaleLowerCase('de');
  const matches = models.filter(
    (model) =>
      (!onlyImages || model.images) &&
      (needle === '' ||
        model.id.toLocaleLowerCase('de').includes(needle) ||
        model.name.toLocaleLowerCase('de').includes(needle)),
  );
  const chosen = matches.filter((model) => model.id === chosenId);
  const others = matches.filter((model) => model.id !== chosenId);
  return [...chosen, ...others].slice(0, MODELS_SHOWN);
}

/** The text for a reason of the server; unknown codes get the general text. */
export function reasonText(code: string): string {
  return Object.hasOwn(de.ai.reasons, code)
    ? de.ai.reasons[code as keyof typeof de.ai.reasons]
    : de.findings.other;
}
