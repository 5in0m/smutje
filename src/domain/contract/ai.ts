// Request and answer formats of the AI status and settings, shared by server and interface; no answer carries the key (ADR-029).
import { z } from 'zod';
import { aiModelSchema } from '../ai/config.ts';

const month = z.string().regex(/^\d{4}-\d{2}$/);
const micro = z.int().min(0);
const budget = z.number().min(0).max(100);
const price = z.int().min(0).max(1_000_000_000);

export const AI_FAILURES = [
  'off',
  'no-key',
  'no-model',
  'budget',
  'no-images',
  'timeout',
  'http',
  'bad-answer',
  'too-large',
  'blocked-address',
] as const;

export const aiStatusResponse = z.strictObject({
  enabled: z.boolean(),
  reason: z.enum(['off', 'no-key', 'no-model', 'budget']).optional(),
  images: z.boolean(),
  budgetEur: budget,
  spentMicroUsd: micro,
  month,
});

export const aiConfigResponse = z.strictObject({
  baseUrl: z.string(),
  keySet: z.boolean(),
  keyHint: z.string().max(5).optional(),
  modelId: z.string(),
  models: z.array(aiModelSchema).max(1000),
  fetchedAt: z.iso.datetime().optional(),
  budgetEur: budget,
  spentMicroUsd: micro,
  calls: z.int().min(0),
  month,
  // Optional: an answer of an older server still parses (M6).
  aiPlanning: z.boolean().optional(),
});

/** Fields are checked by the command, so that its findings name them; here only shape and size. */
export const aiEndpointRequest = z.strictObject({ baseUrl: z.string().max(2000) });
export const aiKeyRequest = z.strictObject({ key: z.string().max(2000) });
export const aiModelRequest = z.strictObject({
  modelId: z.string().max(400),
  inputMicroUsdPerMTok: price.optional(),
  outputMicroUsdPerMTok: price.optional(),
  images: z.boolean().optional(),
});
export const aiBudgetRequest = z.strictObject({ eur: z.number() });
export const aiPlanningRequest = z.strictObject({ on: z.boolean() });

export const aiTestResponse = z.union([
  z.strictObject({ ok: z.literal(true) }),
  z.strictObject({ ok: z.literal(false), reason: z.enum(AI_FAILURES) }),
]);
