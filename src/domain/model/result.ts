// Turns a schema check into findings the app and the UI can show (ADR-008).
import type { z } from 'zod';

export interface Finding {
  level: 'error' | 'warning';
  path: string;
  code: string;
  params?: Record<string, string | number>;
}
export type Result<T> =
  { ok: true; value: T; findings: Finding[] } | { ok: false; findings: Finding[] };

function toFinding(issue: z.core.$ZodIssue): Finding {
  const path = issue.path.map(String).join('.');
  if (issue.code === 'custom') return { level: 'error', path, code: issue.message };
  if (issue.code === 'too_small') {
    // Numbers under the minimum get their own text; strings keep „Bitte ausfüllen.“.
    const code = issue.origin === 'number' ? 'too_small_number' : issue.code;
    return { level: 'error', path, code, params: { limit: Number(issue.minimum) } };
  }
  if (issue.code === 'too_big') {
    return { level: 'error', path, code: issue.code, params: { limit: Number(issue.maximum) } };
  }
  return { level: 'error', path, code: issue.code };
}

export function validate<S extends z.ZodType>(schema: S, input: unknown): Result<z.infer<S>> {
  const parsed = schema.safeParse(input);
  if (parsed.success) return { ok: true, value: parsed.data, findings: [] };
  return { ok: false, findings: parsed.error.issues.map(toFinding) };
}
