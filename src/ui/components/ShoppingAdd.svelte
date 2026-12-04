<!-- „Was fehlt?“ as a combobox with a listbox popup (WAI-ARIA): suggestions from the device while typing, the food the text goes to below the field; a line already there gets the focus instead of a second one; works without network, the parent lets the line wait (P22, E6, ADR-043). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Plus from '../icons/Plus.svelte';
  import Sync from '../icons/Sync.svelte';
  import Badge from './Badge.svelte';
  import { onMount } from 'svelte';
  import {
    mappedFood,
    suggestForShopping,
    type FrequentItem,
    type Suggestion,
  } from '../../domain/foods/suggest.ts';
  import type { Food, Product, ShoppingLine } from '../../domain/model/schema.ts';
  import { de, fill } from '../i18n/de.ts';
  import { suggestionPills, type AddChoice } from '../shopping-view.ts';

  let {
    foods,
    products,
    lines,
    frequent,
    currency,
    onAdd,
    onShowLine,
    announce,
    autofocus = false,
    planChanges,
    planDisabled,
    onPlan,
  }: {
    foods: readonly Food[];
    products: readonly Product[];
    lines: readonly ShoppingLine[];
    frequent: readonly FrequentItem[];
    currency: string;
    /** Sends the line or lets it wait on the device; `true` when it is on the list. */
    onAdd: (choice: AddChoice) => Promise<boolean>;
    onShowLine: (key: string, name: string) => Promise<void>;
    announce: (text: string) => Promise<void>;
    /** Focus the field when it appears (U3). */
    autofocus?: boolean;
    /** Changes that „Mit Plan abgleichen“ would make; > 0 highlights the button (E11). */
    planChanges: number;
    planDisabled: boolean;
    onPlan: () => void;
  } = $props();

  /** Pause after typing before the number of suggestions is said. */
  const ANNOUNCE_PAUSE_MS = 500;

  let text = $state('');
  let open = $state(false);
  /** Index of the chosen option, -1 = none (Enter takes the text as it is). */
  let active = $state(-1);
  let input = $state<HTMLInputElement | undefined>(undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;

  onMount(() => {
    if (autofocus) input?.focus();
  });

  const suggestions = $derived(suggestForShopping(text, { foods, products, lines, frequent }));
  const expanded = $derived(open && suggestions.length > 0);
  const chosen = $derived(expanded ? suggestions[active] : undefined);

  function foodOf(suggestion: Suggestion): Food | undefined {
    if (suggestion.foodId !== undefined) return foods.find((food) => food.id === suggestion.foodId);
    return suggestion.kind === 'food' ? mappedFood(suggestion.name, foods) : undefined;
  }

  /** What Enter would do: the chosen option's food, else where the server puts the text. */
  const target = $derived(chosen === undefined ? mappedFood(text, foods) : foodOf(chosen));
  const mapping = $derived(
    target === undefined
      ? de.shopping.suggest.noFood
      : fill(de.shopping.suggest.mapsTo, { name: target.name, abteilung: de.aisles[target.aisle] }),
  );

  $effect(() => () => {
    clearTimeout(timer);
  });

  function typed(): void {
    open = true;
    active = -1;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (text.trim() === '') return;
      const n = suggestions.length;
      void announce(n === 0 ? de.shopping.suggest.none : fill(de.shopping.suggest.count, { n }));
    }, ANNOUNCE_PAUSE_MS);
  }

  function move(step: 1 | -1): void {
    open = true;
    const n = suggestions.length;
    if (n === 0) return;
    active = active < 0 ? (step === 1 ? 0 : n - 1) : (active + step + n) % n;
    document
      .getElementById(`shopping-add-opt-${String(active)}`)
      ?.scrollIntoView({ block: 'nearest' });
  }

  function keydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      move(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Escape' && expanded) {
      event.preventDefault();
      open = false;
      active = -1;
    } else if (event.key === 'Enter' && chosen !== undefined) {
      event.preventDefault();
      void choose(chosen);
    }
  }

  async function add(choice: AddChoice): Promise<void> {
    clearTimeout(timer);
    open = false;
    active = -1;
    if (await onAdd(choice)) {
      text = '';
      input?.focus();
      // The focus opens the list; after adding it stays closed until the next key.
      open = false;
    }
  }

  async function choose(suggestion: Suggestion): Promise<void> {
    if (suggestion.kind === 'line' && suggestion.lineKey !== undefined) {
      clearTimeout(timer);
      open = false;
      active = -1;
      await onShowLine(suggestion.lineKey, suggestion.name);
      return;
    }
    await add({
      name: suggestion.name,
      ...(suggestion.foodId === undefined ? {} : { foodId: suggestion.foodId }),
      ...(suggestion.productId === undefined ? {} : { productId: suggestion.productId }),
    });
  }

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const name = text.trim();
    if (chosen !== undefined) await choose(chosen);
    else if (name !== '') await add({ name });
  }

  const optionLabel = (suggestion: Suggestion): string =>
    [suggestion.name, ...suggestionPills(suggestion, foods, products, currency)].join(', ');
</script>

<form class="add" onsubmit={submit} novalidate>
  <label for="shopping-add">{de.shopping.addName}</label>
  <div class="add-row">
    <input
      id="shopping-add"
      bind:this={input}
      type="text"
      role="combobox"
      aria-autocomplete="list"
      aria-expanded={expanded}
      aria-controls="shopping-add-list"
      aria-activedescendant={chosen === undefined
        ? undefined
        : `shopping-add-opt-${String(active)}`}
      aria-describedby="shopping-add-maps"
      bind:value={text}
      enterkeyhint="done"
      autocapitalize="sentences"
      autocomplete="off"
      oninput={typed}
      onfocus={() => (open = true)}
      onblur={() => {
        open = false;
        active = -1;
      }}
      onkeydown={keydown}
    />
  </div>
  <div class="add-buttons">
    <button
      use:tip={de.tips.shopping.addLine}
      class="primary"
      type="submit"
      disabled={text.trim() === ''}><Plus />{de.shopping.addLine}</button
    >
    <button
      use:tip={de.tips.shopping.refresh}
      class={planChanges > 0 ? 'secondary' : 'ghost'}
      type="button"
      disabled={planDisabled}
      onclick={onPlan}
      aria-label={planChanges > 0
        ? fill(de.shopping.syncPlanCount, { n: planChanges })
        : de.shopping.syncPlan}
      ><Sync />{de.shopping.syncPlan}{#if planChanges > 0}
        <Badge tone="attention" text={String(planChanges)} />{/if}</button
    >
  </div>
  <p class="hint maps" id="shopping-add-maps">{text.trim() === '' ? '' : mapping}</p>
  <ul
    id="shopping-add-list"
    role="listbox"
    aria-label={de.shopping.suggest.label}
    hidden={!expanded}
  >
    {#each suggestions as suggestion, i (`${suggestion.kind}:${suggestion.lineKey ?? suggestion.productId ?? suggestion.foodId ?? suggestion.name}`)}
      <!-- svelte-ignore a11y_click_events_have_key_events (the field handles the keys and points here with aria-activedescendant, WAI-ARIA combobox) -->
      <li
        id={`shopping-add-opt-${String(i)}`}
        role="option"
        aria-selected={i === active}
        aria-label={optionLabel(suggestion)}
        onpointerdown={(event) => {
          // Keeps the focus in the field, so that blur does not close the list before the click.
          event.preventDefault();
        }}
        onclick={() => void choose(suggestion)}
      >
        <span class="name">{suggestion.name}</span>
        {#each suggestionPills(suggestion, foods, products, currency) as pill, p (p)}
          <span class={`pill ${suggestion.kind}`}>{pill}</span>
        {/each}
      </li>
    {/each}
  </ul>
</form>

<style>
  .add {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    margin-bottom: 1rem;
  }
  .add-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .add-row input {
    flex: 1 1 100%;
    min-height: 2.75rem;
  }
  .add-buttons {
    display: flex;
    gap: 0.5rem;
  }
  .add-buttons button {
    flex: 1 1 0;
    min-width: 0;
    min-height: 2.75rem;
    white-space: normal;
  }
  .hint {
    margin: 0;
    color: var(--muted);
  }
  .maps:empty {
    display: none;
  }
  [role='listbox'] {
    margin: 0.25rem 0 0;
    padding: 0.25rem;
    list-style: none;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--surface);
    max-height: 22rem;
    overflow-y: auto;
  }
  [role='listbox'][hidden] {
    display: none;
  }
  [role='option'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.5rem;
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
  .name {
    flex: 1 1 auto;
  }
  .pill {
    padding: 0 0.5rem;
    border-radius: 999px;
    font-size: 0.85rem;
    font-weight: 600;
    background: var(--soon);
    color: var(--on-soon);
  }
  .pill.line {
    background: var(--accent);
    color: var(--on-accent);
  }
</style>
