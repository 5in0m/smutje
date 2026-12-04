// The AI settings as stored documents of kind `ai-config`: provider address, key, model list and chosen model (ADR-029).
import { z } from 'zod';

export const DEFAULT_AI_BASE_URL = 'https://openrouter.ai/api/v1';
export const DEFAULT_AI_MODEL = 'anthropic/claude-haiku-5.5';
export const AI_CONFIG_IDS = {
  endpoint: 'endpoint',
  key: 'key',
  models: 'models',
  model: 'model',
} as const;

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const price = z.int().min(0).max(1_000_000_000);

/** https only on the default port, no user or password, no query or fragment (ADR-029, ADR-030). */
function isPlainHttpsUrl(value: string): boolean {
  if (value.includes('?') || value.includes('#')) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    url.protocol === 'https:' &&
    url.username === '' &&
    url.password === '' &&
    (url.port === '' || url.port === '443')
  );
}

export const aiEndpointSchema = z.strictObject({
  baseUrl: z.string().trim().min(1).max(500).refine(isPlainHttpsUrl, { error: 'bad-url' }),
});
export const aiKeySchema = z.strictObject({ key: text(1, 500), setAt: z.iso.datetime() });
export const aiModelSchema = z.strictObject({
  id: text(1, 200),
  name: text(1, 200),
  inputMicroUsdPerMTok: price,
  outputMicroUsdPerMTok: price,
  priceKnown: z.boolean(),
  images: z.boolean(),
});
export const aiModelsSchema = z.strictObject({
  models: z.array(aiModelSchema).max(1000),
  fetchedAt: z.iso.datetime(),
});
export const aiModelChoiceSchema = z.strictObject({ modelId: text(1, 200) });

export type AiEndpoint = z.infer<typeof aiEndpointSchema>;
export type AiKey = z.infer<typeof aiKeySchema>;
export type AiModel = z.infer<typeof aiModelSchema>;
export type AiModels = z.infer<typeof aiModelsSchema>;
export type AiModelChoice = z.infer<typeof aiModelChoiceSchema>;

/** `…` and the last 4 characters; shorter keys than 12 characters show only `…`. */
export function keyHint(key: string): string {
  return key.length < 12 ? '…' : `…${key.slice(-4)}`;
}
