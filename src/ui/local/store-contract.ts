// Cases every device store must pass; run for the memory store in memory-store.test.ts (ADR-017).
// The IndexedDB store is checked by the browser test tests/e2e/offline.spec.ts.
import { describe, expect, it } from 'vitest';
import type { PantrySnapshot } from '../../domain/contract/pantry.ts';
import type { PlanSnapshot } from '../../domain/contract/plan.ts';
import type { ShoppingSnapshot } from '../../domain/contract/shopping.ts';
import type { RecipeSnapshot } from '../../domain/contract/sync.ts';
import { defaultSettings } from '../../domain/model/settings.ts';
import type { LocalStore, PendingChange, StoredArea } from './store.ts';

const PERSON_ID = '00000000-0000-4000-8000-000000000001';
const ACCOUNT_ID = '00000000-0000-4000-8000-000000000002';

export const snapshot = (seq: number): RecipeSnapshot => ({
  format: 1,
  seq,
  settings: defaultSettings,
  recipes: [],
  invalid: 0,
  foods: [],
});

export const recipesArea = (seq: number): StoredArea => ({
  area: 'recipes',
  seq,
  pulledAt: '2026-11-20T13:00:00.000Z',
  data: snapshot(seq),
});

/** A pantry snapshot with two items, as `GET /api/sync/pantry` sends it. */
export const pantrySnapshot = (seq: number): PantrySnapshot => ({
  format: 1,
  seq,
  settings: defaultSettings,
  invalid: 0,
  products: [],
  basketCodes: [],
  items: [
    {
      item: {
        id: '00000000-0000-4000-8000-000000000011',
        name: 'Butter',
        locationId: 'kuehlschrank',
      },
      version: 1,
    },
    {
      item: {
        id: '00000000-0000-4000-8000-000000000012',
        name: 'Salz',
        locationId: 'vorratsschrank',
      },
      version: 2,
    },
  ],
});

export const pantryArea = (seq: number): StoredArea => ({
  area: 'pantry',
  seq,
  pulledAt: '2026-11-20T13:00:00.000Z',
  data: pantrySnapshot(seq),
});

/** A plan snapshot with three entries, as `GET /api/sync/plan` sends it. */
export const planSnapshot = (seq: number): PlanSnapshot => ({
  format: 1,
  seq,
  settings: defaultSettings,
  invalid: 0,
  trips: [],
  occasions: [],
  birthdays: [],
  feedEvents: [],
  entries: [
    {
      entry: {
        id: '00000000-0000-4000-8000-000000000021',
        date: '2026-11-17',
        mealId: 'abend',
        text: 'Pfannkuchen',
        persons: 2,
        cooked: false,
      },
      version: 1,
    },
    {
      entry: {
        id: '00000000-0000-4000-8000-000000000022',
        date: '2026-11-18',
        mealId: 'mittag',
        recipeId: '00000000-0000-4000-8000-000000000031',
        persons: 3,
        cooked: false,
      },
      version: 2,
    },
    {
      entry: {
        id: '00000000-0000-4000-8000-000000000023',
        date: '2026-11-18',
        mealId: 'abend',
        text: 'Reste',
        persons: 1,
        cooked: false,
      },
      version: 1,
    },
  ],
});

export const planArea = (seq: number): StoredArea => ({
  area: 'plan',
  seq,
  pulledAt: '2026-11-20T13:00:00.000Z',
  data: planSnapshot(seq),
});

export const LIST_ID = '00000000-0000-4000-8000-000000000041';

/** A shopping snapshot with three lines and one event, as `GET /api/sync/shopping` sends it. */
export const shoppingSnapshot = (seq: number): ShoppingSnapshot => ({
  format: 1,
  seq,
  settings: defaultSettings,
  list: {
    list: {
      id: LIST_ID,
      createdAt: '2026-11-20T12:00:00.000Z',
      from: '2026-11-23',
      to: '2026-11-29',
      lines: [
        {
          key: 'zwiebel|stueck',
          name: 'Zwiebel',
          foodId: 'zwiebel',
          amount: 3,
          unit: 'stueck',
          aisle: 'gemuese',
          inPantry: false,
          manual: false,
          recipeIds: [],
        },
        {
          key: 'spaghetti|mass',
          name: 'Spaghetti',
          foodId: 'spaghetti',
          amount: 600,
          unit: 'g',
          productId: '00000000-0000-4000-8000-000000000051',
          productName: 'Spaghetti 500 g',
          pack: { amount: 500, unit: 'g' },
          packs: 2,
          unitPriceCents: 199,
          aisle: 'trockenware',
          inPantry: false,
          manual: false,
          recipeIds: [],
        },
        {
          key: 'name|kerzen|-',
          name: 'Kerzen',
          aisle: 'sonstiges',
          inPantry: false,
          manual: true,
          recipeIds: [],
        },
      ],
    },
    version: 1,
  },
  events: [
    {
      id: '00000000-0000-4000-8000-000000000061',
      listId: LIST_ID,
      key: 'spaghetti|mass',
      basedOn: null,
      status: 'bought',
      at: '2026-11-21T09:15:00.000Z',
      by: ACCOUNT_ID,
      receivedAt: '2026-11-21T09:20:00.000Z',
    },
  ],
  people: [{ accountId: ACCOUNT_ID, name: 'Crew' }],
  stores: [],
  frequent: [{ key: 'food:tomate', name: 'Tomaten', count: 3 }],
  planChanges: 0,
});

export const shoppingArea = (seq: number): StoredArea => ({
  area: 'shopping',
  seq,
  pulledAt: '2026-11-20T13:00:00.000Z',
  data: shoppingSnapshot(seq),
});

export const me = {
  account: { id: ACCOUNT_ID, login: 'crew', role: 'admin' as const },
  person: {
    id: PERSON_ID,
    name: 'Crew',
    diet: 'all' as const,
    dislikes: [],
    intolerances: [],
    favorites: [],
  },
};

const pending = (id: string, createdAt: string): PendingChange => ({
  id,
  area: 'shopping',
  createdAt,
  body: { status: 'bought' },
});

export function describeLocalStore(make: () => LocalStore): void {
  describe('meta', () => {
    it('creates a device id once and keeps it', async () => {
      const store = make();
      const first = await store.readMeta();
      expect(first.deviceId).not.toBe('');
      expect(first).toEqual({ deviceId: first.deviceId, ownTx: [], installHintDismissed: false });
      expect((await store.readMeta()).deviceId).toBe(first.deviceId);
    });

    it('merges a patch into the stored meta', async () => {
      const store = make();
      await store.writeMeta({ me, lastContact: '2026-11-20T13:00:00.000Z' });
      await store.writeMeta({ ownTx: [3, 4] });
      expect(await store.readMeta()).toMatchObject({
        me,
        lastContact: '2026-11-20T13:00:00.000Z',
        ownTx: [3, 4],
        installHintDismissed: false,
      });
    });

    it('keeps the store chosen for the shopping list (ADR-014)', async () => {
      const store = make();
      await store.writeMeta({ shoppingStoreId: '00000000-0000-4000-8000-000000000071' });
      expect((await store.readMeta()).shoppingStoreId).toBe('00000000-0000-4000-8000-000000000071');
      await store.writeMeta({ shoppingStoreId: '' });
      expect((await store.readMeta()).shoppingStoreId).toBe('');
    });

    it('keeps the sorting chosen for the shopping list, none before the first choice (P22)', async () => {
      const store = make();
      expect((await store.readMeta()).shoppingSort).toBeUndefined();
      await store.writeMeta({ shoppingSort: 'alpha' });
      expect((await store.readMeta()).shoppingSort).toBe('alpha');
      await store.writeMeta({ shoppingSort: 'recipe' });
      expect((await store.readMeta()).shoppingSort).toBe('recipe');
      await store.writeMeta({ shoppingSort: 'store' });
      expect((await store.readMeta()).shoppingSort).toBe('store');
    });

    it('keeps the sorting chosen for the recipe list, none before the first choice (U5)', async () => {
      const store = make();
      expect((await store.readMeta()).recipeSort).toBeUndefined();
      await store.writeMeta({ recipeSort: 'longAgo' });
      expect((await store.readMeta()).recipeSort).toBe('longAgo');
      await store.writeMeta({ recipeSort: 'season' });
      expect((await store.readMeta()).recipeSort).toBe('season');
    });

    it('keeps the choice „Ungefähr“ for the recipe search, none before the first choice (U7)', async () => {
      const store = make();
      expect((await store.readMeta()).recipeFuzzy).toBeUndefined();
      await store.writeMeta({ recipeFuzzy: true });
      expect((await store.readMeta()).recipeFuzzy).toBe(true);
      await store.writeMeta({ recipeFuzzy: false });
      expect((await store.readMeta()).recipeFuzzy).toBe(false);
    });

    it('keeps the pantry view, none before the first choice (D2)', async () => {
      const store = make();
      expect((await store.readMeta()).pantryView).toBeUndefined();
      await store.writeMeta({ pantryView: 'household' });
      expect((await store.readMeta()).pantryView).toBe('household');
    });

    it('keeps the tips switch, none before the first choice (U8)', async () => {
      const store = make();
      expect((await store.readMeta()).tips).toBeUndefined();
      await store.writeMeta({ tips: false });
      expect((await store.readMeta()).tips).toBe(false);
      await store.writeMeta({ tips: true });
      expect((await store.readMeta()).tips).toBe(true);
    });

    it('keeps the favorites of the last pull, none before the first one (U6)', async () => {
      const store = make();
      expect((await store.readMeta()).favorites).toBeUndefined();
      const favorites = [
        {
          recipeId: '00000000-0000-4000-8000-000000000061',
          people: [
            {
              id: '00000000-0000-4000-8000-000000000062',
              name: 'Anna',
              heart: true,
              threeStars: false,
            },
          ],
        },
      ];
      await store.writeMeta({ favorites });
      expect((await store.readMeta()).favorites).toEqual(favorites);
    });

    it('keeps the view and the person chosen on this device, none before the first choice (ADR-044)', async () => {
      const store = make();
      const before = await store.readMeta();
      expect(before.viewMode).toBeUndefined();
      expect(before.personId).toBeUndefined();
      await store.writeMeta({
        viewMode: 'zentrale',
        personId: '00000000-0000-4000-8000-000000000081',
      });
      expect(await store.readMeta()).toMatchObject({
        viewMode: 'zentrale',
        personId: '00000000-0000-4000-8000-000000000081',
      });
      await store.writeMeta({ viewMode: 'auto', personId: '' });
      expect(await store.readMeta()).toMatchObject({ viewMode: 'auto', personId: '' });
    });

    it('keeps the ticks of the cook mode; a broken session falls away, the others stay (J2)', async () => {
      const store = make();
      expect((await store.readMeta()).cooking).toBeUndefined();
      const good = {
        key: 'rezept:00000000-0000-4000-8000-000000000091',
        checked: [0, 2],
        persons: 3,
        startedAt: '2026-11-24T18:00:00.000Z',
      };
      const broken = { key: 'anders:1', checked: [-1], startedAt: 'gestern' };
      // A session from an older or damaged copy: the right form, values the schema refuses.
      await store.writeMeta({ cooking: [broken, good] });
      expect((await store.readMeta()).cooking).toEqual([good]);
    });
  });

  describe('areas', () => {
    it('has no area before the first sync', async () => {
      expect(await make().readArea('recipes')).toBeUndefined();
    });

    it('replaces an area as a whole', async () => {
      const store = make();
      await store.writeArea(recipesArea(5));
      await store.writeArea({ ...recipesArea(9), pulledAt: '2026-11-21T08:00:00.000Z' });
      expect(await store.readArea('recipes')).toEqual({
        ...recipesArea(9),
        pulledAt: '2026-11-21T08:00:00.000Z',
      });
    });

    it('treats an area that does not fit its schema as not synced', async () => {
      const store = make();
      await store.writeArea({ ...recipesArea(5), data: { format: 99 } });
      expect(await store.readArea('recipes')).toBeUndefined();
    });

    it('reads a shopping copy from before stores (ADR-014) and frequent items (E6) existed', async () => {
      const store = make();
      const old: Record<string, unknown> = { ...shoppingSnapshot(5) };
      delete old['stores'];
      delete old['frequent'];
      delete old['planChanges'];
      await store.writeArea({
        area: 'shopping',
        seq: 5,
        pulledAt: '2026-11-21T08:00:00.000Z',
        data: old,
      });
      expect((await store.readArea('shopping'))?.data).toMatchObject({
        stores: [],
        frequent: [],
        planChanges: 0,
      });
    });

    it('treats an area that is not built yet as not synced', async () => {
      const store = make();
      await store.writeArea({ ...recipesArea(5), area: 'plan' });
      expect(await store.readArea('plan')).toBeUndefined();
    });
  });

  describe('clearAccount', () => {
    it('removes the account and all areas; pending changes and the device id stay', async () => {
      const store = make();
      const { deviceId } = await store.readMeta();
      await store.writeMeta({ me, lastContact: '2026-11-20T13:00:00.000Z', ownTx: [1] });
      await store.writeArea(recipesArea(5));
      await store.addPending(pending('p1', '2026-11-20T13:00:00.000Z'));

      await store.clearAccount();

      expect(await store.readMeta()).toEqual({ deviceId, ownTx: [], installHintDismissed: false });
      expect(await store.readArea('recipes')).toBeUndefined();
      expect((await store.listPending()).map((change) => change.id)).toEqual(['p1']);
    });

    it('keeps the view of the device but forgets the person (ADR-044)', async () => {
      const store = make();
      await store.writeMeta({
        viewMode: 'backschaft',
        personId: '00000000-0000-4000-8000-000000000081',
      });

      await store.clearAccount();

      const meta = await store.readMeta();
      expect(meta.viewMode).toBe('backschaft');
      expect(meta.personId).toBeUndefined();
    });
  });

  describe('pending', () => {
    it('lists by creation time and removes only the named ones', async () => {
      const store = make();
      await store.addPending(pending('late', '2026-11-20T14:00:00.000Z'));
      await store.addPending(pending('early', '2026-11-20T12:00:00.000Z'));
      await store.addPending(pending('middle', '2026-11-20T13:00:00.000Z'));
      expect((await store.listPending()).map((change) => change.id)).toEqual([
        'early',
        'middle',
        'late',
      ]);

      await store.removePending(['early', 'late', 'unknown']);

      expect(await store.listPending()).toEqual([pending('middle', '2026-11-20T13:00:00.000Z')]);
    });

    it('replaces a change by id and keeps the order; an unknown id changes nothing', async () => {
      const store = make();
      await store.addPending(pending('early', '2026-11-20T12:00:00.000Z'));
      await store.addPending(pending('late', '2026-11-20T14:00:00.000Z'));
      const changed = { ...pending('early', '2026-11-20T12:00:00.000Z'), body: { status: 'x' } };

      await store.replacePending(changed);
      expect(await store.listPending()).toEqual([
        changed,
        pending('late', '2026-11-20T14:00:00.000Z'),
      ]);

      await store.replacePending(pending('unknown', '2026-11-20T10:00:00.000Z'));
      expect((await store.listPending()).map((change) => change.id)).toEqual(['early', 'late']);
    });
  });
}
