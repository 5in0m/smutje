// Tests reading a model list: filter, images, unknown prices, order, bad input (ADR-029).
import { describe, expect, it } from 'vitest';
import { parseModelList } from './models.ts';

const entry = (id: string, prompt: string, extra: Record<string, unknown> = {}) => ({
  id,
  name: `Modell ${id}`,
  pricing: { prompt, completion: '0.000001' },
  architecture: { input_modalities: ['text'] },
  supported_parameters: ['structured_outputs', 'max_tokens'],
  ...extra,
});

describe('parseModelList', () => {
  it('sorts by input price, then id', () => {
    const models = parseModelList({
      data: [entry('b/z', '0.0000002'), entry('b/y', '0.0000002'), entry('a/x', '0.0000001')],
    });
    expect(models.map((model) => model.id)).toEqual(['a/x', 'b/y', 'b/z']);
    expect(models[0]).toEqual({
      id: 'a/x',
      name: 'Modell a/x',
      inputMicroUsdPerMTok: 100000,
      outputMicroUsdPerMTok: 1000000,
      priceKnown: true,
      images: false,
    });
  });

  it('leaves out models without structured outputs, but keeps those without a parameter list', () => {
    const models = parseModelList({
      data: [entry('a/no', '0', { supported_parameters: ['max_tokens'] }), { id: 'a/bare' }],
    });
    expect(models).toEqual([
      {
        id: 'a/bare',
        name: 'a/bare',
        inputMicroUsdPerMTok: 0,
        outputMicroUsdPerMTok: 0,
        priceKnown: false,
        images: false,
      },
    ]);
  });

  it('marks images and unknown prices', () => {
    const [model] = parseModelList({
      data: [entry('a/img', '-1', { architecture: { input_modalities: ['text', 'image'] } })],
    });
    expect(model).toMatchObject({ images: true, priceKnown: false, inputMicroUsdPerMTok: 0 });
  });

  it('skips broken entries and reads nothing from a foreign shape', () => {
    expect(parseModelList({ data: [{ name: 'ohne id' }, 42, entry('a/ok', '0')] })).toHaveLength(1);
    expect(parseModelList({ models: [] })).toEqual([]);
    expect(parseModelList(null)).toEqual([]);
  });

  it('keeps at most 1000 models', () => {
    const data = Array.from({ length: 1001 }, (_, i) => entry(`m/${String(i)}`, '0'));
    expect(parseModelList({ data })).toHaveLength(1000);
  });
});
