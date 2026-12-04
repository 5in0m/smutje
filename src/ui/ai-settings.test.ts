// Tests the helpers of the page "KI" (ADR-029).
import { describe, expect, it } from 'vitest';
import type { AiModel } from '../domain/ai/config.ts';
import {
  filterModels,
  formatEur,
  formatMicro,
  MODELS_SHOWN,
  parseDollars,
  reasonText,
} from './ai-settings.ts';
import { de } from './i18n/de.ts';

const model = (id: string, name: string, images = true): AiModel => ({
  id,
  name,
  inputMicroUsdPerMTok: 100_000,
  outputMicroUsdPerMTok: 500_000,
  priceKnown: true,
  images,
});

describe('formatMicro and formatEur', () => {
  it.each([
    [0, '0,00'],
    [4_999, '0,00'],
    [5_000, '0,01'],
    [1_234_567, '1,23'],
    [12_345_000_000, '12.345,00'],
  ])('%i µ → %s', (micro, text) => {
    expect(formatMicro(micro)).toBe(text);
  });

  it('writes euros with 2 decimals', () => {
    expect(formatEur(2.5)).toBe('2,50');
    expect(formatEur(0)).toBe('0,00');
  });
});

describe('parseDollars', () => {
  it.each<[string, number | undefined]>([
    ['0,25', 250_000],
    ['3.5', 3_500_000],
    ['12', 12_000_000],
    [' 0,000001 ', 1],
    ['1000', 1_000_000_000],
    ['1000,01', undefined],
    ['0,0000001', undefined],
    ['-1', undefined],
    ['', undefined],
    ['1e3', undefined],
    ['1,2,3', undefined],
  ])('%j → %s', (text, micro) => {
    expect(parseDollars(text)).toBe(micro);
  });
});

describe('filterModels', () => {
  const models = [
    model('openai/gpt-x', 'GPT X'),
    model('anthropic/claude-haiku-5.5', 'Claude Haiku 5.5'),
    model('meta/text-only', 'Text Only', false),
  ];

  it('puts the chosen model first', () => {
    const ids = filterModels(models, '', true, 'anthropic/claude-haiku-5.5').map((m) => m.id);
    expect(ids).toEqual(['anthropic/claude-haiku-5.5', 'openai/gpt-x']);
  });

  it('hides models without images only when asked', () => {
    expect(filterModels(models, '', true, '')).toHaveLength(2);
    expect(filterModels(models, '', false, '')).toHaveLength(3);
  });

  it('searches id and name, ignoring case', () => {
    expect(filterModels(models, 'HAIKU', true, '').map((m) => m.id)).toEqual([
      'anthropic/claude-haiku-5.5',
    ]);
    expect(filterModels(models, 'gpt x', true, '').map((m) => m.id)).toEqual(['openai/gpt-x']);
    expect(filterModels(models, 'nichts', false, '')).toEqual([]);
  });

  it(`shows at most ${String(MODELS_SHOWN)} models`, () => {
    const many = Array.from({ length: 80 }, (_, i) => model(`m/${String(i)}`, `M ${String(i)}`));
    const shown = filterModels(many, '', true, 'm/79');
    expect(shown).toHaveLength(MODELS_SHOWN);
    expect(shown[0]?.id).toBe('m/79');
  });
});

describe('reasonText', () => {
  it('names known reasons and falls back for others', () => {
    expect(reasonText('off')).toBe(de.ai.reasons.off);
    expect(reasonText('no-models')).toBe(de.findings.other);
    expect(reasonText('toString')).toBe(de.findings.other);
  });
});
