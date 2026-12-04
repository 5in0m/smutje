// AI client for OpenAI-style providers (default OpenRouter) over safeFetch: strict JSON schema answers, cost, model list; never logs bodies or the key (ADR-005, ADR-029, ADR-030).
import { z } from 'zod';
import { usdToMicro } from '../../domain/ai/cost.ts';
import type { AiPart } from '../../domain/ai/task.ts';
import type { AiClient, AiReply, AiRequest, AiTransportFailure } from '../../domain/ports.ts';
import type { SafeFetchFailure, safeFetch } from '../fetch/safe-fetch.ts';
import { decodeBody } from '../fetch/text.ts';

const COMPLETION = { allowHttp: false, maxRedirects: 0, timeoutMs: 60_000, maxBytes: 2_000_000 };
const MODEL_LIST = { allowHttp: false, maxRedirects: 0, timeoutMs: 10_000, maxBytes: 5_000_000 };

/** Read loosely: a foreign format; only what is needed. */
const completionSchema = z.object({
  choices: z
    .array(z.object({ message: z.object({ content: z.string().nullable().optional() }) }))
    .min(1),
  usage: z
    .object({
      prompt_tokens: z.number().int().min(0).optional(),
      completion_tokens: z.number().int().min(0).optional(),
      cost: z.number().min(0).optional(),
    })
    .optional(),
});

function transportFailure(reason: SafeFetchFailure): AiTransportFailure {
  if (reason === 'timeout' || reason === 'too-large' || reason === 'blocked-address') return reason;
  if (reason === 'bad-url') return 'blocked-address';
  if (reason === 'bad-encoding') return 'bad-answer';
  return 'http';
}

const endpoint = (baseUrl: string, path: string) => `${baseUrl.replace(/\/+$/, '')}/${path}`;

function isOpenRouter(baseUrl: string): boolean {
  try {
    return new URL(baseUrl).hostname === 'openrouter.ai';
  } catch {
    return false;
  }
}

function contentOf(part: AiPart) {
  return part.type === 'text'
    ? { type: 'text', text: part.text }
    : { type: 'image_url', image_url: { url: `data:${part.mime};base64,${part.base64}` } };
}

/** The body of `POST /chat/completions`; no temperature, because not every model takes one. */
export function completionBody(request: AiRequest): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: request.model,
    messages: [
      { role: 'system', content: request.system },
      { role: 'user', content: request.parts.map(contentOf) },
    ],
    response_format: {
      type: 'json_schema',
      json_schema: { name: request.schemaName, strict: true, schema: request.jsonSchema },
    },
    max_tokens: request.maxOutputTokens,
  };
  // Only providers that neither store nor train on the data (ADR-029).
  if (isOpenRouter(request.baseUrl)) body['provider'] = { data_collection: 'deny' };
  return body;
}

function parseJson(body: Uint8Array, contentType: string): unknown {
  try {
    return JSON.parse(decodeBody(body, contentType));
  } catch {
    return undefined;
  }
}

export function createAiClient(deps: { fetch: typeof safeFetch }): AiClient {
  return {
    async complete(request): Promise<AiReply> {
      const result = await deps.fetch(endpoint(request.baseUrl, 'chat/completions'), {
        ...COMPLETION,
        method: 'POST',
        headers: {
          Authorization: `Bearer ${request.key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(completionBody(request)),
      });
      if (!result.ok) return { ok: false, reason: transportFailure(result.reason) };
      // The body of an error answer is never read or logged: it may mirror the key or the content.
      if (result.status !== 200) return { ok: false, reason: 'http' };
      const parsed = completionSchema.safeParse(parseJson(result.body, result.contentType));
      if (!parsed.success) return { ok: false, reason: 'bad-answer' };
      const content = parsed.data.choices[0]?.message.content;
      if (typeof content !== 'string' || content.trim() === '') {
        return { ok: false, reason: 'bad-answer' };
      }
      const usage = parsed.data.usage;
      return {
        ok: true,
        content,
        costMicroUsd: usage?.cost === undefined ? undefined : usdToMicro(usage.cost),
        inputTokens: usage?.prompt_tokens ?? 0,
        outputTokens: usage?.completion_tokens ?? 0,
      };
    },

    async listModels(baseUrl, key) {
      const result = await deps.fetch(endpoint(baseUrl, 'models'), {
        ...MODEL_LIST,
        method: 'GET',
        headers: { Authorization: `Bearer ${key}` },
      });
      if (!result.ok) return { ok: false, reason: transportFailure(result.reason) };
      if (result.status !== 200) return { ok: false, reason: 'http' };
      const json = parseJson(result.body, result.contentType);
      return json === undefined ? { ok: false, reason: 'bad-answer' } : { ok: true, json };
    },
  };
}
