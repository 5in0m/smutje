// Reads free-text ingredient lines such as "1 ½ EL Öl" into ingredients (ARCHITECTURE.md §6, ADR-010).
import { DECIMAL_PATTERN, parseDecimal } from '../model/decimal.ts';
import type { Ingredient } from '../model/schema.ts';
import type { UnitCode } from '../model/units.ts';

const UNIT_WORDS: Readonly<Record<string, UnitCode>> = {
  g: 'g',
  gr: 'g',
  gramm: 'g',
  kg: 'kg',
  kilo: 'kg',
  kilogramm: 'kg',
  ml: 'ml',
  milliliter: 'ml',
  l: 'l',
  liter: 'l',
  tl: 'tl',
  teelöffel: 'tl',
  teeloeffel: 'tl',
  el: 'el',
  esslöffel: 'el',
  essloeffel: 'el',
  prise: 'prise',
  prisen: 'prise',
  stück: 'stueck',
  stueck: 'stueck',
  stk: 'stueck',
  bund: 'bund',
  zehe: 'zehe',
  zehen: 'zehe',
  zweig: 'zweig',
  zweige: 'zweig',
  stiel: 'zweig',
  stiele: 'zweig',
  stängel: 'zweig',
  staengel: 'zweig',
  blatt: 'blatt',
  blätter: 'blatt',
  blaetter: 'blatt',
  stange: 'stange',
  stangen: 'stange',
  scheibe: 'scheibe',
  scheiben: 'scheibe',
  dose: 'dose',
  dosen: 'dose',
  packung: 'packung',
  packungen: 'packung',
  pck: 'packung',
  pkg: 'packung',
  päckchen: 'packung',
  becher: 'becher',
  flasche: 'flasche',
  flaschen: 'flasche',
  fl: 'flasche',
  tasse: 'tasse',
  tassen: 'tasse',
  handvoll: 'handvoll',
};

const FRACTION_CHARS: Readonly<Record<string, number>> = {
  '½': 0.5,
  '¼': 0.25,
  '¾': 0.75,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
  '⅛': 0.125,
};
const FRACTION_CLASS = '[½¼¾⅓⅔⅛]';

interface Quantity {
  value: number;
  rest: string;
}

const DECIMAL_START = new RegExp(`^(?!\\d+/\\d)(?:${DECIMAL_PATTERN})`);

/** Reads one quantity at the start of `text`; mixed numbers first, plain decimals last. */
function readQuantity(text: string): Quantity | undefined {
  const mixedChar = new RegExp(`^(\\d+)\\s*(${FRACTION_CLASS})`).exec(text);
  if (mixedChar?.[1] !== undefined && mixedChar[2] !== undefined) {
    const value = Number(mixedChar[1]) + (FRACTION_CHARS[mixedChar[2]] ?? 0);
    return { value, rest: text.slice(mixedChar[0].length) };
  }
  const mixedFraction = /^(\d+)\s+(\d+)\/(\d+)(?!\d)/.exec(text);
  if (mixedFraction?.[1] !== undefined && Number(mixedFraction[3]) !== 0) {
    const value = Number(mixedFraction[1]) + Number(mixedFraction[2]) / Number(mixedFraction[3]);
    return { value, rest: text.slice(mixedFraction[0].length) };
  }
  const fraction = /^(\d+)\/(\d+)(?!\d)/.exec(text);
  if (fraction?.[1] !== undefined && Number(fraction[2]) !== 0) {
    return {
      value: Number(fraction[1]) / Number(fraction[2]),
      rest: text.slice(fraction[0].length),
    };
  }
  const char = new RegExp(`^(${FRACTION_CLASS})`).exec(text);
  if (char?.[1] !== undefined) {
    return { value: FRACTION_CHARS[char[1]] ?? 0, rest: text.slice(1) };
  }
  const decimal = DECIMAL_START.exec(text);
  const value = decimal === null ? undefined : parseDecimal(decimal[0]);
  if (decimal !== null && value !== undefined) {
    return { value, rest: text.slice(decimal[0].length) };
  }
  return undefined;
}

/** Reads `<amount>` or `<amount> – <amountMax>` (dash, en dash or "bis"). */
export function readAmounts(
  text: string,
): { amount: number; amountMax?: number; rest: string } | undefined {
  const first = readQuantity(text);
  if (first === undefined) return undefined;
  const separator = /^(?:\s*[-–—]\s*|\s+bis\s+)/.exec(first.rest);
  if (separator !== null) {
    const second = readQuantity(first.rest.slice(separator[0].length));
    if (second !== undefined && second.value >= first.value) {
      return { amount: first.value, amountMax: second.value, rest: second.rest };
    }
  }
  return { amount: first.value, rest: first.rest };
}

export function readUnit(text: string): { unit?: UnitCode; rest: string } {
  const word = /^\s*(\p{L}+)\.?/u.exec(text);
  const unit = word?.[1] === undefined ? undefined : UNIT_WORDS[word[1].toLowerCase()];
  if (word === null || unit === undefined) return { rest: text };
  return { unit, rest: text.slice(word[0].length) };
}

const clip = (text: string, max: number): string => text.trim().slice(0, max).trim();

/** Splits the rest into name and note: a trailing bracket is a note, then the first comma splits. */
function readNameAndNote(rest: string): { name: string; note?: string } {
  let text = rest.trim();
  let bracketNote: string | undefined;
  const bracket = /\(([^()]*)\)\s*$/.exec(text);
  if (bracket?.[1] !== undefined) {
    bracketNote = bracket[1].trim();
    text = text.slice(0, bracket.index).trim();
  }
  const comma = text.indexOf(',');
  const name = comma === -1 ? text : text.slice(0, comma);
  const commaNote = comma === -1 ? undefined : text.slice(comma + 1).trim();
  const note = [commaNote, bracketNote]
    .filter((part) => part !== undefined && part !== '')
    .join(', ');
  return note === '' ? { name: clip(name, 200) } : { name: clip(name, 200), note: clip(note, 200) };
}

const PART_OF =
  /^((?:saft|abrieb|schale|zesten?)(?:\s+und\s+(?:saft|abrieb|schale|zesten?))?)\s+(?:(?:von|aus)\s+)?(?:(einer|eines|einem)\s+)?/iu;

/** „Saft von 1 Zitrone“, „Abrieb einer Orange“: the fruit with the part as note (K10, ADR-072); else undefined. */
function readPartOf(text: string): Ingredient | undefined {
  const head = PART_OF.exec(text);
  if (head?.[1] === undefined) return undefined;
  const rest = text.slice(head[0].length);
  const amounts = head[2] === undefined ? readAmounts(rest) : { amount: 1, rest };
  if (amounts === undefined || amounts.amount <= 0 || amounts.amount > 100000) return undefined;
  const { name, note } = readNameAndNote(amounts.rest);
  if (name === '') return undefined;
  const part = head[1].trim();
  return {
    amount: amounts.amount,
    name,
    note: clip(note === undefined ? part : `${part}, ${note}`, 200),
  };
}

export function parseIngredientLine(line: string): Ingredient | undefined {
  const text = line.trim();
  if (text === '') return undefined;
  const whole: Ingredient = { name: clip(text, 200) };
  const partOf = readPartOf(text);
  if (partOf !== undefined) return partOf;
  const amounts = readAmounts(text);
  if (amounts === undefined || amounts.amount <= 0 || amounts.amount > 100000) return whole;
  const { unit, rest } = readUnit(amounts.rest);
  const { name, note } = readNameAndNote(rest);
  if (name === '') return whole;
  const ingredient: Ingredient = { amount: amounts.amount, name };
  if (amounts.amountMax !== undefined && amounts.amountMax <= 100000) {
    ingredient.amountMax = amounts.amountMax;
  }
  if (unit !== undefined) ingredient.unit = unit;
  if (note !== undefined) ingredient.note = note;
  return ingredient;
}

/** One ingredient per line; `Name:` or `# Name` starts a group for the following lines. */
export function parseIngredientLines(text: string): Ingredient[] {
  const result: Ingredient[] = [];
  let group: string | undefined;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '') continue;
    if (line.startsWith('#')) {
      const name = clip(line.replace(/^#+/, ''), 100);
      group = name === '' ? undefined : name;
      continue;
    }
    const ingredient = parseIngredientLine(line);
    if (ingredient === undefined) continue;
    if (ingredient.amount === undefined && line.endsWith(':')) {
      const name = clip(line.slice(0, -1), 100);
      if (name !== '') group = name;
      continue;
    }
    result.push(group === undefined ? ingredient : { ...ingredient, group });
  }
  return result;
}
