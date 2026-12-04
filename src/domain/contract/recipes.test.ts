// Tests the shared formats of recipes, undo, changes and errors (ADR-003).
import { describe, expect, it } from 'vitest';
import {
  approveCleanResponse,
  changesResponse,
  conflictResponse,
  createRecipeRequest,
  invalidResponse,
  undoRequest,
  updateRecipeRequest,
  writeResponse,
} from './recipes.ts';

describe('requests', () => {
  it('takes any recipe and an optional status on create', () => {
    expect(createRecipeRequest.safeParse({ recipe: { title: '' } }).success).toBe(true);
    expect(createRecipeRequest.safeParse({ recipe: {}, status: 'review' }).success).toBe(true);
    expect(createRecipeRequest.safeParse({ recipe: {}, status: 'neu' }).success).toBe(false);
    expect(createRecipeRequest.safeParse({ recipe: {}, extra: 1 }).success).toBe(false);
  });

  it('needs a whole version of at least 1 on update', () => {
    expect(updateRecipeRequest.safeParse({ recipe: {}, version: 1 }).success).toBe(true);
    expect(updateRecipeRequest.safeParse({ recipe: {}, version: 0 }).success).toBe(false);
    expect(updateRecipeRequest.safeParse({ recipe: {}, version: 1.5 }).success).toBe(false);
    expect(updateRecipeRequest.safeParse({ recipe: {} }).success).toBe(false);
  });

  it('takes optional corrections, as an old app sends none (F4)', () => {
    const corrections = [{ text: 'Nussöl', foodId: 'walnuss' }];
    expect(updateRecipeRequest.safeParse({ recipe: {}, version: 1, corrections }).success).toBe(
      true,
    );
    expect(createRecipeRequest.safeParse({ recipe: {}, corrections }).success).toBe(true);
    expect(
      createRecipeRequest.safeParse({ recipe: {}, corrections: [{ text: 'x', foodId: 'A B' }] })
        .success,
    ).toBe(false);
  });

  it('needs a tx of at least 1 on undo', () => {
    expect(undoRequest.safeParse({ tx: 3 }).success).toBe(true);
    expect(undoRequest.safeParse({ tx: 0 }).success).toBe(false);
    expect(undoRequest.safeParse({ tx: '3' }).success).toBe(false);
  });
});

describe('answers', () => {
  it('describes writes, approve-clean and changes', () => {
    expect(writeResponse.safeParse({ tx: 2 }).success).toBe(true);
    expect(
      writeResponse.safeParse({ id: '00000000-0000-4000-8000-000000000001', version: 1, tx: 1 })
        .success,
    ).toBe(true);
    expect(approveCleanResponse.safeParse({ count: 0, tx: null }).success).toBe(true);
    expect(
      changesResponse.safeParse({
        lastSeq: 1,
        changes: [
          { seq: 1, tx: 1, kind: 'recipe', id: 'x', command: 'recipe.create', at: 'a', by: 'b' },
        ],
      }).success,
    ).toBe(true);
  });

  it('describes conflicts and findings', () => {
    expect(conflictResponse.safeParse({ error: 'conflict', actualVersion: null }).success).toBe(
      true,
    );
    expect(conflictResponse.safeParse({ error: 'conflict', actualVersion: 0 }).success).toBe(false);
    expect(
      invalidResponse.safeParse({
        error: 'invalid',
        findings: [{ level: 'error', path: 'title', code: 'too_small', params: { limit: 1 } }],
      }).success,
    ).toBe(true);
  });
});
