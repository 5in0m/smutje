// Request and answer formats of own special days and of a person's birthday, shared by server and interface (T3, P13, ADR-024).
import { z } from 'zod';
import { birthdaySchema, idSchema, MAX_OCCASIONS, occasionSchema } from '../model/schema.ts';

export { MAX_OCCASIONS };
const version = z.number().int().min(1);

export const occasionEntrySchema = z.strictObject({ occasion: occasionSchema, version });
export const occasionListResponse = z.strictObject({
  occasions: z.array(occasionEntrySchema).max(MAX_OCCASIONS),
  invalid: z.number().int().min(0),
});
/** `occasion` is checked by the command, so that its findings name paths inside it; no `id` when creating. */
export const createOccasionRequest = z.strictObject({ occasion: z.unknown() });
export const updateOccasionRequest = z.strictObject({ occasion: z.unknown(), version });
/** Deleting takes the version from the query (`?version=`), like the trips. */

/** `birthday: null` removes it; the birthday is checked by the command (finding `birthday`). */
export const setBirthdayRequest = z.strictObject({ birthday: z.unknown(), version });

/** A birthday on the device: the name is allowed on the own device, like in the area shopping (T3). */
export const birthdayEntrySchema = z.strictObject({
  personId: idSchema,
  name: z.string().min(1).max(60),
  birthday: birthdaySchema,
});
export const MAX_BIRTHDAYS = 100;

export type OccasionEntry = z.infer<typeof occasionEntrySchema>;
export type BirthdayEntry = z.infer<typeof birthdayEntrySchema>;
