<!-- Dialog for one plan entry: recipe from the device or free text, „Vorschläge“ for the recipe (M3), persons, multiple for a fixed basis, day and meal, time, minutes and who eats (M1); save, delete, „Jetzt kochen“, „Gekocht“, „Gekocht zurücknehmen“, „Umplanen“ (M5), undo; with a fixed recipe from the recipe view „In den Plan“ (U3); „Als Datei“ downloads the entry as .ics (T2); only with connection (ARCHITECTURE.md §8, ADR-011, ADR-017, ADR-018). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Close from '../icons/Close.svelte';
  import Trash from '../icons/Trash.svelte';
  import Swap from '../icons/Swap.svelte';
  import Undo from '../icons/Undo.svelte';
  import Check from '../icons/Check.svelte';
  import Sparkle from '../icons/Sparkle.svelte';
  import Download from '../icons/Download.svelte';
  import { exportItemUrl } from '../calendar-export.ts';
  import { onMount } from 'svelte';
  import type { PlanEntryEntry } from '../../domain/contract/plan.ts';
  import {
    conflictResponse,
    invalidResponse,
    writeResponse,
  } from '../../domain/contract/recipes.ts';
  import type { Recipe, Settings } from '../../domain/model/schema.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import { cookedResponse } from '../../domain/contract/cooking.ts';
  import type { Suggestion } from '../../domain/contract/suggest.ts';
  import { listPeopleResponse, type PersonView } from '../../domain/contract/accounts.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import CookedDialog from '../components/CookedDialog.svelte';
  import { isReady, toCook } from '../../domain/model/prepared.ts';
  import type { CookMode } from '../cooked-form.ts';
  import Pan from '../icons/Pan.svelte';
  import PlanPeople from '../components/PlanPeople.svelte';
  import ReplanSheet from '../components/ReplanSheet.svelte';
  import SuggestionList from '../components/SuggestionList.svelte';
  import { entryDefaults, mealAt } from '../../domain/model/meal-time.ts';
  import { clockTime } from '../cook-view.ts';
  import { today } from '../clock.ts';
  import { de, fill } from '../i18n/de.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import type { DeviceState } from '../offline/device.ts';
  import { withoutPlanEntry, withPlanEntry } from '../offline/plan-area.ts';
  import { changePlan, planEntryFromDraft } from '../offline/plan-local.ts';
  import type { PullResult } from '../offline/sync.ts';
  import {
    dayLabel,
    findRecipe,
    fromPlanForm,
    isFixed,
    toPlanForm,
    type PlanField,
    type PlanForm,
  } from '../plan-form.ts';

  let {
    entry,
    date,
    mealId,
    settings,
    recipes,
    device,
    store,
    offline,
    notify,
    onPull,
    onClose,
    fixedRecipeId,
    persons,
    multiple,
    takeAway,
    openSuggestions,
  }: {
    entry: PlanEntryEntry | undefined;
    date: string;
    mealId: string;
    settings: Settings;
    recipes: Recipe[];
    device: DeviceState;
    store: LocalStore;
    offline: boolean;
    notify: Notify;
    onPull: (area: SyncArea) => Promise<PullResult>;
    onClose: () => void | Promise<void>;
    /** „In den Plan“ from the recipe view: a new entry for this recipe, day and meal to choose (U3). */
    fixedRecipeId?: string;
    /** Persons or multiple of the recipe view for a new entry. */
    persons?: number;
    multiple?: number | undefined;
    /** A new entry taken along (T4), from „Gericht dafür planen“. */
    takeAway?: boolean;
    /** Opens „Vorschläge“ at once (T4). */
    openSuggestions?: boolean;
  } = $props();

  let dialog = $state<HTMLDialogElement | undefined>(undefined);
  let title = $state<HTMLHeadingElement | undefined>(undefined);
  // The dialog edits a copy; the props only seed it.
  let form = $state<PlanForm>(seed());
  /** A meal picked by hand stays when the day changes. */
  let mealPicked = false;
  // svelte-ignore state_referenced_locally
  const fixed =
    fixedRecipeId === undefined ? undefined : recipes.find((r) => r.id === fixedRecipeId);

  function seed(): PlanForm {
    const meal = settings.meals.find((m) => m.id === mealId);
    const seeded = toPlanForm(entry?.entry, recipes, {
      date,
      mealId,
      persons: persons ?? settings.householdPersons,
      meal,
    });
    if (takeAway === true) seeded.takeAway = true;
    if (fixedRecipeId === undefined) return seeded;
    const recipe = recipes.find((r) => r.id === fixedRecipeId);
    return {
      ...seeded,
      recipe: recipe?.title ?? '',
      ...(multiple === undefined ? {} : { multiple: String(multiple).replace('.', ',') }),
    };
  }

  /** Today the meal one cooks for now, another day the first planned one (U3). */
  function mealFor(day: string): string {
    if (day === today()) return mealAt(settings.meals, clockTime(new Date()));
    return (settings.meals.find((meal) => meal.planned) ?? settings.meals[0])?.id ?? mealId;
  }

  function dayChanged(): void {
    if (fixed === undefined || mealPicked) return;
    form.mealId = mealFor(form.date);
    const meal = settings.meals.find((m) => m.id === form.mealId);
    const times = meal === undefined ? {} : entryDefaults(meal);
    form.time = times.time ?? '';
    form.minutes = times.minutes === undefined ? '' : String(times.minutes);
  }
  /** The names come from the server; without connection the editor shows only the number. */
  let people = $state<PersonView[] | undefined>(undefined);
  let unknownPerson = $state(false);
  let errors = $state<Partial<Record<PlanField, string>>>({});
  let busy = $state(false);
  /** The open „Gekocht“ dialog: eaten, or prepared (J5). */
  let cooking = $state<CookMode | undefined>(undefined);
  // svelte-ignore state_referenced_locally
  let suggesting = $state(openSuggestions === true);
  let replanning = $state(false);
  /** „Umplanen“ (M5): a stored entry from today on that is not cooked. */
  const replannable = $derived(
    entry !== undefined && toCook(entry.entry) && entry.entry.date >= today(),
  );

  /** A tapped suggestion goes into the field „Rezept“; saving stays as usual (M3). */
  function pick(suggestion: Suggestion): void {
    form.recipe = suggestion.title;
    errors = {};
    suggesting = false;
  }

  const chosen = $derived(findRecipe(recipes, form.recipe));
  const locked = $derived(offline || busy);

  onMount(() => {
    dialog?.showModal();
    // showModal() would focus the recipe field and open list and keyboard (U18).
    title?.focus();
    if (!offline) void loadPeople();
  });

  async function loadPeople(): Promise<void> {
    const result = await getJson('/api/people', listPeopleResponse);
    if (!result.ok) return;
    people = result.value.people;
    const known = new Set(people.map((person) => person.id));
    // A person removed since stays unseen in the list; drop it and say so.
    if (form.personIds?.some((id) => !known.has(id))) {
      form.personIds = form.personIds.filter((id) => known.has(id));
      unknownPerson = true;
    }
  }

  async function close(): Promise<void> {
    dialog?.close();
    await onClose();
  }

  async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const built = fromPlanForm(form, recipes, entry?.entry.recipeId);
    if (!built.ok) {
      errors = built.errors;
      return;
    }
    errors = {};
    busy = true;
    const result =
      entry === undefined
        ? await sendJson('POST', '/api/plan', { entry: built.draft }, writeResponse)
        : await sendJson(
            'PUT',
            `/api/plan/${encodeURIComponent(entry.entry.id)}`,
            { entry: built.draft, version: entry.version },
            writeResponse,
          );
    busy = false;
    if (!result.ok) {
      await failed(result.status, result.body);
      return;
    }
    const target = entry?.entry.id ?? result.value.id;
    const cooked = entry?.entry.cooked ?? false;
    const drawn =
      target === undefined ? undefined : planEntryFromDraft(built.draft, target, cooked);
    // The draft does not carry „Vorgekocht“; the server keeps it, so the copy keeps it too (J5).
    const prepared = entry?.entry.prepared;
    const saved = drawn !== undefined && prepared !== undefined ? { ...drawn, prepared } : drawn;
    const version = result.value.version;
    // Without a plan on the device (the phone that only cooks) the new entry comes with the whole plan.
    if (saved !== undefined && version !== undefined && device.areas.plan !== undefined) {
      await changePlan(device, store, (s) => withPlanEntry(s, saved, version));
    } else {
      await onPull('plan');
    }
    if (fixed === undefined) notify(de.undo.saved, result.value.tx, 'plan');
    else {
      const meal = settings.meals.find((m) => m.id === form.mealId)?.name ?? form.mealId;
      notify(
        fill(de.plan.added, { tag: dayLabel(form.date), mahlzeit: meal }),
        result.value.tx,
        'plan',
        { text: de.plan.toPlan, href: `/plan?tag=${form.date}` },
      );
    }
    await close();
  }

  async function remove(): Promise<void> {
    if (entry === undefined) return;
    const { id } = entry.entry;
    busy = true;
    const path = `/api/plan/${encodeURIComponent(id)}?version=${String(entry.version)}`;
    const result = await sendJson('DELETE', path, undefined, writeResponse);
    busy = false;
    if (!result.ok) {
      await failed(result.status, result.body);
      return;
    }
    await changePlan(device, store, (s) => withoutPlanEntry(s, id));
    notify(de.plan.deleted, result.value.tx, 'plan');
    await close();
  }

  /** „Gegessen“ at a prepared dish: takes only its portions from the pantry, no dialog (J5). */
  async function eat(): Promise<void> {
    if (entry === undefined) return;
    busy = true;
    const path = `/api/plan/${encodeURIComponent(entry.entry.id)}/cooked`;
    const body = { version: entry.version, takes: [] };
    const result = await sendJson('POST', path, body, cookedResponse);
    busy = false;
    if (!result.ok) {
      if (result.status === 409) {
        await onPull('plan');
        notify(de.cook.already, null);
        await close();
      } else await failed(result.status, result.body);
      return;
    }
    notify(de.cook.done, result.value.tx, 'plan-pantry');
    await onPull('plan');
    await onPull('pantry');
    await close();
  }

  /** „Vorgekocht zurücknehmen“: the server books the takes back and removes the dish; a conflict means it is not prepared (any more) (J5). */
  async function unprepare(): Promise<void> {
    if (entry === undefined) return;
    busy = true;
    const path = `/api/plan/${encodeURIComponent(entry.entry.id)}/unprepared`;
    const result = await sendJson('POST', path, { version: entry.version }, cookedResponse);
    busy = false;
    if (!result.ok) {
      if (result.status === 409) {
        await onPull('plan');
        notify(de.cook.notCooked, null);
        await close();
      } else await failed(result.status, result.body);
      return;
    }
    notify(de.cook.preparedUndone, result.value.tx, 'plan-pantry');
    await onPull('plan');
    await onPull('pantry');
    await close();
  }

  /** „Gekocht zurücknehmen“: the server books the takes back; a conflict means it is not cooked (any more). */
  async function uncook(): Promise<void> {
    if (entry === undefined) return;
    busy = true;
    const path = `/api/plan/${encodeURIComponent(entry.entry.id)}/uncooked`;
    const result = await sendJson('POST', path, { version: entry.version }, cookedResponse);
    busy = false;
    if (!result.ok) {
      if (result.status === 409) {
        await onPull('plan');
        notify(de.cook.notCooked, null);
        await close();
      } else await failed(result.status, result.body);
      return;
    }
    notify(de.cook.undone, result.value.tx, 'plan-pantry');
    await onPull('plan');
    await onPull('pantry');
    await close();
  }

  /** 422 names the field; after a conflict or a missing entry the copy is outdated: take the plan again. */
  async function failed(status: number, body: unknown): Promise<void> {
    const invalid = invalidResponse.safeParse(body);
    if (status === 422 && invalid.success) {
      const paths = invalid.data.findings.map((f) => f.path);
      if (paths.includes('recipeId')) errors = { recipe: de.plan.unknownRecipe };
      else if (paths.some((path) => path.startsWith('personIds'))) {
        errors = { people: de.plan.unknownPerson };
        if (people !== undefined) void loadPeople();
      } else errors = { general: de.errors.network };
    } else if (status === 409 && conflictResponse.safeParse(body).success) {
      await onPull('plan');
      notify(de.editor.changedElsewhere, null);
      await close();
    } else if (status === 404) {
      await onPull('plan');
      notify(de.plan.notFound, null);
      await close();
    } else {
      errors = { general: de.errors.network };
    }
  }

  const describedBy = (field: PlanField): string | undefined =>
    errors[field] ? `plan-error-${field}` : undefined;
</script>

{#snippet fieldError(field: PlanField)}
  {#if errors[field]}<span class="error" id={`plan-error-${field}`}>{errors[field]}</span>{/if}
{/snippet}

<dialog
  bind:this={dialog}
  aria-labelledby="plan-editor-title"
  oncancel={(event) => {
    event.preventDefault();
    void close();
  }}
>
  <h2 id="plan-editor-title" tabindex="-1" bind:this={title}>
    {fixed !== undefined ? de.plan.addToPlan : entry === undefined ? de.plan.add : de.plan.edit}
  </h2>
  {#if offline}<p class="message" role="status">{de.plan.needOnline}</p>{/if}
  <form onsubmit={save} novalidate>
    {#if fixed !== undefined}
      <p class="fixed"><span class="caption">{de.plan.field.recipe}</span> {fixed.title}</p>
    {:else}<label>
        {de.plan.field.recipe}
        <input
          bind:value={form.recipe}
          name="recipe"
          type="search"
          list="plan-recipes"
          autocomplete="off"
          aria-invalid={errors.recipe ? 'true' : undefined}
          aria-describedby={describedBy('recipe')}
        />
        <datalist id="plan-recipes">
          {#each recipes as recipe (recipe.id)}<option value={recipe.title}></option>{/each}
        </datalist>
        {@render fieldError('recipe')}
      </label>

      <div class="suggest">
        <button
          use:tip={de.tips.plan.suggestions}
          type="button"
          class="secondary"
          disabled={locked}
          aria-expanded={suggesting}
          onclick={() => (suggesting = !suggesting)}
          ><Sparkle />
          {de.suggest.button}
        </button>
        {#if offline}<span class="hint">{de.suggest.offline}</span>{/if}
      </div>
      {#if suggesting && !offline}
        <SuggestionList {form} entryId={entry?.entry.id} onPick={pick} />
      {/if}

      <label>
        {de.plan.field.text}
        <input bind:value={form.text} name="text" autocomplete="off" maxlength="200" />
      </label>{/if}

    <div class="pair">
      <label>
        {de.plan.field.persons}
        <input
          bind:value={form.persons}
          name="persons"
          inputmode="numeric"
          autocomplete="off"
          aria-invalid={errors.persons ? 'true' : undefined}
          aria-describedby={describedBy('persons')}
        />
        {@render fieldError('persons')}
      </label>
      {#if isFixed(chosen)}
        <label>
          {de.plan.field.multiple}
          <input
            bind:value={form.multiple}
            name="multiple"
            inputmode="decimal"
            autocomplete="off"
            placeholder="1"
            aria-invalid={errors.multiple ? 'true' : undefined}
            aria-describedby={describedBy('multiple')}
          />
          {@render fieldError('multiple')}
        </label>
      {/if}
    </div>

    <div class="pair">
      <label>
        {de.plan.field.day}
        <input bind:value={form.date} name="date" type="date" required onchange={dayChanged} />
      </label>
      <label>
        {de.plan.field.meal}
        <select
          bind:value={form.mealId}
          name="meal"
          onchange={() => {
            mealPicked = true;
          }}
        >
          {#each settings.meals as meal (meal.id)}
            <option value={meal.id}>{meal.name}</option>
          {/each}
        </select>
      </label>
    </div>

    <div class="pair">
      <label>
        {de.plan.field.time}
        <input
          bind:value={form.time}
          name="time"
          type="time"
          aria-invalid={errors.time ? 'true' : undefined}
          aria-describedby={describedBy('time')}
        />
        {@render fieldError('time')}
      </label>
      <label>
        {de.plan.field.minutes}
        <input
          bind:value={form.minutes}
          name="minutes"
          inputmode="numeric"
          autocomplete="off"
          aria-invalid={errors.minutes ? 'true' : undefined}
          aria-describedby={describedBy('minutes')}
        />
        {@render fieldError('minutes')}
      </label>
    </div>

    <label class="check">
      <input type="checkbox" bind:checked={form.takeAway} name="takeAway" disabled={locked} />
      {de.plan.field.takeAway}
    </label>
    <span class="hint">{de.plan.field.takeAwayHint}</span>

    <PlanPeople
      {people}
      bind:personIds={form.personIds}
      {locked}
      unknown={unknownPerson}
      error={errors.people}
    />

    {@render fieldError('general')}

    <div class="button-row">
      <button use:tip={de.tips.common.save} type="submit" class="primary" disabled={locked}
        ><Check />{de.plan.save}</button
      >
      {#if entry !== undefined && entry.entry.recipeId !== undefined && toCook(entry.entry)}
        <a
          use:tip={de.tips.plan.cookEntry}
          class="button"
          href={`/kochen/eintrag/${encodeURIComponent(entry.entry.id)}`}
        >
          <Pan />{de.cook.now}
        </a>
        <button
          use:tip={de.tips.plan.markCooked}
          class="secondary"
          type="button"
          disabled={locked}
          onclick={() => (cooking = 'eaten')}
          ><Check />
          {de.plan.cooked}
        </button>
        <button
          use:tip={de.tips.plan.prepare}
          class="secondary"
          type="button"
          disabled={locked}
          onclick={() => (cooking = 'prepared')}
          ><Pan />
          {de.plan.prepare}
        </button>
      {:else if entry !== undefined && isReady(entry.entry)}
        <button
          use:tip={de.tips.plan.eaten}
          class="secondary"
          type="button"
          disabled={locked}
          onclick={eat}
          ><Check />
          {de.plan.eaten}
        </button>
        <button
          use:tip={de.tips.plan.unprepare}
          class="secondary"
          type="button"
          disabled={locked}
          onclick={unprepare}
          ><Undo />
          {de.plan.unprepare}
        </button>
      {:else if entry !== undefined && entry.entry.cooked}
        <button
          use:tip={de.tips.plan.uncook}
          class="secondary"
          type="button"
          disabled={locked}
          onclick={uncook}
          ><Undo />
          {de.plan.uncook}
        </button>
      {/if}
      {#if replannable}
        <button
          use:tip={de.tips.plan.replan}
          type="button"
          class="secondary"
          disabled={locked}
          onclick={() => (replanning = true)}
          ><Swap />
          {de.replan.button}
        </button>
      {/if}
      {#if entry !== undefined}
        <button
          use:tip={de.tips.plan.deleteEntry}
          type="button"
          class="danger"
          disabled={locked}
          onclick={remove}
          ><Trash />
          {de.plan.delete}
        </button>
      {/if}
      {#if entry !== undefined && !offline}
        <a
          use:tip={de.tips.plan.exportItem}
          class="button secondary"
          href={exportItemUrl(`meal-${entry.entry.id}`, {
            details: 'ingredients',
            cookAlarm: true,
          })}
          download><Download />{de.calendar.export}</a
        >
      {/if}
      <button use:tip={de.tips.common.cancel} class="secondary" type="button" onclick={close}
        ><Close />{de.plan.cancel}</button
      >
    </div>
  </form>
</dialog>

{#if replanning && entry !== undefined}
  <ReplanSheet
    {entry}
    {settings}
    {recipes}
    {offline}
    {notify}
    {onPull}
    onClose={() => {
      replanning = false;
    }}
    onDone={close}
  />
{/if}

{#if cooking !== undefined && entry !== undefined}
  <CookedDialog
    source={{ kind: 'entry', entryId: entry.entry.id }}
    mode={cooking}
    {settings}
    {store}
    {notify}
    {onPull}
    onDone={close}
    onCancel={() => {
      cooking = undefined;
    }}
  />
{/if}

<style>
  dialog {
    width: min(28rem, calc(100vw - 2rem));
  }
  h2 {
    margin-top: 0;
  }
  h2:focus {
    outline: none;
  }
  form {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .fixed {
    margin: 0;
    font-weight: 600;
  }
  .caption {
    display: block;
    font-weight: 400;
  }
  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1rem;
  }
  .error,
  .message {
    color: var(--danger);
    font-weight: 600;
  }
  .suggest {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .hint {
    color: var(--muted);
  }
  label.check {
    flex-direction: row;
    align-items: center;
    gap: var(--space-2);
  }
</style>
