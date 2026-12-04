<!-- Food of one ingredient: change it, create a new food right away (details suggested by the AI on request), or never match the text; only with connection; pattern for F4 (ADR-031). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Close from '../icons/Close.svelte';
  import Check from '../icons/Check.svelte';
  import Sparkle from '../icons/Sparkle.svelte';
  import Pencil from '../icons/Pencil.svelte';
  import Plus from '../icons/Plus.svelte';
  import { createFoodResponse, foodSuggestResponse } from '../../domain/contract/foods.ts';
  import { invalidResponse } from '../../domain/contract/recipes.ts';
  import { ignoredTermsResponse, updateHouseholdResponse } from '../../domain/contract/settings.ts';
  import { recipeFoods } from '../../domain/foods/household.ts';
  import type { Months } from '../../domain/foods/months.ts';
  import { foodNameFromIngredient } from '../../domain/foods/new-food.ts';
  import { AISLES, foodDietSchema, type Food } from '../../domain/model/schema.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import { foodFindings, type FoodField } from '../food-list.ts';
  import { foodPicks } from '../food-pick.ts';
  import { tick } from 'svelte';
  import { de, fill } from '../i18n/de.ts';
  import MonthPicker from './MonthPicker.svelte';

  let {
    text,
    foodId,
    foods,
    scope = 'all',
    aiReady,
    allowNone,
    offline = false,
    ignored = false,
    onChoose,
    onCreated,
    onIgnored,
  }: {
    /** The ingredient as written. */
    text: string;
    foodId: string | null;
    foods: readonly { id: string; name: string; household?: true | undefined }[];
    /** `recipe`: household articles are not offered, a recipe never names them (D2, ADR-049). */
    scope?: 'recipe' | 'all';
    aiReady: boolean;
    /** "Keine Zuordnung" in the choice. */
    allowNone: boolean;
    offline?: boolean;
    /** The text was just set to "Nie zuordnen": the two buttons are gone. */
    ignored?: boolean;
    onChoose: (foodId: string | null) => void;
    onCreated: (food: { id: string; name: string }, tx: number) => void;
    onIgnored: () => void;
  } = $props();

  const ALL_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const uid = $props.id();
  const shownFoods = $derived(scope === 'recipe' ? recipeFoods(foods) : foods);

  let choosing = $state(false);
  let creating = $state(false);
  let busy = $state(false);
  let suggesting = $state(false);
  let name = $state('');
  let aisle = $state<Food['aisle']>('sonstiges');
  let diet = $state<Food['diet']>('vegan');
  let months = $state<Months>({ available: [...ALL_MONTHS], season: [] });
  let monthHint = $state('');
  /** `true`: the fields hold a suggestion of the AI; `false`: none came. */
  let suggested = $state<boolean | undefined>(undefined);
  let errors = $state<Partial<Record<FoodField, string>>>({});
  let dialog = $state<HTMLDialogElement>();

  interface PickOption {
    key: string;
    label: string;
    /** `undefined`: create a new food named like the text. */
    foodId: string | null | undefined;
  }

  let query = $state('');
  /** Index of the chosen option, -1 = none. */
  let active = $state(-1);
  let pickInput = $state<HTMLInputElement | undefined>(undefined);

  const options = $derived.by((): PickOption[] => {
    const list: PickOption[] = [];
    if (allowNone) list.push({ key: 'none', label: de.import.foodNone, foodId: null });
    const hits = foodPicks(query, shownFoods);
    for (const food of hits) list.push({ key: food.id, label: food.name, foodId: food.id });
    if (hits.length === 0 && query.trim().length >= 2) {
      list.push({
        key: 'create',
        label: fill(de.foods.createNamed, { name: query.trim() }),
        foodId: undefined,
      });
    }
    return list;
  });

  async function startChoosing(): Promise<void> {
    query = '';
    active = -1;
    choosing = true;
    await tick();
    pickInput?.focus();
  }

  function pick(option: PickOption): void {
    choosing = false;
    if (option.foodId === undefined) {
      const typed = query.trim();
      open();
      name = typed;
    } else {
      onChoose(option.foodId);
    }
  }

  function pickKeydown(event: KeyboardEvent): void {
    const n = options.length;
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && n > 0) {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      active = active < 0 ? (step === 1 ? 0 : n - 1) : (active + step + n) % n;
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const chosen = options[active];
      if (chosen !== undefined) pick(chosen);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      choosing = false;
    }
  }

  function open(): void {
    name = foodNameFromIngredient(text);
    aisle = 'sonstiges';
    diet = 'vegan';
    months = { available: [...ALL_MONTHS], season: [] };
    monthHint = '';
    suggested = undefined;
    errors = {};
    creating = true;
  }

  async function suggest(): Promise<void> {
    const asked = name.trim();
    if (asked === '' || suggesting) return;
    suggesting = true;
    const result = await sendJson(
      'POST',
      '/api/foods/suggest',
      { name: asked.slice(0, 60) },
      foodSuggestResponse,
    );
    suggesting = false;
    const suggestion = result.ok ? result.value.suggestion : null;
    if (suggestion === null) {
      suggested = false;
      return;
    }
    aisle = suggestion.aisle;
    diet = suggestion.diet;
    months = { available: suggestion.available, season: suggestion.season };
    monthHint = '';
    suggested = true;
  }

  /** No `<form>`: in the recipe editor the block sits inside the editor's form (F4). */
  async function create(): Promise<void> {
    if (busy || offline || name.trim() === '') return;
    const food = $state.snapshot({
      name: name.trim(),
      synonyms: [],
      aisle,
      season: months.season,
      available: months.available,
      diet,
    });
    busy = true;
    const result = await sendJson('POST', '/api/foods', { food }, createFoodResponse);
    busy = false;
    if (result.ok) {
      creating = false;
      onCreated({ id: result.value.id, name: food.name }, result.value.tx);
      return;
    }
    const invalid = invalidResponse.safeParse(result.body);
    errors =
      result.status === 422 && invalid.success
        ? foodFindings(invalid.data.findings)
        : { general: de.errors.network };
  }

  /** Adds the text to "Ohne Lebensmittel"; a conflict reads the list again once. */
  async function ignore(): Promise<void> {
    dialog?.close();
    busy = true;
    errors = {};
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const list = await getJson('/api/settings/ignored-terms', ignoredTermsResponse);
      if (!list.ok) break;
      const saved = await sendJson(
        'PUT',
        '/api/settings/ignored-terms',
        { terms: [...list.value.terms, text], version: list.value.version },
        updateHouseholdResponse,
      );
      if (saved.ok) {
        busy = false;
        onIgnored();
        return;
      }
      if (saved.status !== 409) break;
    }
    busy = false;
    errors = { general: de.errors.network };
  }
</script>

{#if choosing}
  <div class="pick">
    <input
      type="text"
      role="combobox"
      aria-autocomplete="list"
      aria-expanded={true}
      aria-controls={`${uid}-list`}
      aria-activedescendant={active < 0 ? undefined : `${uid}-opt-${String(active)}`}
      aria-label={`${de.import.foodChange}: ${text}`}
      placeholder={de.import.foodSearch}
      bind:this={pickInput}
      bind:value={query}
      enterkeyhint="done"
      autocomplete="off"
      oninput={() => (active = -1)}
      onkeydown={pickKeydown}
    />
    <ul id={`${uid}-list`} role="listbox" aria-label={de.import.foodSearch}>
      {#each options as option, i (option.key)}
        <!-- svelte-ignore a11y_click_events_have_key_events (the field handles the keys and points here with aria-activedescendant, WAI-ARIA combobox) -->
        <li
          id={`${uid}-opt-${String(i)}`}
          role="option"
          aria-selected={i === active}
          onpointerdown={(event) => {
            event.preventDefault();
          }}
          onclick={() => {
            pick(option);
          }}
        >
          {option.label}
        </li>
      {/each}
    </ul>
  </div>
{:else}
  <span class="buttons">
    {#if foodId === null && !ignored && !creating}
      <button
        use:tip={de.tips.foods.assignNew}
        class="secondary"
        type="button"
        aria-label={`${de.foods.new}: ${text}`}
        disabled={offline || busy}
        onclick={open}><Plus />{de.foods.new}</button
      >
      <button
        use:tip={de.tips.foods.assignIgnore}
        class="secondary"
        type="button"
        aria-label={`${de.import.foodIgnore}: ${text}`}
        disabled={offline || busy}
        onclick={() => dialog?.showModal()}><Close />{de.import.foodIgnore}</button
      >
    {/if}
    <button
      use:tip={de.tips.foods.assignChange}
      class="secondary"
      type="button"
      aria-label={`${de.import.foodChange}: ${text}`}
      onclick={startChoosing}><Pencil />{de.import.foodChange}</button
    >
  </span>
{/if}

{#if creating}
  <div class="new" role="form" aria-labelledby={`${uid}-title`}>
    <h5 id={`${uid}-title`}>{de.foods.new}</h5>
    <label>
      {de.foods.name}
      <input
        bind:value={name}
        onkeydown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          void create();
        }}
        maxlength="60"
        required
        aria-invalid={errors.name !== undefined}
        aria-describedby={errors.name === undefined ? undefined : `${uid}-name-error`}
      />
      {#if errors.name}<span class="error" id={`${uid}-name-error`}>{errors.name}</span>{/if}
    </label>
    {#if aiReady}
      <div class="suggest">
        <button
          use:tip={de.tips.foods.suggest}
          class="secondary"
          type="button"
          disabled={offline || suggesting || name.trim() === ''}
          onclick={suggest}><Sparkle />{suggesting ? de.foods.suggesting : de.foods.suggest}</button
        >
        {#if suggested === true}
          <p class="hint" role="status">{de.foods.suggested}</p>
        {:else if suggested === false}
          <p class="hint" role="status">{de.foods.suggestFailed}</p>
        {/if}
      </div>
    {/if}
    <div class="pair">
      <label class:ai={suggested === true}>
        {de.foods.aisle}
        <select bind:value={aisle}>
          {#each AISLES as option (option)}
            <option value={option}>{de.aisles[option]}</option>
          {/each}
        </select>
      </label>
      <label class:ai={suggested === true}>
        {de.foods.diet}
        <select bind:value={diet}>
          {#each foodDietSchema.options as option (option)}
            <option value={option}>{de.diets[option]}</option>
          {/each}
        </select>
      </label>
    </div>
    <div class="months" class:ai={suggested === true}>
      <MonthPicker bind:months bind:hint={monthHint} />
    </div>
    {#if errors.months}<p class="error" role="alert">{errors.months}</p>{/if}
    {#if errors.general}<p class="error" role="alert">{errors.general}</p>{/if}
    <div class="button-row">
      <button
        use:tip={de.tips.foods.assignCreate}
        type="button"
        class="primary"
        disabled={offline || busy || name.trim() === ''}
        onclick={create}
        ><Check />
        {de.foods.create}
      </button>
      <button
        use:tip={de.tips.common.cancel}
        class="secondary"
        type="button"
        onclick={() => (creating = false)}><Close />{de.foods.cancel}</button
      >
    </div>
  </div>
{:else if errors.general}
  <p class="error" role="alert">{errors.general}</p>
{/if}

<dialog bind:this={dialog} aria-labelledby={`${uid}-ignore`}>
  <p id={`${uid}-ignore`}>{fill(de.import.ignoreConfirm, { text })}</p>
  <div class="button-row">
    <button
      use:tip={de.tips.common.cancel}
      class="secondary"
      type="button"
      onclick={() => dialog?.close()}><Close />{de.foods.cancel}</button
    >
    <button use:tip={de.tips.foods.assignIgnore} type="button" class="primary" onclick={ignore}
      ><Close />{de.import.foodIgnore}</button
    >
  </div>
</dialog>

<style>
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-left: auto;
  }
  .pick {
    margin-left: auto;
    flex: 1 1 14rem;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .pick input {
    min-height: 2.75rem;
  }
  [role='listbox'] {
    margin: 0;
    padding: 0.25rem;
    list-style: none;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    max-height: 16rem;
    overflow-y: auto;
  }
  [role='listbox']:empty {
    display: none;
  }
  [role='option'] {
    display: flex;
    align-items: center;
    min-height: 2.75rem;
    padding: 0.25rem 0.5rem;
    border-radius: calc(var(--radius) - 4px);
    cursor: pointer;
  }
  [role='option'][aria-selected='true'] {
    outline: 2px solid var(--primary);
    outline-offset: -2px;
    font-weight: 600;
  }
  .new {
    flex-basis: 100%;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    margin: 0.5rem 0;
  }
  .new select {
    margin-left: 0;
  }
  h5 {
    margin: 0;
    font-size: 0.95rem;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .pair {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
    gap: 0.75rem;
  }
  .months {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  .ai {
    padding: 0.25rem 0.5rem;
    border: 2px solid var(--accent);
    border-radius: var(--radius);
  }
  .suggest {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.75rem;
  }
  .hint {
    margin: 0;
    color: var(--muted);
    font-size: 0.9rem;
  }
  .error {
    color: var(--danger);
    font-weight: 600;
  }
  dialog {
    max-width: 28rem;
  }
</style>
