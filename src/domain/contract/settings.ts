// Request and answer formats of the household settings page, shared by server and interface (ARCHITECTURE.md §6, ADR-008, ADR-032).
import { z } from 'zod';
import {
  healthSettingsSchema,
  occasionTypeSchema,
  planWeightsSchema,
  REGIONS,
  settingsSchema,
} from '../model/schema.ts';

/** The fields the household page shows and changes; the AI budget has its own page. */
export const householdSettingsSchema = settingsSchema
  .pick({
    meals: true,
    weekStart: true,
    soonDays: true,
    locations: true,
    householdPersons: true,
    scaling: true,
    // Already optional: an older app keeps the stored switches (Z3).
    assistant: true,
  })
  // Without default: an older app that sends no currency keeps the stored one (K1).
  .extend({
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    // Without default as well: an older app keeps the stored switch (V6).
    openFoodFacts: z.boolean().optional(),
    // Likewise: an older app keeps the stored view (W2).
    weekView: z.enum(['today', 'weekStart']).optional(),
    // Likewise: an older app keeps the stored days (V9).
    leftoverDays: z.int().min(1).max(14).optional(),
    // Likewise: an older app keeps the stored days (J4).
    frozenDays: z.int().min(1).max(365).optional(),
    // Likewise: an older app keeps the stored minutes (M1).
    unknownRecipeMinutes: z.int().min(5).max(600).optional(),
    // Likewise: an older app keeps the stored weights (M3).
    planWeights: planWeightsSchema.optional(),
    // Likewise: an older app keeps the stored health rules (M8).
    health: healthSettingsSchema.optional(),
    // Likewise: an older app keeps the stored defaults of a shopping trip (T1).
    tripDefaults: settingsSchema.shape.tripDefaults.unwrap().optional(),
    // Likewise: an older app keeps the stored time zone (T2).
    timeZone: z.string().min(1).max(60).optional(),
    // Federal state (T3): `null` removes it; missing keeps the stored one (an older app).
    region: z.enum(REGIONS).nullable().optional(),
    // Likewise: an older app keeps the stored kinds of occasions (T3).
    occasionTypes: z.array(occasionTypeSchema).max(30).optional(),
  });

/** `version: null` = nothing stored yet, the defaults apply. */
export const householdResponse = z.strictObject({
  settings: householdSettingsSchema,
  version: z.int().min(1).nullable(),
});

/** `settings` is checked by the command, so that its findings name paths inside the settings. */
export const updateHouseholdRequest = z.strictObject({
  settings: z.unknown(),
  version: z.int().min(1).nullable(),
});

export const updateHouseholdResponse = z.strictObject({
  version: z.int().min(1),
  tx: z.int().min(1),
});

export type HouseholdSettings = z.infer<typeof householdSettingsSchema>;
export type UpdateHouseholdRequest = z.infer<typeof updateHouseholdRequest>;

/** The list "Ohne Lebensmittel" (F2); the request may carry unnormalized texts, the command cleans them. */
export const ignoredTermsResponse = z.strictObject({
  terms: z.array(z.string()),
  version: z.int().min(1).nullable(),
});
export const setIgnoredTermsRequest = z.strictObject({
  terms: z.array(z.string().max(200)).max(1000),
  version: z.int().min(1).nullable(),
});
