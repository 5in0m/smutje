// „Was ist das?“: the AI looks at the photo of a pantry item and suggests foods with amount; a preview like the pantry text, nothing is written (ADR-029, ADR-038).
import { MAX_PHOTO_ITEMS, pantryFromPhotoTask } from '../domain/ai/photo-task.ts';
import type { PantryTextItem, PantryTextPreview } from '../domain/contract/pantry.ts';
import { runAiTask } from './ai.ts';
import type { CommandResult } from './command-result.ts';
import { listFoods } from './foods.ts';
import { linesOfAnswer, previewItems, type PantryTextDeps } from './pantry-text.ts';
import { getPhoto } from './photos.ts';

export type PhotoSuggestion = PantryTextPreview & { items: PantryTextItem[] };

/** Only on request; a refusal or failure of the AI gives no items and names the reason. */
export async function suggestFromPhoto(
  deps: PantryTextDeps,
  photoId: string,
): Promise<CommandResult<PhotoSuggestion>> {
  const photo = getPhoto(deps.store, photoId);
  if (photo === undefined) return { ok: false, reason: 'not-found' };
  const foods = listFoods(deps.store).foods.map((entry) => entry.food);
  const choices = foods.map((food) => ({ id: food.id, name: food.name }));
  const task = pantryFromPhotoTask({ mime: photo.mime, base64: photo.base64 }, choices);
  const outcome = await runAiTask(deps, task);
  const ai: PhotoSuggestion['ai'] = { used: outcome.ok, costMicroUsd: outcome.costMicroUsd };
  if (!outcome.ok) return { ok: true, value: { items: [], ai: { ...ai, failed: outcome.reason } } };
  const answer = outcome.value.items.map((item) => ({ ...item, bestBefore: null }));
  const lines = linesOfAnswer(answer).slice(0, MAX_PHOTO_ITEMS);
  return { ok: true, value: { items: previewItems(deps.store, foods, lines), ai } };
}
