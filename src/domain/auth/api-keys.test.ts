// Tests the form of a key, its hint and the rights of the templates (ADR-032).
import { describe, expect, it } from 'vitest';
import { isApiKeyTemplate, keyHint, looksLikeApiKey, templateAllows } from './api-keys.ts';

const BODY = 'abcdEFGH0123456789_-abcdefghijklmnopqrstuvw';

describe('looksLikeApiKey', () => {
  it('takes smk_ and 43 base64url characters', () => {
    expect(BODY).toHaveLength(43);
    expect(looksLikeApiKey(`smk_${BODY}`)).toBe(true);
  });

  it.each([
    ['42 characters', `smk_${BODY.slice(1)}`],
    ['44 characters', `smk_${BODY}x`],
    ['a plus sign', `smk_+${BODY.slice(1)}`],
    ['another prefix', `smx_${BODY}`],
    ['a space', ` smk_${BODY}`],
  ])('refuses %s', (_, value) => {
    expect(looksLikeApiKey(value)).toBe(false);
  });
});

it('shows smk_ and four characters as hint', () => {
  expect(keyHint(`smk_${BODY}`)).toBe('smk_abcd…');
});

describe('templates', () => {
  it('grants shortcut-import the import of recipes', () => {
    expect(templateAllows('shortcut-import', 'recipes:import')).toBe(true);
    expect(isApiKeyTemplate('shortcut-import')).toBe(true);
  });

  it('lets the assistant read, and propose only with assistant-propose (ADR-036)', () => {
    expect(templateAllows('assistant-read', 'assistant:connect')).toBe(true);
    expect(templateAllows('assistant-read', 'recipes:read')).toBe(true);
    expect(templateAllows('assistant-read', 'proposals:write')).toBe(false);
    expect(templateAllows('assistant-read', 'recipes:import')).toBe(false);
    expect(templateAllows('assistant-propose', 'proposals:write')).toBe(true);
    expect(templateAllows('assistant-propose', 'recipes:import')).toBe(true);
    expect(templateAllows('shortcut-import', 'assistant:connect')).toBe(false);
    expect(templateAllows('reminders', 'shopping:read')).toBe(true);
    expect(templateAllows('reminders', 'shopping:check')).toBe(true);
    expect(templateAllows('reminders', 'recipes:read')).toBe(false);
    expect(templateAllows('assistant-propose', 'shopping:check')).toBe(false);
  });

  it.each(['x', '', 'toString', '__proto__'])('grants the unknown template %j nothing', (name) => {
    expect(templateAllows(name, 'recipes:import')).toBe(false);
    expect(isApiKeyTemplate(name)).toBe(false);
  });
});
