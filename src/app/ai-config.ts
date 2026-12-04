// Use cases of the AI settings: status for every account, settings and budget only for admin; the key never leaves this file except to the client (ADR-029).
import { z } from 'zod';
import {
  AI_CONFIG_IDS,
  aiEndpointSchema,
  aiKeySchema,
  aiModelChoiceSchema,
  aiModelsSchema,
  DEFAULT_AI_BASE_URL,
  DEFAULT_AI_MODEL,
  keyHint,
  type AiModel,
  type AiModels,
} from '../domain/ai/config.ts';
import { budgetReached, monthOf } from '../domain/ai/cost.ts';
import { parseModelList } from '../domain/ai/models.ts';
import type { Finding } from '../domain/model/result.ts';
import { validate } from '../domain/model/result.ts';
import type { AiClient, AiUsageStore, DocumentStore, Role, WriteOp } from '../domain/ports.ts';
import { conflictOf, type CommandResult } from './command-result.ts';
import type { CommandContext } from './context.ts';
import { getSettings, SETTINGS_ID } from './settings.ts';

/** Commands of the AI settings may also fail because the account is no admin. */
export type AiCommandResult<T> = CommandResult<T> | { ok: false; reason: 'forbidden' };

export type AiStatusReason = 'off' | 'no-key' | 'no-model' | 'budget';

export interface AiStatus {
  enabled: boolean;
  reason?: AiStatusReason;
  images: boolean;
  budgetEur: number;
  spentMicroUsd: number;
  month: string;
}

export interface AiConfigView {
  baseUrl: string;
  keySet: boolean;
  keyHint?: string;
  modelId: string;
  models: AiModel[];
  fetchedAt?: string;
  budgetEur: number;
  spentMicroUsd: number;
  calls: number;
  month: string;
  aiPlanning: boolean;
}

/** Everything a call needs, the key included; only for `runAiTask`, never for an answer. */
export interface AiSetup {
  baseUrl: string;
  key: string | undefined;
  modelId: string;
  /** The chosen model, or `undefined` if it is not in the list. */
  model: AiModel | undefined;
  list: AiModels | undefined;
  budgetEur: number;
}

/** Stands in for the default model until a list is fetched; prices as planned (P6a), images as the model offers. */
export const DEFAULT_MODEL_ENTRY: AiModel = {
  id: DEFAULT_AI_MODEL,
  name: DEFAULT_AI_MODEL,
  inputMicroUsdPerMTok: 100_000,
  outputMicroUsdPerMTok: 500_000,
  priceKnown: false,
  images: true,
};

const forbidden = { ok: false, reason: 'forbidden' } as const;
const keyInput = z.strictObject({ key: z.string().trim().min(1).max(500) });
const price = z.int().min(0).max(1_000_000_000);
const modelInput = z.strictObject({
  modelId: z.string().trim().min(1).max(200),
  inputMicroUsdPerMTok: price.optional(),
  outputMicroUsdPerMTok: price.optional(),
  images: z.boolean().optional(),
});
const planningInput = z.strictObject({ on: z.boolean() });
const budgetInput = z.strictObject({
  eur: z
    .number()
    .min(0)
    .max(100)
    .refine((eur) => Math.round(eur * 100) / 100 === eur, { error: 'too-many-decimals' }),
});

function read<S extends z.ZodType>(
  store: DocumentStore,
  id: string,
  schema: S,
): { data: z.infer<S>; version: number } | undefined {
  const doc = store.get('ai-config', id);
  if (doc === undefined) return undefined;
  const parsed = schema.safeParse(doc.data);
  return parsed.success ? { data: parsed.data, version: doc.version } : undefined;
}

const versionOf = (store: DocumentStore, id: string) => store.get('ai-config', id)?.version;

function put(store: DocumentStore, id: string, data: unknown): WriteOp {
  return {
    type: 'put',
    kind: 'ai-config',
    id,
    expectedVersion: versionOf(store, id) ?? null,
    data,
  };
}

/** Deletes `id` if it is there. */
function remove(store: DocumentStore, id: string): WriteOp[] {
  const version = versionOf(store, id);
  return version === undefined
    ? []
    : [{ type: 'delete', kind: 'ai-config', id, expectedVersion: version }];
}

const invalid = (path: string, code: string): CommandResult<never> => ({
  ok: false,
  reason: 'invalid',
  findings: [{ level: 'error', path, code }],
});
const invalidOf = (findings: Finding[]): CommandResult<never> => ({
  ok: false,
  reason: 'invalid',
  findings,
});

function write(
  store: DocumentStore,
  ctx: CommandContext,
  command: string,
  ops: readonly WriteOp[],
): CommandResult<{ tx: number }> {
  const result = store.write({ command, by: ctx.by, at: ctx.now }, ops);
  return result.ok ? { ok: true, value: { tx: result.tx } } : conflictOf(result);
}

export function readAiSetup(store: DocumentStore): AiSetup {
  const list = read(store, AI_CONFIG_IDS.models, aiModelsSchema)?.data;
  const modelId =
    read(store, AI_CONFIG_IDS.model, aiModelChoiceSchema)?.data.modelId ?? DEFAULT_AI_MODEL;
  const model =
    list === undefined
      ? modelId === DEFAULT_AI_MODEL
        ? DEFAULT_MODEL_ENTRY
        : undefined
      : list.models.find((entry) => entry.id === modelId);
  return {
    baseUrl:
      read(store, AI_CONFIG_IDS.endpoint, aiEndpointSchema)?.data.baseUrl ?? DEFAULT_AI_BASE_URL,
    key: read(store, AI_CONFIG_IDS.key, aiKeySchema)?.data.key,
    modelId,
    model,
    list,
    budgetEur: getSettings(store).aiMonthlyBudgetEur,
  };
}

/** The first reason that holds, in the order off, no-key, no-model, budget. */
export function blockReason(setup: AiSetup, spentMicroUsd: number): AiStatusReason | undefined {
  if (setup.budgetEur === 0) return 'off';
  if (setup.key === undefined) return 'no-key';
  if (setup.model === undefined) return 'no-model';
  if (budgetReached(spentMicroUsd, setup.budgetEur)) return 'budget';
  return undefined;
}

export function getAiStatus(store: DocumentStore, usage: AiUsageStore, now: string): AiStatus {
  const setup = readAiSetup(store);
  const month = monthOf(now);
  const spentMicroUsd = usage.get(month).costMicroUsd;
  const reason = blockReason(setup, spentMicroUsd);
  return {
    enabled: reason === undefined,
    ...(reason === undefined ? {} : { reason }),
    images: setup.model?.images ?? false,
    budgetEur: setup.budgetEur,
    spentMicroUsd,
    month,
  };
}

export function getAiConfig(store: DocumentStore, usage: AiUsageStore, now: string): AiConfigView {
  const setup = readAiSetup(store);
  const month = monthOf(now);
  const { calls, costMicroUsd } = usage.get(month);
  return {
    baseUrl: setup.baseUrl,
    keySet: setup.key !== undefined,
    ...(setup.key === undefined ? {} : { keyHint: keyHint(setup.key) }),
    modelId: setup.modelId,
    models: setup.list?.models ?? [],
    ...(setup.list === undefined ? {} : { fetchedAt: setup.list.fetchedAt }),
    budgetEur: setup.budgetEur,
    spentMicroUsd: costMicroUsd,
    calls,
    month,
    aiPlanning: getSettings(store).aiPlanning,
  };
}

/** The model list and the choice belong to the old provider and go with it; the key stays. */
export function setAiEndpoint(
  store: DocumentStore,
  ctx: CommandContext,
  role: Role,
  input: unknown,
): AiCommandResult<{ tx: number }> {
  if (role !== 'admin') return forbidden;
  const checked = validate(aiEndpointSchema, input);
  if (!checked.ok) return invalidOf(checked.findings);
  return write(store, ctx, 'ai.endpoint', [
    put(store, AI_CONFIG_IDS.endpoint, checked.value),
    ...remove(store, AI_CONFIG_IDS.models),
    ...remove(store, AI_CONFIG_IDS.model),
  ]);
}

export function setAiKey(
  store: DocumentStore,
  ctx: CommandContext,
  role: Role,
  input: unknown,
): AiCommandResult<{ tx: number }> {
  if (role !== 'admin') return forbidden;
  const checked = validate(keyInput, input);
  if (!checked.ok) return invalidOf(checked.findings);
  return write(store, ctx, 'ai.key', [
    put(store, AI_CONFIG_IDS.key, { key: checked.value.key, setAt: ctx.now }),
  ]);
}

export function deleteAiKey(
  store: DocumentStore,
  ctx: CommandContext,
  role: Role,
): AiCommandResult<{ tx: number }> {
  if (role !== 'admin') return forbidden;
  const ops = remove(store, AI_CONFIG_IDS.key);
  if (ops.length === 0) return { ok: false, reason: 'not-found' };
  return write(store, ctx, 'ai.key-delete', ops);
}

/** Fetches the list of the provider; a failure of the provider is a finding on `models` with its reason. */
export async function refreshAiModels(
  store: DocumentStore,
  client: AiClient,
  ctx: CommandContext,
  role: Role,
): Promise<AiCommandResult<{ tx: number; count: number }>> {
  if (role !== 'admin') return forbidden;
  const setup = readAiSetup(store);
  if (setup.key === undefined) return invalid('key', 'no-key');
  const fetched = await client.listModels(setup.baseUrl, setup.key);
  if (!fetched.ok) return invalid('models', fetched.reason);
  const models = parseModelList(fetched.json);
  if (models.length === 0) return invalid('models', 'no-models');
  // Read the version again: another command may have run during the call.
  const result = write(store, ctx, 'ai.models', [
    put(store, AI_CONFIG_IDS.models, { models, fetchedAt: ctx.now }),
  ]);
  return result.ok ? { ok: true, value: { tx: result.value.tx, count: models.length } } : result;
}

/** Prices and `images` given with the choice change the entry in the list (providers without prices). */
export function setAiModel(
  store: DocumentStore,
  ctx: CommandContext,
  role: Role,
  input: unknown,
): AiCommandResult<{ tx: number }> {
  if (role !== 'admin') return forbidden;
  const checked = validate(modelInput, input);
  if (!checked.ok) return invalidOf(checked.findings);
  const { modelId, inputMicroUsdPerMTok, outputMicroUsdPerMTok, images } = checked.value;
  const changes =
    inputMicroUsdPerMTok !== undefined ||
    outputMicroUsdPerMTok !== undefined ||
    images !== undefined;
  const list = readAiSetup(store).list;
  const ops: WriteOp[] = [put(store, AI_CONFIG_IDS.model, { modelId })];
  if (list === undefined) {
    if (modelId !== DEFAULT_AI_MODEL) return invalid('modelId', 'not-in-list');
    if (changes) return invalid('modelId', 'no-models');
  } else {
    const entry = list.models.find((model) => model.id === modelId);
    if (entry === undefined) return invalid('modelId', 'not-in-list');
    if (changes) {
      const changed: AiModel = {
        ...entry,
        inputMicroUsdPerMTok: inputMicroUsdPerMTok ?? entry.inputMicroUsdPerMTok,
        outputMicroUsdPerMTok: outputMicroUsdPerMTok ?? entry.outputMicroUsdPerMTok,
        images: images ?? entry.images,
        priceKnown: true,
      };
      const models = list.models.map((model) => (model.id === modelId ? changed : model));
      ops.push(put(store, AI_CONFIG_IDS.models, { ...list, models }));
    }
  }
  return write(store, ctx, 'ai.model', ops);
}

/** 0 to 100 € with at most 2 decimals; 0 turns the AI off. */
export function setAiBudget(
  store: DocumentStore,
  ctx: CommandContext,
  role: Role,
  input: unknown,
): AiCommandResult<{ tx: number }> {
  if (role !== 'admin') return forbidden;
  const checked = validate(budgetInput, input);
  if (!checked.ok) return invalidOf(checked.findings);
  const settings = { ...getSettings(store), aiMonthlyBudgetEur: checked.value.eur };
  const version = store.get('settings', SETTINGS_ID)?.version ?? null;
  return write(store, ctx, 'settings.ai-budget', [
    { type: 'put', kind: 'settings', id: SETTINGS_ID, expectedVersion: version, data: settings },
  ]);
}

/** „Planen mit KI“ on or off (M6, ADR-039); only admin, command `settings.update`, not undoable. */
export function setAiPlanning(
  store: DocumentStore,
  ctx: CommandContext,
  role: Role,
  input: unknown,
): AiCommandResult<{ tx: number }> {
  if (role !== 'admin') return forbidden;
  const checked = validate(planningInput, input);
  if (!checked.ok) return invalidOf(checked.findings);
  const settings = { ...getSettings(store), aiPlanning: checked.value.on };
  const version = store.get('settings', SETTINGS_ID)?.version ?? null;
  return write(store, ctx, 'settings.update', [
    { type: 'put', kind: 'settings', id: SETTINGS_ID, expectedVersion: version, data: settings },
  ]);
}
