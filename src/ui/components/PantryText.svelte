<!-- "Als Text erfassen" in the pantry: text, preview per line with food, location and date, one tap saves all (ADR-031). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Check from '../icons/Check.svelte';
  import TextLines from '../icons/TextLines.svelte';
  import Close from '../icons/Close.svelte';
  import {
    pantryTextCommitResponse,
    pantryTextPreviewResponse,
  } from '../../domain/contract/pantry.ts';
  import type { Food, Settings } from '../../domain/model/schema.ts';
  import { UNIT_CODES } from '../../domain/model/units.ts';
  import { sendJson } from '../api/client.ts';
  import { de, fill } from '../i18n/de.ts';
  import type { Notify } from '../notice.ts';
  import { showsBestBefore, unitLabel } from '../pantry-form.ts';
  import { rowsOf, selectedCount, textCommitBody, withFood, type TextRow } from '../pantry-text.ts';

  let {
    foods,
    locations,
    notify,
    onSaved,
    onClose,
  }: {
    foods: readonly Food[];
    locations: Settings['locations'];
    notify: Notify;
    onSaved: () => Promise<void>;
    onClose: () => void;
  } = $props();

  let text = $state('');
  let rows = $state<TextRow[] | undefined>(undefined);
  let aiUsed = $state(false);
  let busy = $state<'' | 'preview' | 'save'>('');
  let error = $state('');

  const count = $derived(rows === undefined ? 0 : selectedCount(rows));

  async function readText(): Promise<void> {
    busy = 'preview';
    error = '';
    const result = await sendJson(
      'POST',
      '/api/pantry/text/preview',
      { text },
      pantryTextPreviewResponse,
    );
    busy = '';
    if (!result.ok) {
      error = result.status === 0 ? de.errors.network : de.pantryText.failed;
      return;
    }
    rows = rowsOf(result.value.items);
    aiUsed = result.value.ai.used;
    if (rows.length === 0) error = de.pantryText.noLines;
  }

  async function save(): Promise<void> {
    if (rows === undefined) return;
    busy = 'save';
    error = '';
    const result = await sendJson(
      'POST',
      '/api/pantry/text/commit',
      textCommitBody(rows, foods),
      pantryTextCommitResponse,
    );
    busy = '';
    if (!result.ok) {
      error = result.status === 0 ? de.errors.network : de.pantryText.failed;
      return;
    }
    notify(fill(de.pantryText.saved, { count: result.value.created }), result.value.tx, 'pantry');
    text = '';
    rows = undefined;
    await onSaved();
    onClose();
  }

  function pickFood(index: number, foodId: string): void {
    const row = rows?.[index];
    if (rows === undefined || row === undefined) return;
    rows[index] = withFood(row, foodId, foods, locations);
  }
</script>

<section class="sheet" aria-labelledby="pantry-text-title">
  <div class="head">
    <h3 id="pantry-text-title">{de.pantryText.open}</h3>
    <button use:tip={de.tips.common.close} class="secondary" type="button" onclick={onClose}
      ><Close />{de.pantryText.close}</button
    >
  </div>

  <label class="field">
    {de.pantryText.label}
    <textarea
      rows="3"
      maxlength="5000"
      bind:value={text}
      placeholder={de.pantryText.placeholder}
      disabled={busy !== ''}></textarea>
  </label>
  <button
    use:tip={de.tips.pantry.textPreview}
    type="button"
    class="primary"
    onclick={readText}
    disabled={busy !== '' || text.trim() === ''}
    ><TextLines />
    {de.pantryText.preview}
  </button>
  {#if busy === 'preview'}<p role="status">{de.pantryText.working}</p>{/if}
  {#if error}<p class="message" role="alert">{error}</p>{/if}

  {#if rows !== undefined && rows.length > 0}
    {#if !aiUsed}<p class="hint">{de.pantryText.noAi}</p>{/if}
    <ul class="rows">
      {#each rows as row, index (index)}
        <li>
          <label class="tick">
            <input type="checkbox" bind:checked={row.selected} aria-label={row.name} />
          </label>
          <div class="fields">
            <label>
              {de.pantry.field.name}
              <input type="text" bind:value={row.name} />
            </label>
            <label>
              {de.pantry.field.amount}
              <input type="text" inputmode="decimal" bind:value={row.amount} />
            </label>
            <label>
              {de.pantry.field.unit}
              <select bind:value={row.unit}>
                <option value="">–</option>
                {#each UNIT_CODES as unit (unit)}
                  <option value={unit}>{unitLabel(unit)}</option>
                {/each}
              </select>
            </label>
            <label>
              {de.pantry.field.food}
              <select
                value={row.foodId}
                onchange={(event) => {
                  pickFood(index, event.currentTarget.value);
                }}
              >
                <option value="">{de.import.foodNone}</option>
                {#each foods as food (food.id)}
                  <option value={food.id}>{food.name}</option>
                {/each}
              </select>
              <span class="via">{de.import.via[row.via ?? 'none']}</span>
            </label>
            <label>
              {de.pantry.field.location}
              <select bind:value={row.locationId}>
                {#each locations as location (location.id)}
                  <option value={location.id}>{location.name}</option>
                {/each}
              </select>
            </label>
            {#if showsBestBefore(row.foodId === '' ? undefined : row.foodId, foods)}
              <label>
                {de.pantry.field.bestBefore}
                <input type="date" bind:value={row.bestBefore} />
              </label>
            {/if}
            {#if row.inPantry !== undefined}
              <p class="hint">{fill(de.pantryText.already, { amount: row.inPantry })}</p>
            {/if}
          </div>
        </li>
      {/each}
    </ul>
    <button
      use:tip={de.tips.pantry.textSave}
      type="button"
      class="primary"
      onclick={save}
      disabled={busy !== '' || count === 0}
      ><Check />
      {fill(de.pantryText.save, { count })}
    </button>
  {/if}
</section>

<style>
  .sheet {
    margin: 1rem 0;
    padding: 1rem;
    border-radius: var(--radius);
    background: var(--surface);
    border: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .head h3 {
    margin: 0;
  }
  .field,
  .fields label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .rows {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  .rows li {
    display: flex;
    gap: 0.75rem;
    padding: 0.75rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .tick input {
    width: 1.4rem;
    height: 1.4rem;
    min-height: 1.4rem;
  }
  .fields {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .via,
  .hint {
    margin: 0;
    color: var(--muted);
    font-size: 0.9rem;
  }
</style>
