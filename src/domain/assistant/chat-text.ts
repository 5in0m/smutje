// The text a person pastes into a chat of their choice to get a plan proposal back: places, household, pantry, plan, shopping list, season and candidates – no names of persons, preferences, prices or stores; pure (Z4, ADR-037, ADR-036).

export const CHAT_TEXT_MAX = 40_000;

export interface ChatTextInput {
  today: string;
  slots: { date: string; mealId: string; mealName: string }[];
  household: {
    persons: number;
    diet?: { diets: { diet: string; count: number }[]; avoid: { name: string; count: number }[] };
  };
  pantry?: {
    name: string;
    amount: number | null;
    unit: string | null;
    bestBefore: string | null;
    expiring: boolean;
    leftoverPortions: number | null;
  }[];
  plan?: { date: string; mealId: string; title: string }[];
  shopping?: { name: string; amount: number | null; unit: string | null }[];
  inSeason: string[];
  candidates: { id: string; title: string; tags: string[]; minutes: number | null }[];
}

const HEADER = [
  'Du hilfst beim Planen von Mahlzeiten. Antworte NUR mit einem JSON-Objekt in einem ```json-Block, ohne weiteren Text.',
  'Format: {"format":"smutje.plan-proposal","version":1,"comment":"…","changes":[{"op":"add","date":"JJJJ-MM-TT","mealId":"…","recipeId":"…","reason":"…"}]}',
  'Regeln: Nimm nur recipeId aus der Liste „Rezepte“. Für etwas ohne Rezept (z. B. Essen gehen) nimm "text" statt "recipeId". Nur die Plätze unter „Plätze“. Bald Ablaufendes und Reste zuerst. Kurze deutsche Begründung in "reason".',
];

/** One line of free text: no line breaks, so that a title cannot start a new section. */
const flat = (text: string): string => text.replace(/\s+/g, ' ').trim();

const quantity = (item: { amount: number | null; unit: string | null }): string =>
  item.amount === null ? '' : ` ${String(item.amount)}${item.unit === null ? '' : ` ${item.unit}`}`;

const list = (label: string, parts: readonly string[]): string[] =>
  parts.length === 0 ? [] : [`${label}: ${parts.join(', ')}`];

interface Parts {
  recipes: number;
  pantry: boolean;
  plan: boolean;
}

function dietText(diet: NonNullable<ChatTextInput['household']['diet']>): string {
  const diets = diet.diets.map(({ diet: name, count }) => `${name} (${String(count)})`);
  const avoid = diet.avoid.map(({ name, count }) => `${flat(name)} (${String(count)})`);
  return [
    ...(diets.length > 0 ? [`Ernährung: ${diets.join(', ')}.`] : []),
    ...(avoid.length > 0 ? [`Unverträglich: ${avoid.join(', ')}.`] : []),
  ].join(' ');
}

function compose(input: ChatTextInput, parts: Parts): string {
  const pantry = input.pantry ?? [];
  const household = [
    `Haushalt: ${String(input.household.persons)} Personen.`,
    ...(input.household.diet === undefined ? [] : [dietText(input.household.diet)]),
  ]
    .filter((part) => part !== '')
    .join(' ');
  const lines = [
    ...HEADER,
    '',
    `Heute: ${input.today}`,
    `Plätze: ${input.slots
      .map((s) => `${s.date} ${flat(s.mealName)} (mealId ${s.mealId})`)
      .join(' · ')}`,
    household,
    ...(input.pantry === undefined
      ? []
      : [
          ...list(
            'Läuft bald ab',
            pantry
              .filter((i) => i.expiring && i.leftoverPortions === null)
              .map((i) => `${flat(i.name)} (bis ${i.bestBefore ?? '?'})`),
          ),
          ...list(
            'Reste',
            pantry
              .filter((i) => i.leftoverPortions !== null)
              .map((i) => `${flat(i.name)} (${String(i.leftoverPortions)} Portionen)`),
          ),
          ...(parts.pantry
            ? list(
                'Vorrat',
                pantry.map((i) => `${flat(i.name)}${quantity(i)}`),
              )
            : []),
        ]),
    ...(parts.plan && input.plan !== undefined
      ? list(
          'Schon geplant',
          input.plan.map((e) => `${e.date} ${e.mealId}: ${flat(e.title)}`),
        )
      : []),
    ...list(
      'Auf der Einkaufsliste',
      (input.shopping ?? []).map((l) => `${flat(l.name)}${quantity(l)}`),
    ),
    ...list('Hat Saison', input.inSeason.map(flat)),
    'Rezepte (id · Titel · Minuten · Schlagworte):',
    ...input.candidates
      .slice(0, parts.recipes)
      .map(
        (c) =>
          `${c.id} · ${flat(c.title)} · ${c.minutes === null ? '–' : String(c.minutes)} · ${c.tags.map(flat).join(', ')}`,
      ),
  ];
  return lines.join('\n');
}

/**
 * At most 40 000 characters. Too long: recipes from the end of the list go first, then the pantry,
 * then the plan; `truncated` says that something fell away.
 */
export function buildChatText(input: ChatTextInput): { text: string; truncated: boolean } {
  const full = compose(input, { recipes: input.candidates.length, pantry: true, plan: true });
  if (full.length <= CHAT_TEXT_MAX) return { text: full, truncated: false };
  const withRecipes = (pantry: boolean, plan: boolean): string | undefined => {
    const fits = (n: number): boolean =>
      compose(input, { recipes: n, pantry, plan }).length <= CHAT_TEXT_MAX;
    if (!fits(0)) return undefined;
    let low = 0;
    let high = input.candidates.length;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (fits(mid)) low = mid;
      else high = mid - 1;
    }
    return compose(input, { recipes: low, pantry, plan });
  };
  const text =
    withRecipes(true, true) ??
    withRecipes(false, true) ??
    withRecipes(false, false) ??
    compose(input, { recipes: 0, pantry: false, plan: false }).slice(0, CHAT_TEXT_MAX);
  return { text, truncated: true };
}
