// Runs one AI task: checks settings, budget and size, asks the client once, counts the cost, checks the answer against the schema (ADR-005, ADR-029).
import { z } from 'zod';
import { costFromTokens, monthOf } from '../domain/ai/cost.ts';
import type { AiOutcome, AiPart, AiTask } from '../domain/ai/task.ts';
import type { AiClient, AiUsageStore, DocumentStore } from '../domain/ports.ts';
import { blockReason, readAiSetup } from './ai-config.ts';

export const MAX_TEXT_CHARS = 100_000;
export const MAX_IMAGES = 4;
export const MAX_IMAGE_BYTES = 5_000_000;

export interface AiDeps {
  store: DocumentStore;
  usage: AiUsageStore;
  client: AiClient;
  /** ISO timestamp; the month of the cost comes from it. */
  now: string;
}

export const connectionTestTask: AiTask<{ ok: true }> = {
  name: 'connection-test',
  system: 'Reply with the JSON object {"ok": true}.',
  parts: [{ type: 'text', text: 'Connection test.' }],
  schema: z.strictObject({ ok: z.literal(true) }),
  maxOutputTokens: 20,
};

/** Bytes behind a base64 text, without decoding it. */
function base64Bytes(base64: string): number {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

function tooLarge(parts: readonly AiPart[]): boolean {
  let chars = 0;
  let images = 0;
  for (const part of parts) {
    if (part.type === 'text') chars += part.text.length;
    else {
      images += 1;
      if (base64Bytes(part.base64) > MAX_IMAGE_BYTES) return true;
    }
  }
  return chars > MAX_TEXT_CHARS || images > MAX_IMAGES;
}

/** The schema as JSON Schema without the `$schema` line, which strict providers do not expect. */
function jsonSchemaOf(schema: z.ZodType): unknown {
  const json: Record<string, unknown> = { ...z.toJSONSchema(schema) };
  delete json['$schema'];
  return json;
}

function parseAnswer<T>(content: string, schema: z.ZodType<T>): T | undefined {
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    return undefined;
  }
  const parsed = schema.safeParse(json);
  return parsed.success ? parsed.data : undefined;
}

/** Never repeats a call on its own (ADR-005). */
export async function runAiTask<T>(deps: AiDeps, task: AiTask<T>): Promise<AiOutcome<T>> {
  const setup = readAiSetup(deps.store);
  const month = monthOf(deps.now);
  const blocked = blockReason(setup, deps.usage.get(month).costMicroUsd);
  if (blocked !== undefined) return { ok: false, reason: blocked, costMicroUsd: 0 };
  const { key, model } = setup;
  // blockReason has checked both; the narrowing is for the compiler.
  if (key === undefined || model === undefined)
    return { ok: false, reason: 'no-key', costMicroUsd: 0 };
  if (!model.images && task.parts.some((part) => part.type === 'image')) {
    return { ok: false, reason: 'no-images', costMicroUsd: 0 };
  }
  if (tooLarge(task.parts)) return { ok: false, reason: 'too-large', costMicroUsd: 0 };

  const reply = await deps.client.complete({
    baseUrl: setup.baseUrl,
    key,
    model: model.id,
    system: task.system,
    parts: task.parts,
    jsonSchema: jsonSchemaOf(task.schema),
    schemaName: task.name,
    maxOutputTokens: task.maxOutputTokens,
  });
  if (!reply.ok) return { ok: false, reason: reply.reason, costMicroUsd: 0 };
  const costMicroUsd =
    reply.costMicroUsd ?? costFromTokens(reply.inputTokens, reply.outputTokens, model);
  // Counted before the check: a wrong answer costs as much as a right one.
  deps.usage.add(month, costMicroUsd);
  const value = parseAnswer(reply.content, task.schema);
  return value === undefined
    ? { ok: false, reason: 'bad-answer', costMicroUsd }
    : { ok: true, value, costMicroUsd };
}
