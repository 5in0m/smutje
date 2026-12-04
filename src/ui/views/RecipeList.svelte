<!-- Recipe list from the device, searchable for several ingredients („Ungefähr“, U7), with combinable filters (zu prüfen, im Plan, nicht geplant, Saison, Lieblinge mit Namen, Sofort bereit with portions, place and date from the pantry on the device; U27), sorting (A–Z with letters, lange nicht gekocht, Saison zuerst), "Rezepte abgleichen" and "Alle ohne Hinweis freigeben" (ARCHITECTURE.md §8, ADR-010, ADR-017). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Check from '../icons/Check.svelte';
  import Plus from '../icons/Plus.svelte';
  import Upload from '../icons/Upload.svelte';
  import { untrack } from 'svelte';
  import { approveCleanResponse } from '../../domain/contract/recipes.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import type { RecipeSummary } from '../../domain/model/recipe-summary.ts';
  import type { Food, Recipe } from '../../domain/model/schema.ts';
  import { recipeMatches, searchTerms } from '../../domain/model/recipe-search.ts';
  import type { FavoritePerson } from '../../domain/contract/ratings.ts';
  import { sendJson } from '../api/client.ts';
  import Badge from '../components/Badge.svelte';
  import SyncButton from '../components/SyncButton.svelte';
  import { de, fill } from '../i18n/de.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import type { DeviceState } from '../offline/device.ts';
  import { seasonalIngredients } from '../../domain/foods/season.ts';
  import { today } from '../clock.ts';
  import { summariesOf } from '../offline/recipes-area.ts';
  import { readPlanSnapshot } from '../offline/plan-local.ts';
  import { readPantrySnapshot } from '../offline/pantry-local.ts';
  import { readRecipeSnapshot } from '../offline/recipes-local.ts';
  import { plannedRecipeIds, lastCookedByRecipe } from '../../domain/model/recipe-plan.ts';
  import type { PullResult } from '../offline/sync.ts';
  import { track } from '../track.ts';
  import {
    fansLabel,
    fansText,
    filterRecipes,
    isNoFilter,
    letterOf,
    LIST_SORTS,
    NO_FILTER,
    readyDishes,
    readyLine,
    sortRecipes,
    summaryLine,
    toggleFilter,
    type ListContext,
    type ListFilter,
    type ListSort,
    type ReadyDish,
  } from '../recipe-list.ts';

  let {
    initialFilter,
    reloadKey,
    notify,
    device,
    store,
    offline,
    onPull,
    selected,
  }: {
    initialFilter: ListFilter;
    reloadKey: number;
    notify: Notify;
    device: DeviceState;
    store: LocalStore;
    offline: boolean;
    onPull: (area: SyncArea) => Promise<PullResult>;
    /** The recipe shown on the right in the Zentrale (U4). */
    selected?: string | undefined;
  } = $props();

  /** `undefined` until read; empty without a copy on the device. */
  let recipes = $state<RecipeSummary[] | undefined>(undefined);
  /** Per recipe the number of ingredients in season today on this device. */
  let seasonCount = $state<ReadonlyMap<string, number>>(new Map());
  let planned = $state<ReadonlySet<string>>(new Set());
  let lastCooked = $state<ReadonlyMap<string, string>>(new Map());
  /** Without a plan on the device „Im Plan“ and „Nicht geplant“ cannot tell anything. */
  let hasPlan = $state(false);
  /** Per recipe who loves it, from the last pull of the recipes (U6). */
  let fans = $state<ReadonlyMap<string, readonly FavoritePerson[]>>(new Map());
  /** Per recipe the leftovers and prepared dishes of the pantry on the device (U27). */
  let ready = $state<ReadonlyMap<string, readonly ReadyDish[]>>(new Map());
  /** Without a pantry on the device „Sofort bereit“ cannot tell anything. */
  let hasPantry = $state(false);
  let sort = $state<ListSort>('alpha');
  let hasCopy = $state(true);
  let query = $state('');
  /** „Ungefähr“: the search also finds near spellings (U7). */
  let fuzzy = $state(false);
  /** The whole recipes and foods of the copy on the device, for the ingredient search (U7). */
  let full = $state<ReadonlyMap<string, Recipe>>(new Map());
  let foods = $state<ReadonlyMap<string, Food>>(new Map());
  let filter = $state<ListFilter>(untrack(() => initialFilter));
  let message = $state('');
  let busy = $state(false);

  const context = $derived<ListContext>({ planned, seasonCount, lastCooked, fans, ready });
  const terms = $derived(searchTerms(query));
  const matches = $derived((id: string): boolean => {
    const recipe = full.get(id);
    return recipe !== undefined && recipeMatches(recipe, foods, terms, fuzzy);
  });
  const shown = $derived(
    sortRecipes(filterRecipes(recipes ?? [], matches, filter, context), sort, context),
  );
  const letters = $derived(
    sort === 'alpha'
      ? shown.reduce<{ letter: string; items: typeof shown }[]>((groups, recipe) => {
          const letter = letterOf(recipe.title);
          const last = groups[groups.length - 1];
          if (last?.letter === letter) last.items.push(recipe);
          else groups.push({ letter, items: [recipe] });
          return groups;
        }, [])
      : [{ letter: '', items: shown }],
  );
  const reviewCount = $derived((recipes ?? []).filter((r) => r.status === 'review').length);
  const info = $derived(device.areas.recipes);

  /** Counts the reads; only the newest one writes its result (X2). */
  let loadRun = 0;

  /** Reads the device; a failed read counts as no copy instead of „Lädt …“ forever (X2). */
  async function load(): Promise<void> {
    const run = ++loadRun;
    try {
      const snapshot = await readRecipeSnapshot(store);
      const plan = await readPlanSnapshot(store);
      const pantry = await readPantrySnapshot(store);
      const meta = await store.readMeta();
      if (run !== loadRun) return;
      hasCopy = snapshot !== undefined;
      recipes = snapshot === undefined ? [] : summariesOf(snapshot);
      full = new Map((snapshot?.recipes ?? []).map(({ recipe }) => [recipe.id, recipe]));
      foods = new Map((snapshot?.foods ?? []).map((food) => [food.id, food]));
      const date = today();
      seasonCount = new Map(
        (snapshot?.recipes ?? []).map(({ recipe }) => [
          recipe.id,
          seasonalIngredients(recipe, snapshot?.foods ?? [], date).length,
        ]),
      );
      hasPlan = plan !== undefined;
      const entries = (plan?.entries ?? []).map((item) => item.entry);
      planned = plannedRecipeIds(entries, date);
      lastCooked = lastCookedByRecipe(entries);
      sort = LIST_SORTS.find((choice) => choice === meta.recipeSort) ?? 'alpha';
      fuzzy = meta.recipeFuzzy ?? false;
      hasPantry = pantry !== undefined;
      ready = readyDishes(
        (pantry?.items ?? []).map((entry) => entry.item),
        pantry?.settings.locations ?? [],
      );
      fans = new Map((meta.favorites ?? []).map((item) => [item.recipeId, item.people]));
    } catch {
      if (run !== loadRun) return;
      hasCopy = false;
      recipes = [];
    }
  }

  async function chooseFuzzy(on: boolean): Promise<void> {
    await store.writeMeta({ recipeFuzzy: on });
    fuzzy = on;
  }

  async function chooseSort(choice: ListSort): Promise<void> {
    await store.writeMeta({ recipeSort: choice });
    sort = choice;
  }

  $effect(() => {
    track(reloadKey, info?.pulledAt, info?.count);
    untrack(() => void load());
  });

  async function approveClean(): Promise<void> {
    busy = true;
    const result = await sendJson('POST', '/api/review/approve-clean', {}, approveCleanResponse);
    busy = false;
    if (!result.ok) {
      message = de.errors.network;
      return;
    }
    message = '';
    // Many recipes changed: the device takes the whole snapshot again (ADR-017).
    await onPull('recipes');
    notify(fill(de.review.approvedCount, { count: result.value.count }), result.value.tx, 'area');
  }
</script>

<section aria-labelledby="recipes-title" class="page">
  <div class="page-head">
    <h2 id="recipes-title">{de.recipes.title}</h2>
  </div>
  <div class="button-row">
    {#if offline}
      <button use:tip={de.tips.recipes.import} class="secondary" type="button" disabled
        ><Upload />{de.import.open}</button
      >
      <button use:tip={de.tips.recipes.new} type="button" class="primary" disabled
        ><Plus />{de.recipes.new}</button
      >
    {:else}
      <a use:tip={de.tips.recipes.import} class="button" href="/rezepte/hinzufuegen"
        ><Upload />{de.import.open}</a
      >
      <a use:tip={de.tips.recipes.new} class="button primary" href="/rezepte/neu"
        ><Plus />{de.recipes.new}</a
      >
    {/if}
  </div>

  {#if offline}<p class="message" role="status">{de.offline.readOnly}</p>{/if}

  <div class="sync">
    <SyncButton
      area="recipes"
      {device}
      {onPull}
      detail={info === undefined ? '' : fill(de.sync.onDevice, { count: info.count })}
    />
  </div>

  <div class="search">
    <label class="query">
      {de.recipes.search}
      <input
        type="search"
        bind:value={query}
        autocomplete="off"
        placeholder={de.recipes.searchPlaceholder}
        aria-describedby="recipes-search-hint"
      />
    </label>
    <small id="recipes-search-hint">{de.recipes.searchHint}</small>
    <label class="choice">
      <input
        type="checkbox"
        checked={fuzzy}
        onchange={(event) => chooseFuzzy(event.currentTarget.checked)}
      />
      {de.recipes.fuzzy}
    </label>
  </div>

  <div class="filters">
    <button
      use:tip={de.tips.recipes.filterAll}
      class="secondary"
      type="button"
      aria-pressed={isNoFilter(filter)}
      onclick={() => (filter = NO_FILTER)}
    >
      {de.recipes.all}
    </button>
    <button
      use:tip={de.tips.recipes.filterReview}
      class="secondary"
      type="button"
      aria-pressed={filter.review}
      onclick={() => (filter = toggleFilter(filter, 'review'))}
    >
      {fill(de.recipes.toReview, { count: reviewCount })}
    </button>
    <button
      use:tip={de.tips.recipes.filterInPlan}
      class="secondary"
      type="button"
      aria-pressed={filter.inPlan}
      disabled={!hasPlan}
      onclick={() => (filter = toggleFilter(filter, 'inPlan'))}
    >
      {de.recipes.filters.inPlan}
    </button>
    <button
      use:tip={de.tips.recipes.filterNotPlanned}
      class="secondary"
      type="button"
      aria-pressed={filter.notPlanned}
      disabled={!hasPlan}
      onclick={() => (filter = toggleFilter(filter, 'notPlanned'))}
    >
      {de.recipes.filters.notPlanned}
    </button>
    <button
      use:tip={de.tips.recipes.filterSeason}
      class="secondary"
      type="button"
      aria-pressed={filter.season}
      onclick={() => (filter = toggleFilter(filter, 'season'))}
    >
      {de.recipes.filters.season}
    </button>
    <button
      use:tip={de.tips.recipes.filterFavorites}
      class="secondary"
      type="button"
      aria-pressed={filter.favorites}
      onclick={() => (filter = toggleFilter(filter, 'favorites'))}
    >
      {de.recipes.filters.favorites}
    </button>
    <button
      use:tip={de.tips.recipes.filterReady}
      class="secondary"
      type="button"
      aria-pressed={filter.ready}
      disabled={!hasPantry}
      aria-describedby={hasPantry ? undefined : 'recipes-ready-hint'}
      onclick={() => (filter = toggleFilter(filter, 'ready'))}
    >
      {de.recipes.filters.ready}
    </button>
    {#if filter.review}
      <button
        use:tip={de.tips.recipes.approveClean}
        type="button"
        class="primary"
        onclick={approveClean}
        disabled={busy || offline}
        ><Check />
        {de.review.approveClean}
      </button>
    {/if}
    <label class="sort">
      {de.recipes.sort.label}
      <select value={sort} onchange={(event) => chooseSort(event.currentTarget.value as ListSort)}>
        {#each LIST_SORTS as choice (choice)}
          <option value={choice}>{de.recipes.sort[choice]}</option>
        {/each}
      </select>
    </label>
  </div>

  {#if !hasPantry && hasCopy}<p id="recipes-ready-hint" class="hint">
      {de.recipes.readyNeedsPantry}
    </p>{/if}

  {#if message}<p class="message" role="alert">{message}</p>{/if}

  {#if recipes === undefined}
    <p>{de.recipes.loading}</p>
  {:else if !hasCopy}
    <p class="empty">{de.sync.firstTime}</p>
  {:else if recipes.length === 0}
    <p class="empty">{de.recipes.empty}</p>
  {:else if shown.length === 0}
    <p class="empty">
      {query.trim() === ''
        ? de.recipes.filters.none
        : fill(de.recipes.noMatch, { query: query.trim() })}
    </p>
  {:else}
    {#each letters as group (group.letter)}
      {#if group.letter !== ''}<h3 class="letter">{group.letter}</h3>{/if}
      <ul class="list">
        {#each group.items as recipe (recipe.id)}
          <li>
            <a
              href={`/rezepte/${recipe.id}`}
              aria-current={recipe.id === selected ? 'true' : undefined}
            >
              <span class="name">{recipe.title}</span>
              {#if (seasonCount.get(recipe.id) ?? 0) > 0}
                <Badge tone="good" text={de.season.badge} />
              {/if}
              {#if recipe.status === 'review'}
                <Badge
                  tone="attention"
                  text={`${de.review.title} · ${String(recipe.reviewNoteCount)}`}
                />
              {/if}
              {#if (fans.get(recipe.id)?.length ?? 0) > 0}
                {@const people = fans.get(recipe.id) ?? []}
                <span class="fans" aria-label={fansLabel(people)}>{fansText(people)}</span>
              {/if}
              {#if (ready.get(recipe.id)?.length ?? 0) > 0}
                {@const dish = ready.get(recipe.id)?.[0]}
                {#if dish !== undefined}<span class="ready">{readyLine(dish)}</span>{/if}
              {/if}
              <span class="meta">{summaryLine(recipe)}</span>
            </a>
          </li>
        {/each}
      </ul>
    {/each}
  {/if}
</section>

<style>
  .sync {
    margin: 0.5rem 0 1rem;
  }
  .search {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    margin-bottom: 0.75rem;
  }
  .query {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .search small {
    color: var(--muted);
  }
  /* Own size: the theme gives inputs full width and 44px height (Falle I5). */
  label.choice {
    display: flex;
    flex-direction: row;
    align-items: center;
    align-self: flex-start;
    min-height: 44px;
  }
  label.choice input {
    width: 1.25rem;
    min-height: 1.25rem;
    margin: 0 0.5rem 0 0;
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-bottom: 1rem;
  }
  .filters button[aria-pressed='true'] {
    border-color: var(--primary);
    box-shadow: inset 0 0 0 1px var(--primary);
    font-weight: 600;
  }
  .sort {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-left: auto;
  }
  .letter {
    margin: 1rem 0 0.5rem;
    color: var(--muted);
  }
  .list {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .list a {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.25rem 0.75rem;
    min-height: 44px;
    padding: 0.75rem 1rem;
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
    text-decoration: none;
    border: 1px solid transparent;
  }
  .list a:hover {
    border-color: var(--border);
  }
  .list a[aria-current='true'] {
    background: var(--surface-2);
    /* A bar, so the choice does not rest on colour alone. */
    box-shadow: inset 0.25rem 0 0 var(--primary);
  }
  .name {
    font-weight: 600;
  }
  .fans {
    flex-basis: 100%;
    font-size: 0.9rem;
  }
  .ready {
    flex-basis: 100%;
    font-size: 0.9rem;
  }
  .hint {
    color: var(--muted);
    font-size: 0.9rem;
  }
  .meta {
    flex-basis: 100%;
    color: var(--muted);
    font-size: 0.9rem;
  }
  .empty {
    color: var(--muted);
  }
</style>
