<!-- Dialog for one shopping trip: day, time, minutes, title, „Jede Woche“, „Bis“; a weekly trip offers „Nur diesen auslassen“ and „Alle Termine löschen“; „Als Datei“ downloads this date as .ics (T2); undo after every change; only with connection (T1, P13, ADR-017). -->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { TripEntry } from '../../domain/contract/trips.ts';
  import {
    conflictResponse,
    invalidResponse,
    writeResponse,
  } from '../../domain/contract/recipes.ts';
  import { shoppingTripSchema, type Settings } from '../../domain/model/schema.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import { sendJson } from '../api/client.ts';
  import Check from '../icons/Check.svelte';
  import Sync from '../icons/Sync.svelte';
  import { askLeave, isDirty, setLeaveGuard } from '../leave-guard.ts';
  import Download from '../icons/Download.svelte';
  import { exportItemUrl } from '../calendar-export.ts';
  import Close from '../icons/Close.svelte';
  import Trash from '../icons/Trash.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Undo from '../icons/Undo.svelte';
  import { de, fill } from '../i18n/de.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import type { DeviceState } from '../offline/device.ts';
  import { withoutTrip, withTrip } from '../offline/plan-area.ts';
  import { changePlan, readPlanSnapshot } from '../offline/plan-local.ts';
  import type { PullResult } from '../offline/sync.ts';
  import { tip } from '../tip.ts';
  import { fromTripForm, toTripForm, type TripField, type TripForm } from '../trip-form.ts';

  let {
    trip: initialTrip,
    date,
    settings,
    device,
    store,
    offline,
    notify,
    onPull,
    onClose,
  }: {
    /** The stored trip; `undefined` for a new one. */
    trip: TripEntry | undefined;
    /** The date tapped (one of the trip's dates), or the day of a new trip. */
    date: string;
    settings: Settings;
    device: DeviceState;
    store: LocalStore;
    offline: boolean;
    notify: Notify;
    onPull: (area: SyncArea) => Promise<PullResult>;
    onClose: () => void | Promise<void>;
  } = $props();

  /** The stored trip; „Neu laden“ after a conflict replaces it with the current one (Q8). */
  // svelte-ignore state_referenced_locally
  let trip = $state(initialTrip);
  let dialog = $state<HTMLDialogElement | undefined>(undefined);
  let heading = $state<HTMLHeadingElement | undefined>(undefined);
  // svelte-ignore state_referenced_locally
  let form = $state<TripForm>(toTripForm(trip?.trip, date, settings.tripDefaults));
  let errors = $state<Partial<Record<TripField | 'general', string>>>({});
  let busy = $state(false);
  let conflict = $state(false);
  /** The form as opened or last reloaded; typed changes differ from it (ADR-070). */
  let saved = $state<unknown>(undefined);
  const dirty = $derived(saved !== undefined && isDirty(saved, $state.snapshot(form)));
  $effect(() => {
    setLeaveGuard(dirty ? askLeave : undefined);
  });
  $effect(() => () => {
    setLeaveGuard(undefined);
  });
  const locked = $derived(offline || busy);

  onMount(() => {
    saved = $state.snapshot(form);
    dialog?.showModal();
    heading?.focus();
  });

  async function close(): Promise<void> {
    setLeaveGuard(undefined);
    dialog?.close();
    await onClose();
  }

  /** „Abbrechen“ and Esc: ask first when something was typed (ADR-070). */
  async function requestClose(): Promise<void> {
    if (dirty && !(await askLeave())) return;
    await close();
  }

  /** „Neu laden“ after a conflict: asks first when something was typed, then takes the current trip. */
  async function reloadAfterConflict(): Promise<void> {
    if (trip === undefined) return;
    if (dirty && !(await askLeave())) return;
    const { id } = trip.trip;
    conflict = false;
    await onPull('plan');
    const read = await readPlanSnapshot(store);
    const fresh = read?.trips.find((entry) => entry.trip.id === id);
    if (fresh === undefined) {
      await close();
      return;
    }
    trip = fresh;
    form = toTripForm(fresh.trip, date, settings.tripDefaults);
    saved = $state.snapshot(form);
  }

  /** Keeps the copy on the device current; without a plan there the whole plan comes. */
  async function keep(change: Parameters<typeof changePlan>[2]): Promise<void> {
    if (device.areas.plan !== undefined) await changePlan(device, store, change);
    else await onPull('plan');
  }

  async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const built = fromTripForm(form);
    if (!built.ok) {
      errors = built.errors;
      return;
    }
    errors = {};
    conflict = false;
    busy = true;
    const draft = {
      ...built.draft,
      ...(trip?.trip.skip === undefined ? {} : { skip: trip.trip.skip }),
    };
    const result =
      trip === undefined
        ? await sendJson('POST', '/api/trips', { trip: built.draft }, writeResponse)
        : await sendJson(
            'PUT',
            `/api/trips/${encodeURIComponent(trip.trip.id)}`,
            { trip: draft, version: trip.version },
            writeResponse,
          );
    busy = false;
    if (!result.ok) {
      await failed(result.status, result.body);
      return;
    }
    const id = trip?.trip.id ?? result.value.id;
    const saved = shoppingTripSchema.safeParse({
      ...(trip === undefined ? built.draft : draft),
      id,
    });
    const version = result.value.version;
    if (saved.success && version !== undefined) await keep((s) => withTrip(s, saved.data, version));
    else await onPull('plan');
    notify(de.undo.saved, result.value.tx, 'plan');
    await close();
  }

  async function skip(): Promise<void> {
    if (trip === undefined) return;
    busy = true;
    const path = `/api/trips/${encodeURIComponent(trip.trip.id)}/skip`;
    const result = await sendJson('POST', path, { date, version: trip.version }, writeResponse);
    busy = false;
    if (!result.ok) {
      await failed(result.status, result.body);
      return;
    }
    const skipped = { ...trip.trip, skip: [...(trip.trip.skip ?? []), date].sort() };
    const version = result.value.version;
    if (version !== undefined) await keep((s) => withTrip(s, skipped, version));
    notify(de.trip.skipped, result.value.tx, 'plan');
    await close();
  }

  let deleteDialog = $state<{ ask: () => Promise<boolean> }>();

  async function remove(): Promise<void> {
    if (trip === undefined) return;
    if (!(await deleteDialog?.ask())) return;
    const { id } = trip.trip;
    busy = true;
    const path = `/api/trips/${encodeURIComponent(id)}?version=${String(trip.version)}`;
    const result = await sendJson('DELETE', path, undefined, writeResponse);
    busy = false;
    if (!result.ok) {
      await failed(result.status, result.body);
      return;
    }
    await keep((s) => withoutTrip(s, id));
    notify(de.trip.deleted, result.value.tx, 'plan');
    await close();
  }

  /** 422 names the field; after a conflict or a missing trip the copy is outdated: take the plan again. */
  async function failed(status: number, body: unknown): Promise<void> {
    const invalid = invalidResponse.safeParse(body);
    if (status === 422 && invalid.success) {
      const paths = invalid.data.findings.map((f) => f.path);
      errors = paths.includes('until')
        ? { until: de.trip.error.until }
        : { general: de.errors.network };
    } else if (status === 409 && conflictResponse.safeParse(body).success) {
      conflict = true;
    } else if (status === 404) {
      await onPull('plan');
      await close();
    } else {
      errors = { general: de.errors.network };
    }
  }

  const describedBy = (field: TripField): string | undefined =>
    errors[field] ? `trip-error-${field}` : undefined;
</script>

{#snippet fieldError(field: TripField | 'general')}
  {#if errors[field]}<span class="error" id={`trip-error-${field}`}>{errors[field]}</span>{/if}
{/snippet}

<dialog
  bind:this={dialog}
  aria-labelledby="trip-editor-title"
  oncancel={(event) => {
    event.preventDefault();
    void requestClose();
  }}
>
  <h2 id="trip-editor-title" tabindex="-1" bind:this={heading}>{de.trip.editTitle}</h2>
  {#if offline}<p class="message" role="status">{de.plan.needOnline}</p>{/if}
  <form onsubmit={save} novalidate>
    <label>
      {de.trip.field.title}
      <input
        bind:value={form.title}
        name="title"
        autocomplete="off"
        maxlength="80"
        placeholder={de.trip.field.titlePlaceholder}
      />
    </label>
    <div class="pair">
      <label>
        {de.trip.field.date}
        <input bind:value={form.date} name="date" type="date" required />
      </label>
      <label>
        {de.trip.field.time}
        <input
          bind:value={form.time}
          name="time"
          type="time"
          required
          aria-invalid={errors.time ? 'true' : undefined}
          aria-describedby={describedBy('time')}
        />
        {@render fieldError('time')}
      </label>
    </div>
    <label>
      {de.trip.field.minutes}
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
    <label class="choice">
      <input bind:checked={form.repeat} name="repeat" type="checkbox" />
      {de.trip.field.repeat}
    </label>
    {#if form.repeat}
      <label>
        {de.trip.field.until}
        <input
          bind:value={form.until}
          name="until"
          type="date"
          aria-invalid={errors.until ? 'true' : undefined}
          aria-describedby={describedBy('until')}
        />
        {@render fieldError('until')}
      </label>
    {/if}

    {@render fieldError('general')}
    {#if conflict}
      <div class="message" role="alert">
        <p>{de.editor.conflictItem}</p>
        <button
          use:tip={de.tips.recipes.reload}
          class="secondary"
          type="button"
          onclick={reloadAfterConflict}><Sync />{de.editor.reload}</button
        >
      </div>
    {/if}

    <div class="button-row">
      <button use:tip={de.tips.plan.tripSave} type="submit" class="primary" disabled={locked}
        ><Check />{de.trip.save}</button
      >
      <button use:tip={de.tips.common.cancel} class="secondary" type="button" onclick={requestClose}
        ><Close />{de.plan.cancel}</button
      >
      {#if trip !== undefined && !offline}
        <a
          use:tip={de.tips.plan.exportItem}
          class="button secondary"
          href={exportItemUrl(`trip-${trip.trip.id}-${date}`, {
            details: 'shopping',
            cookAlarm: false,
          })}
          download><Download />{de.calendar.export}</a
        >
      {/if}
      {#if trip !== undefined && trip.trip.repeatWeekly}
        <button
          use:tip={de.tips.plan.tripSkip}
          type="button"
          class="secondary"
          disabled={locked}
          onclick={skip}><Undo />{de.trip.skip}</button
        >
        <button
          use:tip={de.tips.plan.tripDeleteAll}
          type="button"
          class="danger"
          disabled={locked}
          onclick={remove}><Trash />{de.trip.deleteAll}</button
        >
      {:else if trip !== undefined}
        <button
          use:tip={de.tips.plan.tripDelete}
          type="button"
          class="danger"
          disabled={locked}
          onclick={remove}><Trash />{de.trip.delete}</button
        >
      {/if}
    </div>
  </form>
</dialog>

<ConfirmDialog
  bind:this={deleteDialog}
  text={fill(de.confirm.delete, { name: form.title.trim() || de.trip.editTitle })}
  confirm={de.trip.delete}
  confirmTip={de.tips.confirmDelete.yes}
  cancel={de.editor.cancel}
  cancelTip={de.tips.confirmDelete.no}
  danger
/>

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
  /* Own size, not the full width of theme.css (Falle I5). */
  label.choice {
    flex-direction: row;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
  }
  label.choice input {
    width: 1.5rem;
    height: 1.5rem;
    min-height: 1.5rem;
    margin: 0;
    flex: none;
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
