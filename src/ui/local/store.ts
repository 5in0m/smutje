// What the device keeps for use without network: meta, one snapshot per area, changes not yet sent (ADR-017).
// Everything read back is checked; an area that does not fit counts as not synced, pending changes stay.
import { z } from 'zod';
import { meResponseSchema, type MeResponse } from '../../domain/contract/auth.ts';
import { pantrySnapshotResponse } from '../../domain/contract/pantry.ts';
import { favoritesResponse, type FavoritesResponse } from '../../domain/contract/ratings.ts';
import { planSnapshotResponse } from '../../domain/contract/plan.ts';
import { shoppingSnapshotResponse } from '../../domain/contract/shopping.ts';
import { recipeSnapshotResponse } from '../../domain/contract/sync.ts';
import { SYNC_AREAS, type SyncArea } from '../../domain/offline/news.ts';

export interface StoredArea {
  area: SyncArea;
  seq: number;
  pulledAt: string;
  data: unknown;
}

export interface DeviceMeta {
  deviceId: string;
  me?: MeResponse;
  lastContact?: string;
  ownTx: number[];
  installHintDismissed: boolean;
  /** The store the shopping list is sorted for on this device; empty = none (ADR-014). */
  shoppingStoreId?: string;
  /** How the shopping list is sorted on this device; missing = `aisle` (P22). */
  shoppingSort?: ShoppingSort;
  /** How the recipe list is sorted on this device; missing = `alpha` (U5). */
  recipeSort?: RecipeSort;
  /** Whether the recipe search also finds near spellings on this device; missing = off (U7). */
  recipeFuzzy?: boolean;
  /** Which list the pantry shows on this device; missing = `food` (D2). */
  pantryView?: 'food' | 'household';
  /** Locations the pantry list shows closed on this device; '' = without location (U12). */
  pantryClosed?: string[];
  /** Which face this device shows; missing = `auto` (ADR-044). */
  viewMode?: ViewChoice;
  /** Whether tips on buttons show on this device; missing = on (P29). */
  tips?: boolean;
  /** Who uses this device („Ich bin …“), a person of the household; empty = chosen nobody (ADR-044). */
  personId?: string;
  /** Ticks of the cook mode, newest first, at most 5; only on this device (ADR-045). */
  cooking?: CookSession[];
  /** Who loves which recipe, from the last pull of the recipes (U6). */
  favorites?: FavoritesResponse['recipes'];
}

export interface CookSession {
  /** `eintrag:<id>` or `rezept:<id>` */
  key: string;
  /** Indexes into recipe.ingredients that are ticked. */
  checked: number[];
  persons?: number;
  multiple?: number;
  startedAt: string;
  /** Running cook timers, at most 5, newest last (J3). */
  timers?: { label: string; endsAt: string }[];
}

export type ViewChoice = 'auto' | 'zentrale' | 'backschaft';

/** Every sorting a device may have stored; `added` comes with E6. */
export type ShoppingSort = 'aisle' | 'store' | 'alpha' | 'recipe' | 'added';

/** Every sorting the recipe list may have stored (U5). */
export type RecipeSort = 'alpha' | 'longAgo' | 'season';

export interface PendingChange {
  id: string;
  area: SyncArea;
  createdAt: string;
  body: unknown;
}

export interface LocalStore {
  /** Creates the device id on first use. */
  readMeta(): Promise<DeviceMeta>;
  writeMeta(patch: Partial<DeviceMeta>): Promise<void>;
  readArea(area: SyncArea): Promise<StoredArea | undefined>;
  /** One transaction; replaces the area as a whole. */
  writeArea(stored: StoredArea): Promise<void>;
  /** Removes the account (me, last contact, own commands) and all areas; never the pending changes or the device id. */
  clearAccount(): Promise<void>;
  listPending(): Promise<PendingChange[]>;
  addPending(change: PendingChange): Promise<void>;
  removePending(ids: readonly string[]): Promise<void>;
  /** Replaces the change with the same `id` in one transaction; a missing one stays missing (E8). */
  replacePending(change: PendingChange): Promise<void>;
}

/** The schema of each area's data; areas without one are not built yet and never count as synced. */
const AREA_DATA: Readonly<Partial<Record<SyncArea, z.ZodType>>> = {
  recipes: recipeSnapshotResponse,
  pantry: pantrySnapshotResponse,
  plan: planSnapshotResponse,
  shopping: shoppingSnapshotResponse,
};

const storedAreaSchema = z.strictObject({
  area: z.enum(SYNC_AREAS),
  seq: z.int().min(0),
  pulledAt: z.iso.datetime(),
  data: z.unknown(),
});

const cookSessionSchema = z.strictObject({
  key: z.string().regex(/^(eintrag|rezept):.+$/),
  checked: z.array(z.int().min(0).max(199)).max(200),
  persons: z.int().min(1).max(100).optional(),
  multiple: z.number().min(0.25).max(20).optional(),
  startedAt: z.iso.datetime(),
  timers: z
    .array(z.strictObject({ label: z.string().max(60), endsAt: z.iso.datetime() }))
    .max(5)
    .optional(),
});

/** The cook sessions that fit; a broken one falls away, the others stay. */
function parseSessions(raw: readonly unknown[]): CookSession[] {
  return raw.flatMap((entry) => {
    const session = cookSessionSchema.safeParse(entry);
    if (!session.success) return [];
    const { persons, multiple, timers, ...rest } = session.data;
    return [
      {
        ...rest,
        ...(persons === undefined ? {} : { persons }),
        ...(multiple === undefined ? {} : { multiple }),
        ...(timers === undefined ? {} : { timers }),
      },
    ];
  });
}

const metaSchema = z.strictObject({
  deviceId: z.string().min(1),
  me: meResponseSchema.optional(),
  lastContact: z.iso.datetime().optional(),
  ownTx: z.array(z.int()),
  installHintDismissed: z.boolean(),
  shoppingStoreId: z.union([z.uuid(), z.literal('')]).optional(),
  shoppingSort: z.enum(['aisle', 'store', 'alpha', 'recipe', 'added']).optional(),
  recipeSort: z.enum(['alpha', 'longAgo', 'season']).optional(),
  recipeFuzzy: z.boolean().optional(),
  pantryView: z.enum(['food', 'household']).optional(),
  pantryClosed: z.array(z.string().max(100)).max(100).optional(),
  viewMode: z.enum(['auto', 'zentrale', 'backschaft']).optional(),
  tips: z.boolean().optional(),
  personId: z.union([z.uuid(), z.literal('')]).optional(),
  cooking: z.array(z.unknown()).max(50).optional(),
  favorites: favoritesResponse.shape.recipes.optional(),
});

const pendingSchema = z.strictObject({
  id: z.string().min(1),
  area: z.enum(SYNC_AREAS),
  createdAt: z.string(),
  body: z.unknown(),
});

/** A stored area, if it fits its schema and the wanted area. */
export function parseArea(raw: unknown, area: SyncArea): StoredArea | undefined {
  const stored = storedAreaSchema.safeParse(raw);
  if (!stored.success || stored.data.area !== area) return undefined;
  const data = AREA_DATA[area]?.safeParse(stored.data.data);
  return data?.success === true ? { ...stored.data, data: data.data } : undefined;
}

/** The stored meta; a broken one starts over, keeping the device id where it can. */
export function parseMeta(raw: unknown, newId: () => string): DeviceMeta {
  const meta = metaSchema.safeParse(raw);
  if (meta.success) {
    const {
      me,
      lastContact,
      shoppingStoreId,
      shoppingSort,
      recipeSort,
      recipeFuzzy,
      pantryView,
      pantryClosed,
      viewMode,
      tips,
      personId,
      cooking,
      favorites,
      ...rest
    } = meta.data;
    return {
      ...rest,
      ...(me === undefined ? {} : { me }),
      ...(lastContact === undefined ? {} : { lastContact }),
      ...(shoppingStoreId === undefined ? {} : { shoppingStoreId }),
      ...(shoppingSort === undefined ? {} : { shoppingSort }),
      ...(recipeSort === undefined ? {} : { recipeSort }),
      ...(recipeFuzzy === undefined ? {} : { recipeFuzzy }),
      ...(pantryView === undefined ? {} : { pantryView }),
      ...(pantryClosed === undefined ? {} : { pantryClosed }),
      ...(viewMode === undefined ? {} : { viewMode }),
      ...(tips === undefined ? {} : { tips }),
      ...(personId === undefined ? {} : { personId }),
      ...(cooking === undefined ? {} : { cooking: parseSessions(cooking) }),
      ...(favorites === undefined ? {} : { favorites }),
    };
  }
  const deviceId =
    typeof raw === 'object' && raw !== null && 'deviceId' in raw && typeof raw.deviceId === 'string'
      ? raw.deviceId
      : newId();
  return { deviceId, ownTx: [], installHintDismissed: false };
}

/** A pending change, if it has the right form; one that does not stays stored but is not offered. */
export function parsePending(raw: unknown): PendingChange | undefined {
  const pending = pendingSchema.safeParse(raw);
  return pending.success ? pending.data : undefined;
}

/** The meta after logout: the account and its person are gone, the device, its view and its tips stay. */
export function withoutAccount(meta: DeviceMeta): DeviceMeta {
  return {
    deviceId: meta.deviceId,
    ownTx: [],
    installHintDismissed: meta.installHintDismissed,
    ...(meta.viewMode === undefined ? {} : { viewMode: meta.viewMode }),
    ...(meta.tips === undefined ? {} : { tips: meta.tips }),
  };
}

export const byCreatedAt = (a: PendingChange, b: PendingChange): number =>
  a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0;
