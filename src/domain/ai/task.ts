// What the app asks the AI: a task with fixed instruction, parts, strict answer schema and limits, and its outcome (ADR-005, ADR-029).
import type { z } from 'zod';

export type AiPart =
  | { type: 'text'; text: string }
  | { type: 'image'; mime: 'image/jpeg' | 'image/png'; base64: string };

export type AiTaskName =
  | 'connection-test'
  | 'recipe-from-text'
  | 'recipe-from-page'
  | 'recipe-from-images'
  | 'match-foods'
  | 'pantry-from-text'
  | 'pantry-from-photo'
  | 'describe-food'
  | 'recipe-notes'
  | 'plan-from-wish';

export interface AiTask<T> {
  name: AiTaskName;
  /** Fixed instruction in English; never contains household data. */
  system: string;
  parts: readonly AiPart[];
  /** Strict answer schema; every field required, missing values as null (Falle „Antwortschemas der KI“). */
  schema: z.ZodType<T>;
  maxOutputTokens: number;
}

export type AiFailure =
  | 'off'
  | 'no-key'
  | 'no-model'
  | 'budget'
  | 'no-images'
  | 'timeout'
  | 'http'
  | 'bad-answer'
  | 'too-large'
  | 'blocked-address';

export type AiOutcome<T> =
  | { ok: true; value: T; costMicroUsd: number }
  | { ok: false; reason: AiFailure; costMicroUsd: number };
