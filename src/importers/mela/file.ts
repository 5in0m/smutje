// Reads a Mela file (single recipe, collection or Markdown export) into recipe drafts; a broken recipe is skipped, the others come through (ADR-010).
import type { Finding } from '../../domain/model/result.ts';
import type { RecipeDraft } from '../../domain/model/schema.ts';
import { markdownToMela } from './markdown.ts';
import { melaToDraft } from './recipe.ts';
import { readZipEntries } from './zip.ts';

export const MAX_RECIPE_FILE_BYTES = 20 * 1024 * 1024;

export interface MelaReadResult {
  recipes: RecipeDraft[];
  findings: Finding[];
}

const extensionOf = (name: string): string => /\.[^./\\]+$/.exec(name.toLowerCase())?.[0] ?? '';

function readOne(name: string, bytes: Uint8Array): MelaReadResult {
  const extension = extensionOf(name);
  if (bytes.byteLength > MAX_RECIPE_FILE_BYTES) {
    return { recipes: [], findings: [{ level: 'error', path: name, code: 'too-large' }] };
  }
  const text = new TextDecoder().decode(bytes);
  let input: unknown;
  if (extension === '.melarecipe') {
    try {
      input = JSON.parse(text);
    } catch {
      return { recipes: [], findings: [{ level: 'error', path: name, code: 'invalid-json' }] };
    }
  } else input = markdownToMela(text);
  const result = melaToDraft(input);
  const findings = result.findings.map((finding) => ({ ...finding, path: name }));
  return { recipes: result.ok ? [result.value] : [], findings };
}

const isRecipeFile = (name: string): boolean => ['.melarecipe', '.md'].includes(extensionOf(name));
const isJunk = (name: string): boolean =>
  name.startsWith('__MACOSX/') || (name.split('/').pop() ?? '').startsWith('.');

export function readMelaFile(fileName: string, bytes: Uint8Array): MelaReadResult {
  const extension = extensionOf(fileName);
  if (extension === '.melarecipe' || extension === '.md') return readOne(fileName, bytes);
  if (extension !== '.melarecipes') {
    return {
      recipes: [],
      findings: [{ level: 'error', path: fileName, code: 'unknown-file-type' }],
    };
  }
  const zip = readZipEntries(bytes);
  if (!zip.ok) return { recipes: [], findings: zip.findings };
  const recipes: RecipeDraft[] = [];
  const findings: Finding[] = [];
  for (const entry of zip.value) {
    if (isJunk(entry.name) || !isRecipeFile(entry.name)) continue;
    const one = readOne(entry.name, entry.data);
    recipes.push(...one.recipes);
    findings.push(...one.findings);
  }
  return { recipes, findings };
}
