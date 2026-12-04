<!-- Dialog for one own special day: title, kind, day, „Bis“, time, repeat, guests, note; delete; undo after every change; only with connection (T3, P13, ADR-017, ADR-024). -->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { OccasionEntry } from '../../domain/contract/occasions.ts';
  import {
    conflictResponse,
    invalidResponse,
    writeResponse,
  } from '../../domain/contract/recipes.ts';
  import { occasionSchema, type Recipe, type Settings } from '../../domain/model/schema.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import { sendJson } from '../api/client.ts';
  import PlanEntryEditor from './PlanEntryEditor.svelte';
  import Pan from '../icons/Pan.svelte';
  import { readRecipeSnapshot } from '../offline/recipes-local.ts';
  import Check from '../icons/Check.svelte';
  import Close from '../icons/Close.svelte';
  import Trash from '../icons/Trash.svelte';
  import { de } from '../i18n/de.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import {
    fromOccasionForm,
    toOccasionForm,
    type OccasionField,
    type OccasionForm,
  } from '../occasion-form.ts';
  import type { DeviceState } from '../offline/device.ts';
  import { withOccasion, withoutOccasion } from '../offline/plan-area.ts';
  import { changePlan } from '../offline/plan-local.ts';
  import type { PullResult } from '../offline/sync.ts';
  import { tip } from '../tip.ts';

  let {
    occasion,
    date,
    settings,
    device,
    store,
    offline,
    notify,
    onPull,
    onClose,
  }: {
    /** The stored special day; `undefined` for a new one. */
    occasion: OccasionEntry | undefined;
    /** The day of a new special day. */
    date: string;
    settings: Settings;
    device: DeviceState;
    store: LocalStore;
    offline: boolean;
    notify: Notify;
    onPull: (area: SyncArea) => Promise<PullResult>;
    onClose: () => void | Promise<void>;
  } = $props();

  const REPEATS = ['once', 'yearly', 'weekly'] as const;
  // Every kind, also „Geburtstag“: a birthday of someone outside the household is an own special day.
  const types = $derived(settings.occasionTypes);

  let dialog = $state<HTMLDialogElement | undefined>(undefined);
  let heading = $state<HTMLHeadingElement | undefined>(undefined);
  // svelte-ignore state_referenced_locally
  let form = $state<OccasionForm>(toOccasionForm(occasion?.occasion, date));
  let errors = $state<Partial<Record<OccasionField | 'general', string>>>({});
  let busy = $state(false);
  const locked = $derived(offline || busy);

  // „Gericht dafür planen“ (T4): only for kinds with recipe tags; the plan dialog opens on top.
  const typeTags = $derived(types.find((type) => type.id === form.typeId)?.tags ?? []);
  let dish = $state<{ recipes: Recipe[]; mealId: string; persons: number } | undefined>(undefined);

  async function planDish(): Promise<void> {
    const read = await readRecipeSnapshot(store);
    const guests = Number(form.guests.trim());
    dish = {
      recipes: (read?.recipes ?? []).map((entry) => entry.recipe),
      mealId: (settings.meals.find((meal) => meal.planned) ?? settings.meals[0])?.id ?? '',
      persons: Number.isInteger(guests) && guests >= 1 ? guests : settings.householdPersons,
    };
  }

  onMount(() => {
    dialog?.showModal();
    heading?.focus();
  });

  async function close(): Promise<void> {
    dialog?.close();
    await onClose();
  }

  /** Keeps the copy on the device current; without a plan there the whole plan comes. */
  async function keep(change: Parameters<typeof changePlan>[2]): Promise<void> {
    if (device.areas.plan !== undefined) await changePlan(device, store, change);
    else await onPull('plan');
  }

  async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const built = fromOccasionForm(form, occasion?.occasion.minutes);
    if (!built.ok) {
      errors = built.errors;
      return;
    }
    errors = {};
    busy = true;
    const result =
      occasion === undefined
        ? await sendJson('POST', '/api/occasions', { occasion: built.draft }, writeResponse)
        : await sendJson(
            'PUT',
            `/api/occasions/${encodeURIComponent(occasion.occasion.id)}`,
            { occasion: built.draft, version: occasion.version },
            writeResponse,
          );
    busy = false;
    if (!result.ok) {
      await failed(result.status, result.body);
      return;
    }
    const id = occasion?.occasion.id ?? result.value.id;
    const saved = occasionSchema.safeParse({ ...built.draft, id });
    const version = result.value.version;
    if (saved.success && version !== undefined) {
      await keep((s) => withOccasion(s, saved.data, version));
    } else await onPull('plan');
    notify(de.undo.saved, result.value.tx, 'plan');
    await close();
  }

  async function remove(): Promise<void> {
    if (occasion === undefined) return;
    const { id } = occasion.occasion;
    busy = true;
    const path = `/api/occasions/${encodeURIComponent(id)}?version=${String(occasion.version)}`;
    const result = await sendJson('DELETE', path, undefined, writeResponse);
    busy = false;
    if (!result.ok) {
      await failed(result.status, result.body);
      return;
    }
    await keep((s) => withoutOccasion(s, id));
    notify(de.occasion.deleted, result.value.tx, 'plan');
    await close();
  }

  /** 422 names the field; after a conflict or a missing day the copy is outdated: take the plan again. */
  async function failed(status: number, body: unknown): Promise<void> {
    const invalid = invalidResponse.safeParse(body);
    if (status === 422 && invalid.success) {
      const paths = invalid.data.findings.map((f) => f.path);
      errors = paths.includes('endDate')
        ? { endDate: de.occasion.error.end }
        : { general: de.errors.network };
    } else if (status === 409 && conflictResponse.safeParse(body).success) {
      await onPull('plan');
      notify(de.editor.changedElsewhere, null);
      await close();
    } else if (status === 404) {
      await onPull('plan');
      await close();
    } else {
      errors = { general: de.errors.network };
    }
  }

  const describedBy = (field: OccasionField): string | undefined =>
    errors[field] ? `occasion-error-${field}` : undefined;
</script>

{#snippet fieldError(field: OccasionField | 'general')}
  {#if errors[field]}<span class="error" id={`occasion-error-${field}`}>{errors[field]}</span>{/if}
{/snippet}

<dialog
  bind:this={dialog}
  aria-labelledby="occasion-editor-title"
  oncancel={(event) => {
    event.preventDefault();
    void close();
  }}
>
  <h2 id="occasion-editor-title" tabindex="-1" bind:this={heading}>{de.occasion.editTitle}</h2>
  {#if offline}<p class="message" role="status">{de.plan.needOnline}</p>{/if}
  <form onsubmit={save} novalidate>
    <label>
      {de.occasion.field.title}
      <input
        bind:value={form.title}
        name="title"
        autocomplete="off"
        maxlength="80"
        required
        aria-invalid={errors.title ? 'true' : undefined}
        aria-describedby={describedBy('title')}
      />
      {@render fieldError('title')}
    </label>
    <label>
      {de.occasion.field.type}
      <select bind:value={form.typeId} name="type">
        {#each types as type (type.id)}
          <option value={type.id}>{type.name}</option>
        {/each}
      </select>
    </label>
    <div class="pair">
      <label>
        {de.occasion.field.date}
        <input bind:value={form.date} name="date" type="date" required />
      </label>
      <label>
        {de.occasion.field.endDate}
        <input
          bind:value={form.endDate}
          name="endDate"
          type="date"
          aria-invalid={errors.endDate ? 'true' : undefined}
          aria-describedby={describedBy('endDate')}
        />
        {@render fieldError('endDate')}
      </label>
    </div>
    <div class="pair">
      <label>
        {de.occasion.field.time}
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
        {de.occasion.field.guests}
        <input
          bind:value={form.guests}
          name="guests"
          inputmode="numeric"
          autocomplete="off"
          aria-invalid={errors.guests ? 'true' : undefined}
          aria-describedby={describedBy('guests')}
        />
        {@render fieldError('guests')}
      </label>
    </div>
    <label>
      {de.occasion.field.repeat}
      <select bind:value={form.repeat} name="repeat">
        {#each REPEATS as repeat (repeat)}
          <option value={repeat}>{de.occasion.repeat[repeat]}</option>
        {/each}
      </select>
    </label>
    <label>
      {de.occasion.field.note}
      <textarea bind:value={form.note} name="note" maxlength="500" rows="3"></textarea>
    </label>

    {@render fieldError('general')}

    <div class="button-row">
      <button use:tip={de.tips.plan.occasionSave} type="submit" class="primary" disabled={locked}
        ><Check />{de.occasion.save}</button
      >
      {#if typeTags.length > 0}
        <button
          use:tip={de.tips.plan.planDish}
          type="button"
          class="secondary"
          disabled={locked}
          onclick={planDish}><Pan />{de.occasion.planDish}</button
        >
      {/if}
      {#if occasion !== undefined}
        <button
          use:tip={de.tips.plan.occasionDelete}
          type="button"
          class="danger"
          disabled={locked}
          onclick={remove}><Trash />{de.occasion.delete}</button
        >
      {/if}
      <button use:tip={de.tips.common.cancel} class="secondary" type="button" onclick={close}
        ><Close />{de.plan.cancel}</button
      >
    </div>
  </form>
</dialog>

{#if dish !== undefined}
  <PlanEntryEditor
    entry={undefined}
    date={form.date}
    mealId={dish.mealId}
    {settings}
    recipes={dish.recipes}
    {device}
    {store}
    {offline}
    {notify}
    {onPull}
    persons={dish.persons}
    takeAway={form.typeId === 'mitbringparty'}
    openSuggestions
    onClose={() => {
      dish = undefined;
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
    min-width: 0;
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
</style>
