<!-- One recipe: „Jetzt kochen“ and „In den Plan“ (U3), amounts for the household, the persons or multiple of the address, review notes, edit and delete (ARCHITECTURE.md §7, §8, ADR-010). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Close from '../icons/Close.svelte';
  import Trash from '../icons/Trash.svelte';
  import Plus from '../icons/Plus.svelte';
  import Minus from '../icons/Minus.svelte';
  import { untrack } from 'svelte';
  import { recipeResponse, writeResponse } from '../../domain/contract/recipes.ts';
  import { KITCHEN_NOTES_MAX, withoutNotes } from '../../domain/model/step-notes.ts';
  import { noteOf, withStepNote } from '../recipe-notes.ts';
  import NoteDialog from '../components/NoteDialog.svelte';
  import CookNotesSheet from '../components/CookNotesSheet.svelte';
  import { aiStatusResponse } from '../../domain/contract/ai.ts';
  import Pencil from '../icons/Pencil.svelte';
  import { seasonalIngredients } from '../../domain/foods/season.ts';
  import { perPortion, recipeNutrition } from '../../domain/nutrition/recipe.ts';
  import { nutritionValues } from '../nutrition-format.ts';
  import { today } from '../clock.ts';
  import { recipePlanInfo, type RecipePlanInfo } from '../../domain/model/recipe-plan.ts';
  import { cookedDateLabel, planDayLabel } from '../recipe-plan-info.ts';
  import { readPlanSnapshot } from '../offline/plan-local.ts';
  import { clockTime } from '../cook-view.ts';
  import { mealAt } from '../../domain/model/meal-time.ts';
  import { formatAmount, formatIngredientLine } from '../../domain/ingredients/format-line.ts';
  import type { Food, Recipe, Settings } from '../../domain/model/schema.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import type { PullResult } from '../offline/sync.ts';
  import Calendar from '../icons/Calendar.svelte';
  import PlanEntryEditor from './PlanEntryEditor.svelte';
  import { getJson, sendJson } from '../api/client.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { DeviceState } from '../offline/device.ts';
  import { recipeOf, withRecipe, withoutRecipe } from '../offline/recipes-area.ts';
  import { changeRecipes, readRecipeSnapshot } from '../offline/recipes-local.ts';
  import { track } from '../track.ts';
  import { cookRecipePath, routePath } from '../router.ts';
  import Pan from '../icons/Pan.svelte';
  import Badge from '../components/Badge.svelte';
  import RecipeRatings from '../components/RecipeRatings.svelte';
  import ReviewBox from '../components/ReviewBox.svelte';
  import { de, fill } from '../i18n/de.ts';
  import type { Notify } from '../notice.ts';
  import {
    clampPersons,
    displayedIngredients,
    groupIngredients,
    MAX_PERSONS,
    MIN_PERSONS,
    MULTIPLES,
    stepMultiple,
  } from '../recipe-display.ts';

  let {
    id,
    reloadKey,
    notify,
    navigate,
    device,
    store,
    offline,
    onPull,
    initialPersons,
    initialMultiple,
  }: {
    id: string;
    reloadKey: number;
    notify: Notify;
    navigate: (path: string) => void;
    device: DeviceState;
    store: LocalStore;
    offline: boolean;
    onPull: (area: SyncArea) => Promise<PullResult>;
    /** `?personen=` and `?vielfaches=` of the address, e.g. from a plan entry (U3). */
    initialPersons?: number | undefined;
    initialMultiple?: number | undefined;
  } = $props();

  let recipe = $state<Recipe | undefined>(undefined);
  let version = $state(0);
  let settings = $state<Settings | undefined>(undefined);
  /** Names of the ingredients in season today on this device. */
  let seasonNames = $state<string[]>([]);
  /** The foods of the copy on the device, for the nutrients (M13). */
  let foodMap = $state<ReadonlyMap<string, Food>>(new Map());
  /** What the plan on this device says about the recipe; `undefined` without a plan. */
  let planInfo = $state<(RecipePlanInfo & { mealNames: Map<string, string> }) | undefined>(
    undefined,
  );
  let status = $state<'loading' | 'ready' | 'missing'>('loading');
  let persons = $state(2);
  let multiple = $state(1);
  let busy = $state(false);
  let message = $state('');
  let dialog = $state<HTMLDialogElement | undefined>(undefined);
  /** „In den Plan“ is open; it needs all recipes for the title (U3). */
  let planning = $state<Recipe[] | undefined>(undefined);

  const ingredients = $derived(
    recipe && settings ? displayedIngredients(recipe, settings.scaling, persons, multiple) : [],
  );
  const groups = $derived(groupIngredients(ingredients));
  /** Nutrients of the shown amounts; `undefined` when no ingredient has values (M13). */
  const nutrition = $derived.by(() => {
    if (recipe === undefined) return undefined;
    const sum = recipeNutrition(ingredients, foodMap);
    const counted = ingredients.filter((i) => i.amount !== undefined).length;
    if (counted <= sum.missing.length) return undefined;
    const shown = recipe.basis.kind === 'person' ? perPortion(sum.total, persons) : sum.total;
    return { values: nutritionValues(shown), missing: sum.missing, own: sum.own };
  });
  function timeTexts(shown: Recipe): string[] {
    const entries: [string, number | undefined][] = [
      [de.recipes.timePrep, shown.prepMinutes],
      [de.recipes.timeCook, shown.cookMinutes],
      [de.recipes.timeTotal, shown.totalMinutes],
    ];
    const texts: string[] = [];
    for (const [text, count] of entries) if (count !== undefined) texts.push(fill(text, { count }));
    return texts;
  }
  const times = $derived(recipe ? timeTexts(recipe) : []);

  async function loadPlanInfo(): Promise<void> {
    const plan = await readPlanSnapshot(store);
    planInfo =
      plan === undefined
        ? undefined
        : {
            ...recipePlanInfo(
              plan.entries.map((item) => item.entry),
              id,
              today(),
            ),
            mealNames: new Map(plan.settings.meals.map((meal) => [meal.id, meal.name])),
          };
  }

  /** Recipe and settings come from the copy on the device. */
  async function load(first: boolean): Promise<void> {
    const snapshot = await readRecipeSnapshot(store);
    const found = snapshot === undefined ? undefined : recipeOf(snapshot, id);
    if (snapshot === undefined || found === undefined) {
      status = 'missing';
      return;
    }
    settings = snapshot.settings;
    seasonNames = seasonalIngredients(found.recipe, snapshot.foods, today()).map(
      (food) => food.name,
    );
    foodMap = new Map(snapshot.foods.map((food) => [food.id, food]));
    recipe = found.recipe;
    version = found.version;
    await loadPlanInfo();
    if (first) {
      persons = clampPersons(initialPersons ?? settings.householdPersons);
      if (initialMultiple !== undefined) multiple = initialMultiple;
    }
    status = 'ready';
  }

  let loaded = false;
  $effect(() => {
    track(reloadKey, id);
    untrack(() => {
      void load(!loaded);
      loaded = true;
    });
  });

  async function approve(): Promise<void> {
    if (recipe === undefined) return;
    busy = true;
    const result = await sendJson(
      'POST',
      `/api/recipes/${encodeURIComponent(id)}/approve`,
      { version },
      writeResponse,
    );
    busy = false;
    if (!result.ok) {
      message = result.status === 409 ? de.editor.conflict : de.errors.network;
      await load(false);
      return;
    }
    // A plain copy: what `$state` hands out is a Proxy, which IndexedDB cannot clone.
    const approved: Recipe = { ...$state.snapshot(recipe), status: 'approved', reviewNotes: [] };
    await changeRecipes(device, store, (s) =>
      withRecipe(s, approved, result.value.version ?? version + 1),
    );
    notify(de.review.approved, result.value.tx, { recipe: id });
    await load(false);
  }

  /** Which note is open: the one of a step, the kitchen notes, or none (N1, ADR-020). */
  let noteOpen = $state<{ step: number } | 'kitchen' | undefined>(undefined);
  /** Why the last save of a note failed; shown in the open dialog (Q8). */
  let noteMessage = $state<string | undefined>(undefined);

  /** Saves the notes of the recipe and takes the answer into the copy on the device. */
  async function saveNote(text: string): Promise<void> {
    if (recipe === undefined || noteOpen === undefined) return;
    const open = noteOpen;
    const current = $state.snapshot(recipe);
    const stepNotes =
      open === 'kitchen'
        ? (current.stepNotes ?? [])
        : withStepNote(current.stepNotes, open.step, text);
    const kitchen = open === 'kitchen' ? text.trim() : (current.kitchenNotes ?? '');
    busy = true;
    const result = await sendJson(
      'PUT',
      `/api/recipes/${encodeURIComponent(id)}/notes`,
      { version, stepNotes, kitchenNotes: kitchen === '' ? null : kitchen },
      writeResponse,
    );
    busy = false;
    if (!result.ok) {
      // The dialog stays open with the text; after a conflict the recipe is taken again for the next try.
      noteMessage = result.status === 409 ? de.editor.conflict : de.errors.network;
      if (result.status === 409) await load(false);
      return;
    }
    noteMessage = undefined;
    noteOpen = undefined;
    const saved: Recipe = {
      ...withoutNotes(current),
      ...(stepNotes.length > 0 ? { stepNotes } : {}),
      ...(kitchen !== '' ? { kitchenNotes: kitchen } : {}),
    };
    await changeRecipes(device, store, (s) =>
      withRecipe(s, saved, result.value.version ?? version + 1),
    );
    notify(de.notes.saved, result.value.tx, { recipe: id });
    await load(false);
  }

  /** „Nach dem Kochen notieren“ is open (N2); the AI is offered only when it is set up and under its budget. */
  let cookNotesOpen = $state(false);
  let aiReady = $state(false);

  async function openCookNotes(): Promise<void> {
    const status = await getJson('/api/ai/status', aiStatusResponse);
    aiReady = status.ok && status.value.enabled;
    cookNotesOpen = true;
  }

  /** The changed recipe comes from the server into the copy on the device. */
  async function cookNotesSaved(text: string, tx: number): Promise<void> {
    cookNotesOpen = false;
    const fresh = await getJson(`/api/recipes/${encodeURIComponent(id)}`, recipeResponse);
    if (fresh.ok) {
      await changeRecipes(device, store, (s) =>
        withRecipe(s, fresh.value.recipe, fresh.value.version),
      );
    }
    notify(text, tx, { recipe: id });
    await load(false);
  }

  async function remove(): Promise<void> {
    dialog?.close();
    busy = true;
    const path = `/api/recipes/${encodeURIComponent(id)}?version=${String(version)}`;
    const result = await sendJson('DELETE', path, undefined, writeResponse);
    busy = false;
    if (!result.ok) {
      message = result.status === 409 ? de.editor.conflict : de.errors.network;
      await load(false);
      return;
    }
    await changeRecipes(device, store, (s) => withoutRecipe(s, id));
    notify(de.undo.deleted, result.value.tx, { recipe: id });
    navigate('/rezepte');
  }
</script>

{#if status === 'loading'}
  <p>{de.recipes.loading}</p>
{:else if status === 'missing'}
  <p role="alert">{de.recipes.notFound}</p>
  <p><a href="/rezepte">{de.recipes.title}</a></p>
{:else if !recipe || !settings}
  <p role="alert">{de.recipes.notFound}</p>
{:else}
  <article aria-labelledby="recipe-title">
    <h2 id="recipe-title">{recipe.title}</h2>
    <p class="cook-now">
      <a
        use:tip={de.tips.recipes.cook}
        class="button primary"
        href={cookRecipePath(recipe.id, recipe.basis.kind === 'fixed' ? { multiple } : { persons })}
      >
        <Pan />{de.cook.now}
      </a>
      <button
        use:tip={de.tips.recipes.addToPlan}
        type="button"
        disabled={offline}
        onclick={async () => {
          planning = ((await readRecipeSnapshot(store))?.recipes ?? []).map((e) => e.recipe);
        }}><Calendar />{de.plan.addToPlan}</button
      >
    </p>
    {#if planInfo !== undefined}
      <p class="plan-info">
        {#if planInfo.upcoming.length > 0}
          {de.recipes.planInfo.inPlan}
          {#each planInfo.upcoming.slice(0, 3) as entry, index (entry.id)}
            {#if index > 0}
              ·
            {/if}<a href={routePath({ name: 'plan', day: entry.date })}
              >{planDayLabel(entry.date, planInfo.mealNames.get(entry.mealId) ?? '')}</a
            >
          {/each}
          {#if planInfo.upcoming.length > 3}
            {fill(de.recipes.planInfo.more, { count: planInfo.upcoming.length - 3 })}
          {/if}
        {:else}
          {de.recipes.planInfo.notPlanned}
        {/if}
        {#if planInfo.lastCooked !== undefined}
          · {fill(de.recipes.planInfo.lastCooked, { date: cookedDateLabel(planInfo.lastCooked) })}
        {/if}
      </p>
    {/if}
    {#if offline}<p class="message" role="status">{de.plan.needOnline}</p>{/if}
    {#if seasonNames.length > 0 || recipe.status === 'approved'}
      <p class="badges">
        {#if seasonNames.length > 0}
          <Badge tone="good" text={fill(de.season.badgeWith, { names: seasonNames.join(', ') })} />
        {/if}
        {#if recipe.status === 'approved'}<Badge tone="good" text={de.review.approvedBadge} />{/if}
      </p>
    {/if}
    {#if times.length > 0}
      <p class="meta">
        {times.join(' · ')}
      </p>
    {/if}
    {#if recipe.tags.length > 0}
      <ul class="tags">
        {#each recipe.tags as tag (tag)}<li>{tag}</li>{/each}
      </ul>
    {/if}

    {#if offline}<p class="message" role="status">{de.offline.readOnly}</p>{/if}
    {#if message}<p class="message" role="alert">{message}</p>{/if}

    {#if recipe.status === 'review'}
      <ReviewBox notes={recipe.reviewNotes} busy={busy || offline} onApprove={approve} />
    {/if}

    <section aria-labelledby="ingredients-title">
      <h3 id="ingredients-title">{de.recipes.ingredients}</h3>
      <div class="scale">
        {#if recipe.basis.kind === 'person'}
          <button
            use:tip={de.tips.recipes.fewerPersons}
            class="secondary icon-button"
            type="button"
            aria-label={de.recipes.fewer}
            disabled={persons <= MIN_PERSONS}
            onclick={() => (persons = clampPersons(persons - 1))}><Minus /></button
          >
          <span class="amount" aria-live="polite">
            {persons === 1
              ? de.recipes.forOnePerson
              : fill(de.recipes.forPersons, { count: persons })}
          </span>
          <button
            use:tip={de.tips.recipes.morePersons}
            class="secondary icon-button"
            type="button"
            aria-label={de.recipes.more}
            disabled={persons >= MAX_PERSONS}
            onclick={() => (persons = clampPersons(persons + 1))}><Plus /></button
          >
        {:else}
          <span
            >{fill(de.recipes.fixed, {
              amount: formatAmount(recipe.basis.amount),
              unit: recipe.basis.unit,
            })}</span
          >
          <button
            use:tip={de.tips.recipes.fewerMultiple}
            class="secondary icon-button"
            type="button"
            aria-label={de.recipes.fewer}
            disabled={multiple <= MULTIPLES[0]}
            onclick={() => (multiple = stepMultiple(multiple, -1))}><Minus /></button
          >
          <span class="amount" aria-live="polite">
            {fill(de.recipes.times, { factor: formatAmount(multiple) })}
          </span>
          <button
            use:tip={de.tips.recipes.moreMultiple}
            class="secondary icon-button"
            type="button"
            aria-label={de.recipes.more}
            disabled={multiple >= (MULTIPLES.at(-1) ?? 4)}
            onclick={() => (multiple = stepMultiple(multiple, 1))}><Plus /></button
          >
        {/if}
      </div>
      {#if recipe.basis.kind === 'person' && persons > settings.scaling.linearUpTo}
        <p class="hint">{de.recipes.scalingHint}</p>
      {/if}
      {#if recipe.sourceServings !== undefined}
        <p class="hint">{fill(de.recipes.original, { count: recipe.sourceServings })}</p>
      {/if}

      {#each groups as group, index (index)}
        {#if group.name}<h4>{group.name}</h4>{/if}
        <ul class="ingredients">
          {#each group.items as ingredient, line (line)}
            <li>{formatIngredientLine(ingredient)}</li>
          {/each}
        </ul>
      {/each}
      {#if nutrition !== undefined}
        <p class="nutrition">
          {fill(
            recipe.basis.kind === 'person'
              ? de.recipes.nutritionPortion
              : de.recipes.nutritionWhole,
            nutrition.values,
          )}
        </p>
        {#if nutrition.missing.length > 0}
          <p class="hint">
            {fill(de.recipes.nutritionMissing, { list: nutrition.missing.join(', ') })}
          </p>
        {/if}
        <p class="hint small">{de.recipes.nutritionSource}</p>
        {#if nutrition.own}<p class="hint small">{de.recipes.nutritionOwn}</p>{/if}
      {/if}
    </section>

    <RecipeRatings recipeId={recipe.id} {offline} {notify} weights={settings.planWeights} />

    {#if recipe.steps.length > 0}
      <section aria-labelledby="steps-title">
        <h3 id="steps-title">{de.recipes.steps}</h3>
        <ol class="steps">
          {#each recipe.steps as step, index (index)}
            <li>
              {step}
              {#if noteOf(recipe.stepNotes, index) !== undefined}
                <p class="step-note"><em>{noteOf(recipe.stepNotes, index)}</em></p>
              {/if}
              <button
                use:tip={de.tips.recipes.stepNote}
                class="secondary note-button"
                type="button"
                disabled={offline}
                aria-label={`${de.notes.stepAdd} ${String(index + 1)}`}
                onclick={() => (noteOpen = { step: index })}><Pencil />{de.notes.step}</button
              >
            </li>
          {/each}
        </ol>
      </section>
    {/if}

    <p class="cook-notes">
      <button
        use:tip={de.tips.recipes.cookNotes}
        class="secondary"
        type="button"
        disabled={offline}
        onclick={openCookNotes}><Pencil />{de.cookNotes.button}</button
      >
    </p>
    {#if cookNotesOpen && !offline}
      <CookNotesSheet
        recipeId={recipe.id}
        {version}
        {aiReady}
        {settings}
        onSaved={cookNotesSaved}
        onClose={() => (cookNotesOpen = false)}
      />
    {/if}

    <section aria-labelledby="kitchen-title">
      <h3 id="kitchen-title">{de.notes.kitchen}</h3>
      {#if recipe.kitchenNotes}
        <p class="notes">{recipe.kitchenNotes}</p>
      {:else}
        <p class="hint">{de.notes.kitchenEmpty}</p>
      {/if}
      <button
        use:tip={de.tips.recipes.kitchenNote}
        class="secondary"
        type="button"
        disabled={offline}
        onclick={() => (noteOpen = 'kitchen')}><Pencil />{de.notes.edit}</button
      >
    </section>

    {#if recipe.notes}
      <section aria-labelledby="notes-title">
        <h3 id="notes-title">{de.recipes.notes}</h3>
        <p class="notes">{recipe.notes}</p>
      </section>
    {/if}

    {#if recipe.source.url}
      <p>
        {de.recipes.source}:
        <a href={recipe.source.url} target="_blank" rel="noopener noreferrer">{recipe.source.url}</a
        >
      </p>
    {/if}

    <div class="button-row actions">
      {#if offline}
        <button use:tip={de.tips.recipes.edit} class="secondary" type="button" disabled
          ><Pencil />{de.recipes.edit}</button
        >
      {:else}
        <a use:tip={de.tips.recipes.edit} class="button" href={`/rezepte/${recipe.id}/bearbeiten`}
          ><Pencil />{de.recipes.edit}</a
        >
      {/if}
      <button
        use:tip={de.tips.recipes.delete}
        type="button"
        class="danger"
        onclick={() => dialog?.showModal()}
        disabled={busy || offline}
        ><Trash />
        {de.recipes.delete}
      </button>
    </div>
  </article>

  {#if planning !== undefined}
    <PlanEntryEditor
      entry={undefined}
      date={today()}
      mealId={mealAt(settings.meals, clockTime(new Date()))}
      {settings}
      recipes={planning}
      {device}
      {store}
      {offline}
      {notify}
      {onPull}
      fixedRecipeId={recipe.id}
      persons={recipe.basis.kind === 'person' ? persons : settings.householdPersons}
      multiple={recipe.basis.kind === 'fixed' ? multiple : undefined}
      onClose={() => {
        planning = undefined;
        void loadPlanInfo();
      }}
    />
  {/if}

  {#if noteOpen !== undefined}
    <NoteDialog
      title={noteOpen === 'kitchen' ? de.notes.kitchen : de.notes.stepAdd}
      initial={noteOpen === 'kitchen'
        ? (recipe.kitchenNotes ?? '')
        : (noteOf(recipe.stepNotes, noteOpen.step) ?? '')}
      max={noteOpen === 'kitchen' ? KITCHEN_NOTES_MAX : 2000}
      {busy}
      message={noteMessage}
      onSave={saveNote}
      onClose={() => {
        noteOpen = undefined;
        noteMessage = undefined;
      }}
    />
  {/if}

  <dialog bind:this={dialog} aria-labelledby="delete-title">
    <p id="delete-title">{fill(de.recipes.deleteConfirm, { title: recipe.title })}</p>
    <div class="button-row actions">
      <button use:tip={de.tips.recipes.deleteYes} type="button" class="danger" onclick={remove}
        ><Trash />{de.recipes.deleteYes}</button
      >
      <button
        use:tip={de.tips.common.closeKeep}
        class="secondary"
        type="button"
        onclick={() => dialog?.close()}><Close />{de.recipes.deleteNo}</button
      >
    </div>
  </dialog>
{/if}

<style>
  h2 {
    margin-bottom: 0.25rem;
  }
  .cook-now {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: var(--space-2) 0;
  }
  .plan-info {
    margin: 0 0 var(--space-2);
    color: var(--muted);
  }
  .meta,
  .nutrition {
    margin: 0.75rem 0 0.25rem;
  }
  .small {
    font-size: 0.8rem;
  }
  .hint {
    color: var(--muted);
    font-size: 0.9rem;
    margin: 0.25rem 0;
  }
  .badges {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin: 0.25rem 0;
  }
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin: 0.5rem 0;
    padding: 0;
    list-style: none;
  }
  .tags li {
    padding: 0 0.6rem;
    border: 1px solid var(--border);
    border-radius: 999px;
    font-size: 0.9rem;
  }
  .scale {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .scale .amount {
    min-width: 8rem;
    text-align: center;
    font-weight: 600;
  }
  .scale button {
    font-size: 1.3rem;
    padding: 0;
  }
  h4 {
    margin: 1rem 0 0.25rem;
    font-size: 1rem;
  }
  .ingredients {
    margin: 0.5rem 0;
    padding-left: 1.25rem;
  }
  .steps li {
    margin-bottom: 0.75rem;
  }
  .notes {
    white-space: pre-line;
  }
  .step-note {
    margin: var(--space-1) 0;
    color: var(--muted);
    white-space: pre-line;
  }
  .note-button {
    gap: 0.25rem;
  }
  .actions {
    margin-top: 1.5rem;
  }
  dialog {
    max-width: min(26rem, calc(100vw - 2rem));
  }
</style>
