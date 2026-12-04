// Tests the formats of the shortcut "Zu Smutje": exactly one source, at most four photos (ADR-032).
import { describe, expect, it } from 'vitest';
import { shortcutRecipeRequest, shortcutRecipeResponse } from './shortcut.ts';

const image = { mime: 'image/jpeg', base64: 'AAAA' };

describe('shortcutRecipeRequest', () => {
  it.each([
    ['a link', { url: 'https://rezepte.example/suppe' }],
    ['a text', { text: 'Omas Kuchen' }],
    ['one photo', { images: [image] }],
    ['four photos', { images: [image, image, image, image] }],
  ])('takes %s', (_, body) => {
    expect(shortcutRecipeRequest.safeParse(body).success).toBe(true);
  });

  it.each([
    ['nothing', {}],
    ['link and text', { url: 'https://rezepte.example/suppe', text: 'Suppe' }],
    ['text and photos', { text: 'Suppe', images: [image] }],
    ['five photos', { images: [image, image, image, image, image] }],
    ['no photo', { images: [] }],
    ['an empty text', { text: '' }],
    ['a GIF', { images: [{ mime: 'image/gif', base64: 'AAAA' }] }],
    ['an unknown field', { text: 'Suppe', title: 'x' }],
  ])('refuses %s', (_, body) => {
    expect(shortcutRecipeRequest.safeParse(body).success).toBe(false);
  });
});

describe('shortcutRecipeResponse', () => {
  it('takes a failed answer without title and id', () => {
    const answer = { status: 'failed', message: 'Nicht gespeichert.', title: null, recipeId: null };
    expect(shortcutRecipeResponse.parse(answer)).toEqual(answer);
  });
});
