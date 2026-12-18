// Request and answer formats of the shopping list, shared by server and interface (ARCHITECTURE.md §5, ADR-013, ADR-017, ADR-043).
import { z } from 'zod';
import {
  MAX_STORES,
  idSchema,
  localDateSchema,
  settingsSchema,
  shoppingEventBase,
  shoppingEventSchema,
  shoppingLineSchema,
  shoppingListSchema,
  slugSchema,
  storeSchema,
  timestampSchema,
  toPantryRule,
  unitSchema,
} from '../model/schema.ts';
import { SNAPSHOT_FORMAT } from './sync.ts';

export const MAX_EVENTS = 20000;
const version = z.int().min(1);
const range = { from: localDateSchema, to: localDateSchema };

export const shoppingListEntrySchema = z.strictObject({ list: shoppingListSchema, version });
export const shoppingPersonSchema = z.strictObject({
  accountId: idSchema,
  name: z.string().trim().min(1).max(60),
});
/** The current list with all its events, the names of the accounts, so that a conflict can say who, and the stores (ADR-014). */
export const shoppingSnapshotResponse = z.strictObject({
  format: z.literal(SNAPSHOT_FORMAT),
  seq: z.int().min(0),
  settings: settingsSchema,
  list: shoppingListEntrySchema.nullable(),
  events: z.array(shoppingEventSchema).max(MAX_EVENTS),
  people: z.array(shoppingPersonSchema).max(50),
  // `.default` keeps copies on the device from before L1 valid (ADR-014).
  stores: z.array(storeSchema).max(MAX_STORES).default([]),
  /** Bought most often in the last 365 days, for the suggestions while typing (E6). */
  frequent: z
    .array(
      z.strictObject({
        key: z.string().min(1).max(220),
        name: z.string().min(1).max(200),
        count: z.int().min(1),
      }),
    )
    .max(50)
    .default([]),
  /** What „Mit Plan abgleichen“ would change, counted when the snapshot was made (E10). */
  planChanges: z.int().min(0).default(0),
});

export const previewRequest = z.strictObject(range);
export const previewResponse = z.strictObject({
  lines: z.array(shoppingLineSchema),
  diff: z
    .strictObject({
      added: z.array(shoppingLineSchema),
      reopened: z.array(shoppingLineSchema),
      changed: z.array(z.strictObject({ before: shoppingLineSchema, after: shoppingLineSchema })),
      removed: z.array(shoppingLineSchema),
    })
    .optional(),
});
export const createListRequest = z.strictObject({ ...range, replace: z.boolean().optional() });
/** `from` and `to` come together or not at all; with them the range of the list changes (E18). */
export const refreshListRequest = z
  .strictObject({ version, from: range.from.optional(), to: range.to.optional() })
  .refine((body) => (body.from === undefined) === (body.to === undefined), {
    error: 'range',
    path: ['to'],
  });
/** Without `version` (a line written down without network, ADR-043) the server adds it to the current list; `key` is the device's, the server's own one counts. */
export const addLineRequest = z.strictObject({
  version: version.optional(),
  key: z.string().trim().min(1).max(120).optional(),
  name: z.string().trim().min(1).max(200),
  amount: z.number().positive().max(100_000).optional(),
  unit: unitSchema.optional(),
  /** The chosen suggestion (E6); a product wins over a food, without both the server matches the name. */
  foodId: slugSchema.optional(),
  productId: idSchema.optional(),
});
/** A line written down without network; waits on the device and goes out before the events (ADR-043). */
export const pendingAddSchema = z.strictObject({
  format: z.literal('smutje.shopping-add'),
  id: z.uuid(),
  listId: idSchema,
  key: z.string().trim().min(1).max(120), // lineKey on the device, the server checks it
  name: z.string().trim().min(1).max(200),
  amount: z.number().positive().max(100_000).optional(), // V11: „Wird knapp“ brings the missing amount
  unit: unitSchema.optional(),
  foodId: slugSchema.optional(),
  productId: idSchema.optional(),
  at: timestampSchema,
});
export type PendingAdd = z.infer<typeof pendingAddSchema>;
/** The line is named by its key in the body; `null` takes the product off the line. */
export const setLineProductRequest = z.strictObject({
  version,
  key: z.string().trim().min(1).max(120),
  productId: idSchema.nullable(),
});
/** Removes an own line, named by its key (E15). */
export const removeLineRequest = z.strictObject({
  version,
  key: z.string().trim().min(1).max(120),
});
/** Sets the amount of an own open line, `null` removes it (E17). */
export const setLineAmountRequest = z.strictObject({
  version,
  key: z.string().trim().min(1).max(120),
  amount: z.number().positive().max(100_000).nullable(),
  unit: unitSchema.nullable(),
});

/** What a device sends: `by` and `receivedAt` are set by the server. */
/** `via` is set only by the server when a basket books a line (ADR-028); a device cannot send it. */
export const deviceEventSchema = shoppingEventBase
  .omit({
    by: true,
    receivedAt: true,
    via: true,
  })
  .refine(toPantryRule, { error: 'to-pantry-status', path: ['toPantry'] });
export const sendEventsRequest = z.strictObject({
  events: z.array(deviceEventSchema).min(1).max(200),
});
export const EVENT_REJECTIONS = [
  'unknown-list',
  'unknown-line',
  'unknown-basedOn',
  'bad-transition',
  'stale-resolve',
] as const;
export const eventResultSchema = z.strictObject({
  eventId: z.uuid(),
  result: z.enum(['accepted', 'duplicate', 'rejected']),
  reason: z.enum(EVENT_REJECTIONS).optional(),
});
/** `tx` is `null` when no event was accepted, so nothing was written; `booked` counts what went into purchases and the pantry (E3). */
export const sendEventsResponse = z.strictObject({
  results: z.array(eventResultSchema),
  tx: z.int().min(1).nullable(),
  booked: z.strictObject({ purchases: z.int().min(0), pantryItems: z.int().min(0) }).optional(),
});

export type ShoppingListEntry = z.infer<typeof shoppingListEntrySchema>;
export type ShoppingPerson = z.infer<typeof shoppingPersonSchema>;
export type ShoppingSnapshot = z.infer<typeof shoppingSnapshotResponse>;
export type DeviceEvent = z.infer<typeof deviceEventSchema>;
export type EventRejection = (typeof EVENT_REJECTIONS)[number];
export type EventResult = z.infer<typeof eventResultSchema>;
