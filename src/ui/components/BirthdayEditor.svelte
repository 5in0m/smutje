<!-- The birthday of one person: day, month, year (freiwillig); the fields wait for the stored birthday, so that it never overwrites what was typed; save or remove with undo; only with connection (T3, P13, ADR-024). -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { personResponse, updatePreferencesResponse } from '../../domain/contract/accounts.ts';
  import { failureText } from '../accounts.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import Check from '../icons/Check.svelte';
  import Close from '../icons/Close.svelte';
  import Trash from '../icons/Trash.svelte';
  import { de } from '../i18n/de.ts';
  import { askLeave, isDirty, setLeaveGuard } from '../leave-guard.ts';
  import type { Notify } from '../notice.ts';
  import { fromBirthdayForm, toBirthdayForm, type BirthdayForm } from '../occasion-form.ts';
  import { tip } from '../tip.ts';

  let {
    personId,
    offline,
    notify,
    onClose,
  }: {
    personId: string;
    offline: boolean;
    notify: Notify;
    onClose: () => void | Promise<void>;
  } = $props();

  let form = $state<BirthdayForm>({ day: '', month: '', year: '' });
  let stored = $state(false);
  let version = $state(0);
  let ready = $state(false);
  let busy = $state(false);
  /** The fields as loaded; typed changes differ from it (ADR-070). */
  let saved = $state<unknown>(undefined);
  const dirty = $derived(saved !== undefined && isDirty(saved, $state.snapshot(form)));
  $effect(() => {
    setLeaveGuard(dirty ? askLeave : undefined);
  });
  $effect(() => () => {
    setLeaveGuard(undefined);
  });
  let message = $state<string | undefined>(undefined);
  const disabled = $derived(busy || offline || !ready);
  const field = (name: string): string => `birthday-${name}-${personId}`;

  onMount(() => {
    void load();
  });

  async function load(): Promise<void> {
    const result = await getJson(`/api/people/${encodeURIComponent(personId)}`, personResponse);
    if (!result.ok) {
      message = de.settings.offline;
      return;
    }
    form = toBirthdayForm(result.value.person.birthday);
    saved = $state.snapshot(form);
    stored = result.value.person.birthday !== undefined;
    version = result.value.version;
    ready = true;
  }

  async function send(birthday: unknown): Promise<void> {
    busy = true;
    message = undefined;
    const result = await sendJson(
      'PUT',
      `/api/people/${encodeURIComponent(personId)}/birthday`,
      { birthday, version },
      updatePreferencesResponse,
    );
    busy = false;
    if (!result.ok) {
      message = result.error === 'invalid' ? de.people.error.birthday : failureText(result);
      return;
    }
    notify(de.undo.saved, result.value.tx);
    setLeaveGuard(undefined);
    await onClose();
  }

  /** „Abbrechen“: ask first when something was typed. */
  async function requestClose(): Promise<void> {
    if (dirty && !(await askLeave())) return;
    setLeaveGuard(undefined);
    await onClose();
  }

  async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const built = fromBirthdayForm(form);
    if (!built.ok) {
      message = built.error;
      return;
    }
    await send(built.birthday);
  }
</script>

<form class="birthday" onsubmit={save} novalidate aria-label={de.people.birthday}>
  <fieldset>
    <legend>{de.people.birthday}</legend>
    <div class="fields">
      <label for={field('day')}>{de.people.birthdayDay}</label>
      <input
        id={field('day')}
        bind:value={form.day}
        inputmode="numeric"
        autocomplete="off"
        maxlength="2"
        disabled={!ready || offline}
      />
      <label for={field('month')}>{de.people.birthdayMonth}</label>
      <select id={field('month')} bind:value={form.month} disabled={!ready || offline}>
        <option value=""></option>
        {#each de.months.long as name, index (name)}
          <option value={String(index + 1)}>{name}</option>
        {/each}
      </select>
      <label for={field('year')}>{de.people.birthdayYear}</label>
      <input
        id={field('year')}
        bind:value={form.year}
        inputmode="numeric"
        autocomplete="off"
        maxlength="4"
        disabled={!ready || offline}
      />
    </div>
  </fieldset>
  {#if message !== undefined}<p class="error" role="alert">{message}</p>{/if}
  <div class="button-row">
    <button use:tip={de.tips.settings.saveBirthday} type="submit" class="primary" {disabled}
      ><Check />{de.settings.save}</button
    >
    <button use:tip={de.tips.common.cancel} class="secondary" type="button" onclick={requestClose}
      ><Close />{de.editor.cancel}</button
    >
    {#if stored}
      <button
        use:tip={de.tips.settings.removeBirthday}
        type="button"
        class="danger"
        {disabled}
        onclick={() => send(null)}><Trash />{de.people.birthdayRemove}</button
      >
    {/if}
  </div>
</form>

<style>
  form.birthday {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    flex: 1 1 100%;
    margin: 0;
  }
  fieldset {
    margin: 0;
    padding: 0;
    border: none;
  }
  legend {
    font-weight: 600;
    padding: 0;
  }
  .fields {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0.5rem 0.75rem;
    align-items: center;
  }
  .error {
    margin: 0;
    color: var(--danger);
    font-weight: 600;
  }
</style>
