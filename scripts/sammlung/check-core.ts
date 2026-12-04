// Checks a capture file beyond its schema: file name, page range and ingredient lines (ADR-010).
import { parseIngredientLine } from '../../src/domain/ingredients/parse-line.ts';
import { validate } from '../../src/domain/model/result.ts';
import { captureFileSchema, type CaptureFile } from './capture-schema.ts';
import { parseSectionName } from './files.ts';

export interface CaptureFinding {
  path: string;
  code: string;
}

/** `fileName` is the base name, e.g. `Buch.p001-020.json`. Returns no findings for a good file. */
export function checkCapture(fileName: string, data: unknown): CaptureFinding[] {
  const result = validate(captureFileSchema, data);
  if (!result.ok) return result.findings.map(({ path, code }) => ({ path, code }));
  const file: CaptureFile = result.value;
  const findings: CaptureFinding[] = [];
  const section = parseSectionName(fileName);
  const [from, to] = file.pages.split('-').map(Number) as [number, number];
  if (
    section === undefined ||
    `${section.name}.pdf` !== file.sourceFile ||
    section.from !== from ||
    section.to !== to
  ) {
    findings.push({ path: 'sourceFile', code: 'name-mismatch' });
  }
  if (from > to || to - from + 1 > 20) findings.push({ path: 'pages', code: 'section-too-long' });
  const inRange = (page: number): boolean => page >= from && page <= to;
  file.recipes.forEach((recipe, r) => {
    if (!inRange(recipe.page))
      findings.push({ path: `recipes.${String(r)}.page`, code: 'page-outside' });
    recipe.ingredients.forEach((line, i) => {
      if ((parseIngredientLine(line)?.name ?? '') === '') {
        findings.push({
          path: `recipes.${String(r)}.ingredients.${String(i)}`,
          code: 'empty-ingredient',
        });
      }
    });
  });
  file.skipped.forEach((skip, s) => {
    if (!inRange(skip.page))
      findings.push({ path: `skipped.${String(s)}.page`, code: 'page-outside' });
  });
  return findings;
}
