// Tests „Was ist das?“ with an invented AI client: suggestion with food and location, food outside the list, budget reached, cost counted; never a real AI (ADR-038).
import { Buffer } from 'node:buffer';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AiUsageStore, DocumentStore } from '../domain/ports.ts';
import { sizedJpeg } from '../importers/image/test-images.ts';
import { setAiBudget } from './ai-config.ts';
import { fakeAiClient, importStore, NOW, switchAiOn, testContext } from './import-test-support.ts';
import { createPhoto } from './photos.ts';
import { suggestFromPhoto } from './photo-suggest.ts';

let store: DocumentStore;
let usage: AiUsageStore;
let photoId: string;

beforeEach(() => {
  ({ store, usage } = importStore());
  const created = createPhoto(store, testContext(), Buffer.from(sizedJpeg()).toString('base64'));
  if (!created.ok) throw new Error('photo refused');
  photoId = created.value.id;
});

const answer = JSON.stringify({
  items: [
    { name: 'Äpfel', amount: 6, unit: 'stueck', food: 'apfel' },
    { name: 'Sternfrucht', amount: null, unit: null, food: 'gibt-es-nicht' },
  ],
});

function suggest(recipeAnswer = answer, id = photoId) {
  const ai = fakeAiClient({ recipeAnswer });
  return suggestFromPhoto({ store, usage, client: ai.client, now: NOW }, id).then((result) => ({
    result,
    requests: ai.requests,
  }));
}

describe('suggestFromPhoto', () => {
  it('sends the photo once and suggests foods with amount and location', async () => {
    switchAiOn(store);
    const { result, requests } = await suggest();
    expect(requests).toHaveLength(1);
    expect(requests[0]?.parts.at(-1)).toMatchObject({ type: 'image', mime: 'image/jpeg' });
    if (!result.ok) throw new Error('no suggestion');
    expect(result.value.ai).toEqual({ used: true, costMicroUsd: 1000 });
    expect(result.value.items[0]).toMatchObject({ name: 'Äpfel', amount: 6, unit: 'stueck' });
    expect(result.value.items[0]?.foodId).toBe('apfel');
  });

  it('drops a food that is not in the list', async () => {
    switchAiOn(store);
    const { result } = await suggest();
    expect(result.ok && result.value.items[1]).toMatchObject({ foodId: null, via: null });
  });

  it('counts the cost against the monthly budget and refuses once it is reached', async () => {
    switchAiOn(store);
    setAiBudget(store, testContext(), 'admin', { eur: 0.01 });
    usage.add('2026-11', 9000);
    await suggest();
    expect(usage.get('2026-11')).toEqual({ calls: 2, costMicroUsd: 10_000 });
    const { result, requests } = await suggest();
    expect(requests).toHaveLength(0);
    expect(result).toEqual({
      ok: true,
      value: { items: [], ai: { used: false, costMicroUsd: 0, failed: 'budget' } },
    });
  });

  it('names the reason without AI and refuses an unknown photo', async () => {
    const { result } = await suggest();
    expect(result.ok && result.value.ai.failed).toBe('no-key');
    const missing = await suggest(answer, '00000000-0000-4000-8000-00000000ffff');
    expect(missing.result).toEqual({ ok: false, reason: 'not-found' });
  });

  it('drops a broken answer and still counts its cost', async () => {
    switchAiOn(store);
    const { result } = await suggest('{"items": [{"name": 1}]}');
    expect(result.ok && result.value).toEqual({
      items: [],
      ai: { used: false, costMicroUsd: 1000, failed: 'bad-answer' },
    });
  });
});
