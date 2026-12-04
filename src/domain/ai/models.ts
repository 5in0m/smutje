// Reads the model list of an OpenAI-style provider (OpenRouter format) loosely into `AiModel`s (ADR-029).
import { z } from 'zod';
import type { AiModel } from './config.ts';
import { priceToMicroPerMTok } from './cost.ts';

const MAX_MODELS = 1000;

const entrySchema = z.object({
  id: z.string().trim().min(1).max(200),
  name: z.string().optional(),
  pricing: z
    .object({ prompt: z.string().optional(), completion: z.string().optional() })
    .optional(),
  architecture: z.object({ input_modalities: z.array(z.string()).optional() }).optional(),
  supported_parameters: z.array(z.string()).optional(),
});
const listSchema = z.object({ data: z.array(z.unknown()) });

function toModel(entry: z.infer<typeof entrySchema>): AiModel {
  const input = priceToMicroPerMTok(entry.pricing?.prompt ?? '');
  const output = priceToMicroPerMTok(entry.pricing?.completion ?? '');
  const priceKnown = input !== undefined && output !== undefined;
  const name = entry.name?.trim().slice(0, 200) ?? '';
  return {
    id: entry.id,
    name: name === '' ? entry.id : name,
    inputMicroUsdPerMTok: priceKnown ? Math.min(input, 1_000_000_000) : 0,
    outputMicroUsdPerMTok: priceKnown ? Math.min(output, 1_000_000_000) : 0,
    priceKnown,
    images: entry.architecture?.input_modalities?.includes('image') ?? false,
  };
}

/** Models without `structured_outputs` are left out when the provider names its parameters; sorted by input price, then id. */
export function parseModelList(json: unknown): AiModel[] {
  const list = listSchema.safeParse(json);
  if (!list.success) return [];
  const models: AiModel[] = [];
  for (const raw of list.data.data) {
    const entry = entrySchema.safeParse(raw);
    if (!entry.success) continue;
    const params = entry.data.supported_parameters;
    if (params !== undefined && !params.includes('structured_outputs')) continue;
    models.push(toModel(entry.data));
  }
  models.sort(
    (a, b) =>
      a.inputMicroUsdPerMTok - b.inputMicroUsdPerMTok || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  return models.slice(0, MAX_MODELS);
}
