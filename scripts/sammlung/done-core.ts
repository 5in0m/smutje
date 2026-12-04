// Closes a PDF: all its sections must pass the check; returns the numbers for the `.fertig` file (ADR-010).
import { checkCapture } from './check-core.ts';
import type { CaptureFile } from './capture-schema.ts';

export interface DoneSummary {
  sections: number;
  recipes: number;
  skipped: number;
  reviewNotes: number;
}

/** `sections` are file base names with their parsed content. Undefined when none exists or one fails. */
export function summarize(
  sections: readonly { fileName: string; data: unknown }[],
): { ok: true; summary: DoneSummary } | { ok: false; findings: string[] } {
  if (sections.length === 0) return { ok: false, findings: ['no-sections'] };
  const findings = sections.flatMap(({ fileName, data }) =>
    checkCapture(fileName, data).map(
      ({ path, code }) => `${fileName} ${path === '' ? '-' : path} ${code}`,
    ),
  );
  if (findings.length > 0) return { ok: false, findings };
  const files = sections.map(({ data }) => data as CaptureFile);
  const sum = (count: (file: CaptureFile) => number): number =>
    files.reduce((total, file) => total + count(file), 0);
  return {
    ok: true,
    summary: {
      sections: files.length,
      recipes: sum((file) => file.recipes.length),
      skipped: sum((file) => file.skipped.length),
      reviewNotes: sum((file) =>
        file.recipes.reduce((n, recipe) => n + recipe.reviewNotes.length, 0),
      ),
    },
  };
}
