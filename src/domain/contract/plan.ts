// Request and answer formats of the week plan, shared by server and interface (ARCHITECTURE.md §5, ADR-017).
import { z } from 'zod';
import { MAX_TRIPS, planEntrySchema, settingsSchema } from '../model/schema.ts';
import { SNAPSHOT_FORMAT } from './sync.ts';
import {
  birthdayEntrySchema,
  MAX_BIRTHDAYS,
  MAX_OCCASIONS,
  occasionEntrySchema,
} from './occasions.ts';
import { tripEntrySchema } from './trips.ts';
import { parsedEventSchema } from '../calendar/feed.ts';
import { ICS_LIMITS } from '../calendar/ical-read.ts';

export const MAX_PLAN = 3000;
const version = z.number().int().min(1);

export const planEntryEntrySchema = z.strictObject({ entry: planEntrySchema, version });
export const planListResponse = z.strictObject({
  entries: z.array(planEntryEntrySchema).max(MAX_PLAN),
  invalid: z.number().int().min(0),
});
/** `entry` is checked by the command, so that its findings name paths inside the entry; no `id` when creating. */
export const createPlanRequest = z.strictObject({ entry: z.unknown() });
export const updatePlanRequest = z.strictObject({ entry: z.unknown(), version });
/** Deleting takes the version from the query (`?version=`), like the pantry; a DELETE has no body. */
export const planSnapshotResponse = z.strictObject({
  format: z.literal(SNAPSHOT_FORMAT),
  seq: z.int().min(0),
  settings: settingsSchema,
  entries: z.array(planEntryEntrySchema).max(MAX_PLAN),
  invalid: z.number().int().min(0),
  // Shopping trips (T1); a copy stored on the device before T1 reads as none.
  trips: z.array(tripEntrySchema).max(MAX_TRIPS).default([]),
  // Own special days and birthdays of the people (T3); a copy stored before T3 reads as none.
  occasions: z.array(occasionEntrySchema).max(MAX_OCCASIONS).default([]),
  birthdays: z.array(birthdayEntrySchema).max(MAX_BIRTHDAYS).default([]),
  // Events of the subscribed calendar, without its address (T5); a copy stored before T5 reads as none.
  feedEvents: z.array(parsedEventSchema).max(ICS_LIMITS.maxEvents).default([]),
});

export type PlanEntryEntry = z.infer<typeof planEntryEntrySchema>;
export type PlanSnapshot = z.infer<typeof planSnapshotResponse>;
