// Tests which tools a key sees and the limits of their input (ADR-036).
import { expect, it } from 'vitest';
import { z } from 'zod';
import {
  ALL_AREAS_ON,
  getPlanInput,
  listFoodsInput,
  searchRecipesInput,
  TOOL_SPECS,
  visibleTools,
} from './tools.ts';

it('shows the reading tools to assistant-read', () => {
  const names = visibleTools('assistant-read', ALL_AREAS_ON).map((tool) => tool.name);
  expect(names).toContain('search_recipes');
  expect(names).toContain('get_recipe');
});

it('shows propose_plan only to assistant-propose', () => {
  const names = (template: string) => visibleTools(template, ALL_AREAS_ON).map((tool) => tool.name);
  expect(names('assistant-read')).not.toContain('propose_plan');
  expect(names('assistant-propose')).toContain('propose_plan');
});

it('shows nothing to a shortcut key or an unknown template', () => {
  expect(visibleTools('shortcut-import', ALL_AREAS_ON)).toEqual([]);
  expect(visibleTools('alles', ALL_AREAS_ON)).toEqual([]);
});

it('refuses a limit over 50 and unknown fields', () => {
  expect(searchRecipesInput.safeParse({ limit: 51 }).success).toBe(false);
  expect(searchRecipesInput.safeParse({ limit: 50 }).success).toBe(true);
  expect(searchRecipesInput.safeParse({ preis: 1 }).success).toBe(false);
});

it('gives every tool an object schema and a name the spec allows', () => {
  for (const tool of TOOL_SPECS) {
    expect(z.toJSONSchema(tool.input)).toMatchObject({ type: 'object' });
    expect(tool.name).toMatch(/^[A-Za-z0-9_.-]{1,128}$/);
  }
});

it('hides the tools of a switched-off area', () => {
  const names = (areas: typeof ALL_AREAS_ON) =>
    visibleTools('assistant-read', areas).map((tool) => tool.name);
  expect(names(ALL_AREAS_ON)).toEqual(
    expect.arrayContaining([
      'list_foods',
      'get_household',
      'get_pantry',
      'get_plan',
      'get_shopping_list',
    ]),
  );
  const noPantry = names({ ...ALL_AREAS_ON, pantry: false });
  expect(noPantry).not.toContain('get_pantry');
  expect(noPantry).toContain('get_plan');
  const noPlan = names({ ...ALL_AREAS_ON, plan: false });
  expect(noPlan).not.toContain('get_plan');
  expect(noPlan).not.toContain('get_household');
  expect(names({ ...ALL_AREAS_ON, shopping: false })).not.toContain('get_shopping_list');
  // Foods and recipes have no area and stay.
  const none = names({ pantry: false, plan: false, shopping: false, diet: false });
  expect(none).toEqual(['search_recipes', 'get_recipe', 'list_foods']);
});

it('limits the new inputs', () => {
  expect(listFoodsInput.safeParse({ limit: 401 }).success).toBe(false);
  expect(listFoodsInput.safeParse({ limit: 400, query: 'Kohl' }).success).toBe(true);
  expect(getPlanInput.safeParse({ from: '2026-11-31' }).success).toBe(false);
  expect(getPlanInput.safeParse({ personIds: [] }).success).toBe(false);
});
