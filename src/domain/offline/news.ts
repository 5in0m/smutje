// What is new on the server since the device's copy, per area, without the device's own commands (ADR-012, ADR-013, ADR-017, ADR-022).
export const SYNC_AREAS = ['recipes', 'plan', 'shopping', 'pantry'] as const;
export type SyncArea = (typeof SYNC_AREAS)[number];

/** Which area a document kind belongs to; kinds without an area are not shown as news (person comes later). Foods travel with the recipes (ADR-022), products with the pantry (ADR-012). */
export const AREA_OF_KIND: Readonly<Partial<Record<string, SyncArea>>> = {
  recipe: 'recipes',
  settings: 'recipes',
  food: 'recipes',
  'plan-entry': 'plan',
  'shopping-trip': 'plan',
  occasion: 'plan',
  'occasion-feed': 'plan', // only its events go to the device (T5)
  'pantry-item': 'pantry',
  product: 'pantry',
  'shopping-list': 'shopping',
  'shopping-event': 'shopping',
};

export interface ChangeRef {
  seq: number;
  tx: number;
  kind: string;
  id: string;
}

export interface AreaNews {
  count: number;
  ids: string[];
}

/** Documents changed on the server after the device's copy, without the device's own commands. */
export function summarizeChanges(
  changes: readonly ChangeRef[],
  ownTx: ReadonlySet<number>,
  since: Readonly<Partial<Record<SyncArea, number>>>,
): Record<SyncArea, AreaNews> {
  const news: Record<SyncArea, AreaNews> = {
    recipes: { count: 0, ids: [] },
    plan: { count: 0, ids: [] },
    shopping: { count: 0, ids: [] },
    pantry: { count: 0, ids: [] },
  };
  for (const change of changes) {
    const area = AREA_OF_KIND[change.kind];
    if (area === undefined) continue;
    const from = since[area];
    if (from === undefined || change.seq <= from || ownTx.has(change.tx)) continue;
    const entry = news[area];
    if (!entry.ids.includes(change.id)) {
      entry.ids.push(change.id);
      entry.count += 1;
    }
  }
  return news;
}
