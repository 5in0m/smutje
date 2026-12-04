// Request and answer formats of shopping trips, shared by server and interface (T1, P13, ADR-017).
import { z } from 'zod';
import { localDateSchema, MAX_TRIPS, shoppingTripSchema } from '../model/schema.ts';

export { MAX_TRIPS };
const version = z.number().int().min(1);

export const tripEntrySchema = z.strictObject({ trip: shoppingTripSchema, version });
export const tripListResponse = z.strictObject({
  trips: z.array(tripEntrySchema).max(MAX_TRIPS),
  invalid: z.number().int().min(0),
});
/** `trip` is checked by the command, so that its findings name paths inside the trip; no `id` when creating. */
export const createTripRequest = z.strictObject({ trip: z.unknown() });
export const updateTripRequest = z.strictObject({ trip: z.unknown(), version });
/** „Nur diesen auslassen“: one date of a weekly trip. */
export const skipTripRequest = z.strictObject({ date: localDateSchema, version });
/** Deleting takes the version from the query (`?version=`), like the plan; a DELETE has no body. */

export type TripEntry = z.infer<typeof tripEntrySchema>;
