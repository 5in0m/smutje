<!-- Creates or edits a recipe: ingredients line by line, per person or fixed amount, findings at the field, foods per ingredient; asks before unsaved changes are lost (ARCHITECTURE.md §7, §8, ADR-010, ADR-031, ADR-070). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import LoadFailed from '../components/LoadFailed.svelte';
  import Close from '../icons/Close.svelte';
  import Check from '../icons/Check.svelte';
  import Sync from '../icons/Sync.svelte';
  import { recipeFoods } from '../../domain/foods/household.ts';
  import { untrack } from 'svelte';
  import { aiStatusResponse } from '../../domain/contract/ai.ts';
  import {
    conflictResponse,
    invalidResponse,
    writeResponse,
  } from '../../domain/contract/recipes.ts';
  import { parseIngredientLines } from '../../domain/ingredients/parse-line.ts';
  import type { Recipe } from '../../domain/model/schema.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import IngredientPreview from '../components/IngredientPreview.svelte';
  import { askLeave, isDirty, setLeaveGuard } from '../leave-guard.ts';
  import RecipeFoods from '../components/RecipeFoods.svelte';
  import { de, fill } from '../i18n/de.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import type { DeviceState } from '../offline/device.ts';
  import { recipeOf, withRecipe } from '../offline/recipes-area.ts';
  import {
    changeRecipes,
    getRecipeFromServer,
    readRecipeSnapshot,
    recipeFromDraft,
    refreshRecipe,
  } from '../offline/recipes-local.ts';
  import {
    findingsByField,
    fromForm,
    previewFoods,
    toForm,
    type FormField,
    type RecipeForm,
  } from '../recipe-form.ts';

  let {
    id,
    changedElsewhere,
    notify,
    navigate,
    device,
    store,
    offline,
  }: {
    id: string | undefined;
    changedElsewhere: boolean;
    notify: Notify;
    navigate: (path: string) => void;
    device: DeviceState;
    store: LocalStore;
    offline: boolean;
  } = $props();

  let base = $state<Recipe | undefined>(undefined);
  let version = $state(0);
  let form = $state<RecipeForm | undefined>(undefined);
  let status = $state<'loading' | 'ready' | 'missing'>('loading');
  let errors = $state<Partial<Record<FormField, string>>>({});
  let conflict = $state(false);
  let busy = $state(false);
  /** Foods from the snapshot of the recipes (trap "Lebensmittel: Vorgabe und Wahrheit"). */
  let foods = $state<{ id: string; name: string }[]>([]);
  /** Normalized ingredient name → food chosen here. */
  let choices = $state<Record<string, string>>({});
  let ignored = $state<string[]>([]);
  let aiReady = $state(false);

  /** The form as loaded or last saved; typed changes differ from it (ADR-070). */
  let saved = $state<unknown>(undefined);
  const dirty = $derived(
    form !== undefined &&
      isDirty(saved, { form: $state.snapshot(form), choices: $state.snapshot(choices) }),
  );

  $effect(() => {
    setLeaveGuard(dirty ? askLeave : undefined);
  });
  $effect(() => () => {
    setLeaveGuard(undefined);
  });

  const markSaved = (): void => {
    saved = { form: $state.snapshot(form), choices: $state.snapshot(choices) };
  };

  const choiceMap = $derived(new Map(Object.entries(choices)));
  const ignoredSet = $derived(new Set(ignored));
  const foodLines = $derived(
    form === undefined
      ? []
      : previewFoods(parseIngredientLines(form.ingredients), base, foods, choiceMap, ignoredSet),
  );

  /** Recipe and settings come from the copy on the device. */
  /** Counts the reads; a failed read shows the hint instead of „Lädt …“ forever (X5). */
  let loadRun = 0;
  let loadFailed = $state(false);

  async function load(): Promise<void> {
    const run = ++loadRun;
    loadFailed = false;
    try {
      await loadOnce();
    } catch {
      if (run === loadRun) loadFailed = true;
    }
  }

  async function loadOnce(): Promise<void> {
    status = 'loading';
    conflict = false;
    errors = {};
    const snapshot = await readRecipeSnapshot(store);
    const found = snapshot === undefined || id === undefined ? undefined : recipeOf(snapshot, id);
    if (snapshot === undefined || (id !== undefined && found === undefined)) {
      status = 'missing';
      return;
    }
    base = found?.recipe;
    version = found?.version ?? 0;
    form = toForm(base, snapshot.settings.householdPersons);
    foods = recipeFoods(snapshot.foods)
      .map((food) => ({ id: food.id, name: food.name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'de'));
    ignored = snapshot.settings.ignoredTerms ?? [];
    choices = {};
    markSaved();
    status = 'ready';
  }

  $effect(() => {
    untrack(() => void load());
  });

  $effect(() => {
    if (offline) return;
    untrack(() => {
      void getJson('/api/ai/status', aiStatusResponse).then((result) => {
        if (result.ok) aiReady = result.value.enabled;
      });
    });
  });

  function created(key: string, food: { id: string; name: string }, tx: number): void {
    foods = [...foods, food].sort((a, b) => a.name.localeCompare(b.name, 'de'));
    choices = { ...choices, [key]: food.id };
    notify(fill(de.foods.created, { name: food.name }), tx);
  }

  /**
   * The server matches foods on save, so the device takes the recipe from the server; without an
   * answer the sent recipe with the new version stands in until the next sync (F4).
   */
  async function keepOnDevice(
    target: string,
    draft: Record<string, unknown>,
    newVersion: number | undefined,
  ): Promise<void> {
    const answer = await getRecipeFromServer(target);
    if (answer.ok) {
      await changeRecipes(device, store, (s) =>
        withRecipe(s, answer.value.recipe, answer.value.version),
      );
      return;
    }
    const saved = recipeFromDraft(draft, target, base?.status ?? 'approved');
    if (saved === undefined || newVersion === undefined) {
      await refreshRecipe(device, store, target, getRecipeFromServer);
      return;
    }
    await changeRecipes(device, store, (s) => withRecipe(s, saved, newVersion));
  }

  /** After a conflict the copy on the device is outdated: take this recipe from the server first. */
  async function reloadFromServer(): Promise<void> {
    if (dirty && !(await askLeave())) return;
    if (id !== undefined) await refreshRecipe(device, store, id, getRecipeFromServer);
    await load();
  }

  const back = (): string => (id === undefined ? '/rezepte' : `/rezepte/${id}`);

  async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (form === undefined) return;
    const built = fromForm(form, base, choiceMap, foods);
    if (!built.ok) {
      errors = findingsByField(built.findings);
      return;
    }
    busy = true;
    const result =
      id === undefined
        ? await sendJson(
            'POST',
            '/api/recipes',
            { recipe: built.draft, corrections: built.corrections },
            writeResponse,
          )
        : await sendJson(
            'PUT',
            `/api/recipes/${encodeURIComponent(id)}`,
            { recipe: built.draft, version, corrections: built.corrections },
            writeResponse,
          );
    busy = false;
    if (result.ok) {
      markSaved();
      setLeaveGuard(undefined);
      const target = id ?? result.value.id;
      if (target !== undefined) {
        await keepOnDevice(target, built.draft, result.value.version);
        notify(de.undo.saved, result.value.tx, { recipe: target });
      } else {
        notify(de.undo.saved, result.value.tx);
      }
      navigate(target === undefined ? '/rezepte' : `/rezepte/${target}`);
      return;
    }
    const invalid = invalidResponse.safeParse(result.body);
    if (result.status === 422 && invalid.success) {
      errors = findingsByField(invalid.data.findings);
    } else if (result.status === 409 && conflictResponse.safeParse(result.body).success) {
      conflict = true;
    } else {
      errors = { general: de.errors.network };
    }
  }

  const describedBy = (field: FormField, hint?: string): string | undefined =>
    [hint, errors[field] ? `error-${field}` : undefined].filter(Boolean).join(' ') || undefined;
</script>

{#snippet fieldError(field: FormField)}
  {#if errors[field]}<span class="error" id={`error-${field}`}>{errors[field]}</span>{/if}
{/snippet}

<section aria-labelledby="editor-title" class="page">
  <h2 id="editor-title">{id === undefined ? de.editor.titleNew : de.editor.titleEdit}</h2>

  {#if changedElsewhere}<p class="notice" role="status">{de.editor.changedElsewhere}</p>{/if}
  {#if offline}<p class="message" role="status">{de.pantry.needOnline}</p>{/if}

  {#if loadFailed}
    <LoadFailed onRetry={() => void load()} />
  {:else if status === 'loading'}
    <p>{de.recipes.loading}</p>
  {:else if status === 'missing'}
    <p role="alert">{de.recipes.notFound}</p>
  {:else if form === undefined}
    <p role="alert">{de.recipes.notFound}</p>
  {:else}
    <form onsubmit={save} novalidate>
      <label>
        {de.editor.title}
        <input
          bind:value={form.title}
          name="title"
          autocomplete="off"
          aria-invalid={errors.title ? 'true' : undefined}
          aria-describedby={describedBy('title')}
        />
        {@render fieldError('title')}
      </label>

      <fieldset>
        <legend>{de.editor.basis}</legend>
        <label class="choice">
          <input type="radio" bind:group={form.basisKind} value="person" />
          {de.editor.basisPerson}
        </label>
        <label class="choice">
          <input type="radio" bind:group={form.basisKind} value="fixed" />
          {de.editor.basisFixed}
        </label>
        {#if form.basisKind === 'person'}
          <label>
            {de.editor.amountsFor}
            <input
              class="short"
              bind:value={form.persons}
              name="persons"
              inputmode="numeric"
              aria-invalid={errors.persons ? 'true' : undefined}
              aria-describedby={describedBy('persons')}
            />
            {@render fieldError('persons')}
          </label>
        {:else}
          <div class="pair">
            <label>
              {de.editor.fixedAmount}
              <input
                class="short"
                bind:value={form.fixedAmount}
                name="fixed-amount"
                inputmode="decimal"
                aria-invalid={errors.fixedAmount ? 'true' : undefined}
                aria-describedby={describedBy('fixedAmount')}
              />
              {@render fieldError('fixedAmount')}
            </label>
            <label>
              {de.editor.fixedUnit}
              <input
                bind:value={form.fixedUnit}
                name="fixed-unit"
                aria-describedby={describedBy('fixedUnit')}
              />
              {@render fieldError('fixedUnit')}
            </label>
          </div>
        {/if}
      </fieldset>

      <label class="choice">
        <input type="checkbox" name="spices-basic" bind:checked={form.spicesBasic} />
        {de.editor.spicesBasic}
      </label>
      <p class="hint">{de.editor.spicesBasicHint}</p>

      <label>
        {de.editor.ingredients}
        <span class="hint" id="hint-ingredients">{de.editor.ingredientsHint}</span>
        <textarea
          bind:value={form.ingredients}
          name="ingredients"
          rows="8"
          aria-describedby={describedBy('ingredients', 'hint-ingredients')}></textarea>
        {@render fieldError('ingredients')}
      </label>
      <IngredientPreview text={form.ingredients} />
      <RecipeFoods
        lines={foodLines}
        {foods}
        ignored={ignoredSet}
        {aiReady}
        {offline}
        onChoose={(key: string, foodId: string) => {
          choices = { ...choices, [key]: foodId };
        }}
        onCreated={created}
        onIgnored={(key: string) => {
          ignored = [...ignored, key];
          choices = Object.fromEntries(Object.entries(choices).filter(([k]) => k !== key));
        }}
      />

      <label>
        {de.editor.steps}
        <span class="hint" id="hint-steps">{de.editor.stepsHint}</span>
        <textarea
          bind:value={form.steps}
          name="steps"
          rows="8"
          aria-describedby={describedBy('steps', 'hint-steps')}></textarea>
        {@render fieldError('steps')}
      </label>

      <div class="times">
        {#each [['prep', de.editor.prep], ['cook', de.editor.cook], ['total', de.editor.total]] as const as [field, label] (field)}
          <label>
            {label}
            <input
              bind:value={form[field]}
              name={field}
              inputmode="numeric"
              aria-invalid={errors[field] ? 'true' : undefined}
              aria-describedby={describedBy(field)}
            />
            {@render fieldError(field)}
          </label>
        {/each}
      </div>

      <label>
        {de.editor.tags}
        <span class="hint" id="hint-tags">{de.editor.tagsHint}</span>
        <input
          bind:value={form.tags}
          name="tags"
          aria-describedby={describedBy('tags', 'hint-tags')}
        />
        {@render fieldError('tags')}
      </label>

      <label>
        {de.editor.notes}
        <textarea
          bind:value={form.notes}
          name="notes"
          rows="4"
          aria-describedby={describedBy('notes')}></textarea>
        {@render fieldError('notes')}
      </label>

      {#if errors.general}<p class="message" role="alert">{errors.general}</p>{/if}
      {#if conflict}
        <div class="message" role="alert">
          <p>{de.editor.conflict}</p>
          <button
            use:tip={de.tips.recipes.reload}
            class="secondary"
            type="button"
            onclick={reloadFromServer}><Sync />{de.editor.reload}</button
          >
        </div>
      {/if}

      <div class="button-row">
        <button
          use:tip={de.tips.common.save}
          type="submit"
          class="primary"
          disabled={busy || offline}><Check />{de.editor.save}</button
        >
        <a use:tip={de.tips.common.leave} class="button ghost" href={back()}
          ><Close />{de.editor.cancel}</a
        >
      </div>
    </form>
  {/if}
</section>

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  label.choice {
    flex-direction: row;
    align-items: center;
    min-height: 44px;
  }
  label.choice input {
    width: 1.25rem;
    min-height: 1.25rem;
    margin: 0 0.5rem 0 0;
  }
  fieldset {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin: 0;
    padding: 0.5rem 1rem 1rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  legend {
    padding: 0 0.25rem;
  }
  .short {
    max-width: 8rem;
  }
  .pair,
  .times {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
    gap: 1rem;
  }
  .pair {
    grid-template-columns: 8rem 1fr;
  }
  .hint {
    color: var(--muted);
    font-size: 0.9rem;
  }
  .error {
    color: var(--danger);
    font-weight: 600;
  }
  .message {
    color: var(--danger);
    font-weight: 600;
  }
  .notice {
    padding: 0.5rem 1rem;
    border-left: 4px solid var(--accent);
    background: var(--surface);
  }
</style>
