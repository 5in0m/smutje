// Invented demo recipes and a generator for load tests; no real data (ARCHITECTURE.md §12, ADR-008).
import { createRandom, pick, randomInt } from '../random.ts';
import type { Ingredient, RecipeDraft } from './schema.ts';

const editor = { kind: 'editor' } as const;
const perPerson = { kind: 'person' } as const;

/** Amounts are for one person (ADR-010); the originals were written for four. */
export const demoRecipes: readonly RecipeDraft[] = [
  {
    title: 'Linsensuppe mit Möhren',
    basis: perPerson,
    sourceServings: 4,
    ingredients: [
      { amount: 62.5, unit: 'g', name: 'Tellerlinsen', foodId: 'linsen' },
      { amount: 75, unit: 'g', name: 'Möhren', foodId: 'moehre' },
      { amount: 0.25, unit: 'stueck', name: 'Zwiebel', foodId: 'zwiebel' },
      { amount: 0.25, unit: 'zehe', name: 'Knoblauch', foodId: 'knoblauch' },
      { amount: 250, unit: 'ml', name: 'Gemüsebrühe', foodId: 'gemuesebruehe' },
      { amount: 0.5, unit: 'el', name: 'Olivenöl', foodId: 'olivenoel' },
      { name: 'Salz', foodId: 'salz' },
    ],
    steps: [
      'Zwiebel, Knoblauch und Möhren klein schneiden.',
      'Im Olivenöl andünsten, die Linsen dazugeben.',
      'Mit der Brühe aufgießen und etwa 25 Minuten köcheln lassen.',
      'Mit Salz abschmecken.',
    ],
    prepMinutes: 15,
    cookMinutes: 25,
    tags: ['Suppe', 'Vorrat'],
    source: editor,
    reviewNotes: [],
  },
  {
    title: 'Kürbisrisotto',
    basis: perPerson,
    sourceServings: 4,
    ingredients: [
      { amount: 75, unit: 'g', name: 'Risottoreis', foodId: 'reis' },
      { amount: 150, unit: 'g', name: 'Kürbis', foodId: 'kuerbis' },
      { amount: 0.25, unit: 'stueck', name: 'Zwiebel', foodId: 'zwiebel' },
      { amount: 1, unit: 'tl', name: 'Butter', foodId: 'butter' },
      { amount: 200, unit: 'ml', name: 'Gemüsebrühe', foodId: 'gemuesebruehe' },
      { amount: 20, unit: 'g', name: 'Käse, gerieben', foodId: 'kaese' },
      { name: 'Pfeffer', foodId: 'pfeffer' },
    ],
    steps: [
      'Kürbis würfeln, Zwiebel fein hacken.',
      'Zwiebel in der Butter glasig dünsten, den Reis kurz mitrösten.',
      'Die Brühe nach und nach zugeben und unter Rühren einkochen.',
      'Den Kürbis nach 10 Minuten untermischen und weich garen.',
      'Käse unterrühren und mit Pfeffer abschmecken.',
    ],
    totalMinutes: 40,
    tags: ['Herbst'],
    source: editor,
    reviewNotes: [],
  },
  {
    title: 'Ofengemüse mit Feta',
    basis: perPerson,
    sourceServings: 4,
    ingredients: [
      { amount: 0.5, unit: 'stueck', name: 'Paprika', foodId: 'paprika', group: 'Gemüse' },
      { amount: 0.5, unit: 'stueck', name: 'Zucchini', foodId: 'zucchini', group: 'Gemüse' },
      { amount: 100, unit: 'g', name: 'Kartoffeln', foodId: 'kartoffel', group: 'Gemüse' },
      { amount: 1, unit: 'el', name: 'Olivenöl', foodId: 'olivenoel', group: 'Gemüse' },
      { amount: 50, unit: 'g', name: 'Feta', foodId: 'feta', group: 'Zum Überbacken' },
      {
        amount: 0.25,
        unit: 'zehe',
        name: 'Knoblauch',
        foodId: 'knoblauch',
        group: 'Zum Überbacken',
      },
    ],
    steps: [
      'Den Ofen auf 200 °C vorheizen.',
      'Gemüse in mundgerechte Stücke schneiden und mit dem Öl mischen.',
      '25 Minuten backen, dann den zerbröselten Feta darübergeben.',
      'Weitere 10 Minuten backen.',
    ],
    cookMinutes: 35,
    tags: ['vegetarisch', 'Ofen'],
    source: editor,
    reviewNotes: [],
  },
  {
    title: 'Spaghetti mit Tomatensoße',
    basis: perPerson,
    sourceServings: 4,
    ingredients: [
      { amount: 100, unit: 'g', name: 'Spaghetti', foodId: 'nudeln' },
      { amount: 100, unit: 'g', name: 'Tomaten, gehackt', foodId: 'tomaten-gehackt' },
      { amount: 0.25, unit: 'stueck', name: 'Zwiebel', foodId: 'zwiebel' },
      { amount: 0.5, unit: 'zehe', name: 'Knoblauch', foodId: 'knoblauch' },
      { amount: 1, unit: 'el', name: 'Olivenöl', foodId: 'olivenoel' },
      { name: 'Salz', foodId: 'salz' },
      { name: 'Pfeffer', foodId: 'pfeffer' },
    ],
    steps: [
      'Zwiebel und Knoblauch fein hacken und im Öl andünsten.',
      'Die Tomaten zugeben und 15 Minuten einkochen lassen.',
      'Die Nudeln in Salzwasser bissfest kochen.',
      'Soße mit Salz und Pfeffer abschmecken und die Nudeln untermischen.',
    ],
    totalMinutes: 25,
    tags: ['schnell', 'vegetarisch'],
    source: editor,
    reviewNotes: [],
  },
  {
    title: 'Grünkohl mit Kartoffeln',
    basis: perPerson,
    sourceServings: 4,
    ingredients: [
      { amount: 200, unit: 'g', name: 'Grünkohl', foodId: 'gruenkohl' },
      { amount: 200, unit: 'g', name: 'Kartoffeln', foodId: 'kartoffel' },
      { amount: 0.25, unit: 'stueck', name: 'Zwiebel', foodId: 'zwiebel' },
      { amount: 1, unit: 'tl', name: 'Butter', foodId: 'butter' },
      { amount: 150, unit: 'ml', name: 'Gemüsebrühe', foodId: 'gemuesebruehe' },
      { name: 'Salz', foodId: 'salz' },
      { name: 'Pfeffer', foodId: 'pfeffer' },
    ],
    steps: [
      'Den Grünkohl waschen, von den Stielen zupfen und grob schneiden.',
      'Zwiebel in der Butter andünsten, den Grünkohl zugeben und zusammenfallen lassen.',
      'Mit der Brühe aufgießen und 30 Minuten schmoren.',
      'Die Kartoffeln schälen, kochen und dazu servieren.',
    ],
    totalMinutes: 50,
    tags: ['Winter', 'Herbst'],
    source: editor,
    reviewNotes: [],
  },
  {
    title: 'Apfelpfannkuchen',
    basis: perPerson,
    sourceServings: 4,
    ingredients: [
      { amount: 50, unit: 'g', name: 'Mehl', foodId: 'mehl' },
      { amount: 0.5, unit: 'stueck', name: 'Ei', foodId: 'ei' },
      { amount: 75, unit: 'ml', name: 'Milch', foodId: 'milch' },
      { amount: 1, unit: 'stueck', name: 'Apfel', foodId: 'apfel' },
      { amount: 1, unit: 'tl', name: 'Zucker', foodId: 'zucker' },
      { amount: 1, unit: 'tl', name: 'Butter', foodId: 'butter' },
    ],
    steps: [
      'Mehl, Ei und Milch zu einem glatten Teig verrühren.',
      'Den Apfel in dünne Scheiben schneiden.',
      'Butter in der Pfanne erhitzen, Apfelscheiben darin anbraten.',
      'Den Teig darübergießen und beidseitig goldbraun backen.',
      'Mit Zucker bestreuen.',
    ],
    totalMinutes: 25,
    tags: ['süß'],
    source: editor,
    reviewNotes: [],
  },
  {
    title: 'Haferkekse',
    basis: { kind: 'fixed', amount: 24, unit: 'Stück' },
    ingredients: [
      { amount: 150, unit: 'g', name: 'Haferflocken' },
      { amount: 150, unit: 'g', name: 'Mehl', foodId: 'mehl' },
      { amount: 125, unit: 'g', name: 'Butter', foodId: 'butter' },
      { amount: 100, unit: 'g', name: 'Zucker', foodId: 'zucker' },
      { amount: 2, amountMax: 3, unit: 'stueck', name: 'Eier', foodId: 'ei' },
    ],
    steps: [
      'Butter schmelzen und mit dem Zucker verrühren.',
      'Eier, Mehl und Haferflocken unterkneten.',
      'Kleine Häufchen auf ein Blech setzen und 12 Minuten bei 180 °C backen.',
    ],
    prepMinutes: 15,
    cookMinutes: 12,
    tags: ['Backen', 'süß'],
    source: editor,
    reviewNotes: [],
  },
];

const wordsA = [
  'Würziger',
  'Schneller',
  'Bunter',
  'Herbstlicher',
  'Cremiger',
  'Feiner',
  'Rustikaler',
  'Leichter',
  'Scharfer',
  'Milder',
] as const;
const wordsB = [
  'Eintopf',
  'Auflauf',
  'Salat',
  'Curry',
  'Risotto',
  'Gratin',
  'Pfannengericht',
  'Suppe',
  'Kuchen',
  'Bowl',
] as const;
const generatedTags = ['schnell', 'vegetarisch', 'Vorrat', 'Familie', 'Gäste'] as const;
const ingredientPool: readonly Ingredient[] = demoRecipes.flatMap((recipe) => recipe.ingredients);

/** The same `seed` gives the same recipes; valid by the schema, for load tests. */
export function generateRecipes(count: number, seed: number): RecipeDraft[] {
  const random = createRandom(seed);
  return Array.from({ length: count }, (_, index) => {
    const ingredients = Array.from({ length: randomInt(random, 3, 12) }, () => ({
      ...pick(random, ingredientPool),
    }));
    const steps = Array.from(
      { length: randomInt(random, 2, 8) },
      (_, n) => `Schritt ${String(n + 1)}.`,
    );
    const free: string[] = [...generatedTags];
    const tags = Array.from(
      { length: randomInt(random, 0, 3) },
      () => free.splice(Math.floor(random() * free.length), 1)[0] as string,
    );
    return {
      title: `${pick(random, wordsA)} ${pick(random, wordsB)} ${String(index + 1)}`,
      basis: { kind: 'person' },
      sourceServings: randomInt(random, 1, 8),
      ingredients,
      steps,
      tags,
      source: { kind: 'editor' },
      reviewNotes: [],
    };
  });
}
