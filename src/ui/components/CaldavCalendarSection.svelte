<!-- Section „CalDAV (iCloud, Nextcloud …)“ of the page „Anbindungen“: address, user name, password (only a hint once saved), switch „Server im Heimnetz erlauben“, „Verbinden“ → pick a calendar or create „Smutje“; then state, options, „Abgleich an“, „Jetzt abgleichen“, „Trennen“; only admin, only with connection (T7, P13, ADR-040, ADR-041). -->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { CalendarOptions } from '../../domain/calendar/options.ts';
  import {
    caldavResponse,
    type CaldavCalendarChoice,
    type CaldavResponse,
    type CaldavViewResponse,
  } from '../../domain/contract/connections.ts';
  import { getJson, sendJson, type ApiResult } from '../api/client.ts';
  import { caldavErrorText, caldavState } from '../connections.ts';
  import { de, fill } from '../i18n/de.ts';
  import Check from '../icons/Check.svelte';
  import Link from '../icons/Link.svelte';
  import Plus from '../icons/Plus.svelte';
  import Sync from '../icons/Sync.svelte';
  import Trash from '../icons/Trash.svelte';
  import { tip } from '../tip.ts';
  import LoadFailed from './LoadFailed.svelte';
  import CalendarOptionsFields from './CalendarOptionsFields.svelte';

  let { offline }: { offline: boolean } = $props();

  let view = $state<CaldavViewResponse | undefined>(undefined);
  let url = $state('');
  let username = $state('');
  let password = $state('');
  let allowPrivate = $state(false);
  let calendars = $state<CaldavCalendarChoice[]>([]);
  let options = $state<CalendarOptions>({
    categories: ['meals'],
    details: 'title',
    cookAlarm: false,
  });
  let busy = $state(false);
  let message = $state<{ text: string; ok: boolean } | undefined>(undefined);
  const disabled = $derived(offline || busy);
  const syncLine = $derived(view === undefined ? undefined : caldavState(view));

  function show(next: CaldavViewResponse): void {
    view = next;
    options = next.options;
    url = next.url ?? url;
    allowPrivate = next.allowPrivateHost;
  }

  /** Set when the connection settings cannot be read; the hint then stands where the form is (X5). */
  let loadFailed = $state(false);

  async function load(): Promise<void> {
    const result = await getJson('/api/connections/caldav', caldavResponse);
    loadFailed = !result.ok;
    if (result.ok) show(result.value.caldav);
  }

  $effect(() => {
    if (!offline) untrack(() => void load());
  });

  function take(result: ApiResult<CaldavResponse>): void {
    busy = false;
    if (result.ok) {
      show(result.value.caldav);
      calendars = result.value.calendars ?? [];
      message = undefined;
      return;
    }
    if (result.status === 429) message = { text: de.connections.tooSoon, ok: false };
    else message = { text: caldavErrorText(result.error), ok: false };
  }

  async function connect(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    busy = true;
    const body = {
      url: url.trim(),
      username: username.trim(),
      allowPrivateHost: allowPrivate,
      ...(password === '' ? {} : { password }),
    };
    take(await sendJson('POST', '/api/connections/caldav', body, caldavResponse));
    password = '';
  }

  async function pick(body: { href: string } | { create: true }): Promise<void> {
    busy = true;
    take(await sendJson('POST', '/api/connections/caldav/calendar', body, caldavResponse));
  }

  async function saveOptions(enabled: boolean): Promise<void> {
    busy = true;
    take(await sendJson('PUT', '/api/connections/caldav', { options, enabled }, caldavResponse));
  }

  async function syncNow(): Promise<void> {
    busy = true;
    take(await sendJson('POST', '/api/connections/caldav/sync', {}, caldavResponse));
  }

  async function disconnect(): Promise<void> {
    busy = true;
    take(await sendJson('POST', '/api/connections/caldav/disconnect', {}, caldavResponse));
    url = '';
    username = '';
    allowPrivate = false;
  }
</script>

<section class="caldav" aria-labelledby="caldav-title">
  <h3 id="caldav-title">{de.connections.caldav.title}</h3>
  <p class="hint">{de.connections.caldav.hint}</p>
  {#if view === undefined && loadFailed}
    <LoadFailed onRetry={() => void load()} />
  {:else if view !== undefined}
    <form onsubmit={connect} novalidate>
      <label>
        {de.connections.caldav.url}
        <input
          name="caldav-url"
          type="url"
          inputmode="url"
          bind:value={url}
          placeholder="https://"
          autocomplete="off"
          spellcheck="false"
          maxlength="500"
        />
      </label>
      <label>
        {de.connections.caldav.username}
        <input
          name="caldav-username"
          bind:value={username}
          placeholder={view.usernameHint ?? ''}
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          maxlength="200"
        />
      </label>
      <label>
        {de.connections.caldav.password}
        <input
          name="caldav-password"
          type="password"
          bind:value={password}
          placeholder={view.configured ? '••••••••' : ''}
          autocomplete="off"
          maxlength="500"
        />
      </label>
      <label class="check">
        <input type="checkbox" name="caldav-private" bind:checked={allowPrivate} />
        {de.connections.caldav.allowPrivate}
      </label>
      {#if allowPrivate}<p class="hint">{de.connections.caldav.allowPrivateHint}</p>{/if}
      <div class="button-row">
        <button
          use:tip={de.tips.settings.caldavConnect}
          type="submit"
          class={view.connected ? 'secondary' : 'primary'}
          disabled={disabled ||
            url.trim() === '' ||
            username.trim() === '' ||
            (!view.configured && password === '')}><Link />{de.connections.caldav.connect}</button
        >
      </div>
    </form>
    {#if calendars.length > 0 || (view.configured && !view.connected)}
      <fieldset class="pick">
        <legend>{de.connections.caldav.pickCalendar}</legend>
        <p class="hint">{de.connections.caldav.pickHint}</p>
        <div class="button-row">
          {#each calendars as calendar (calendar.href)}
            <button
              use:tip={de.tips.settings.caldavPick}
              type="button"
              class="secondary"
              {disabled}
              onclick={() => void pick({ href: calendar.href })}>{calendar.name}</button
            >
          {/each}
          <button
            use:tip={de.tips.settings.caldavCreate}
            type="button"
            class="primary"
            {disabled}
            onclick={() => void pick({ create: true })}
            ><Plus />{de.connections.caldav.createCalendar}</button
          >
        </div>
      </fieldset>
    {/if}
    {#if view.connected}
      <p class="state" role="status">
        <strong>{fill(de.connections.caldav.calendar, { name: view.calendarName ?? '' })}</strong
        >{#if syncLine !== undefined}
          · <span class:error={syncLine.error}>{syncLine.text}</span>{/if}
      </p>
      <CalendarOptionsFields bind:options idPrefix="caldav" />
      <label class="check">
        <input
          type="checkbox"
          name="caldav-enabled"
          checked={view.enabled}
          {disabled}
          onchange={(event) => void saveOptions(event.currentTarget.checked)}
        />
        {de.connections.enabled}
      </label>
      <div class="button-row">
        <button
          use:tip={de.tips.settings.caldavOptions}
          type="button"
          class="primary"
          {disabled}
          onclick={() => void saveOptions(view?.enabled ?? false)}
          ><Check />{de.connections.save}</button
        >
        <button
          use:tip={de.tips.settings.caldavSyncNow}
          type="button"
          class="secondary"
          disabled={disabled || !view.enabled}
          onclick={syncNow}><Sync />{de.connections.syncNow}</button
        >
      </div>
    {:else if syncLine?.error === true}
      <p class="error" role="status">{syncLine.text}</p>
    {/if}
    {#if view.configured}
      <div class="button-row">
        <button
          use:tip={de.tips.settings.caldavDisconnect}
          type="button"
          class="danger"
          {disabled}
          onclick={disconnect}><Trash />{de.connections.caldav.disconnect}</button
        >
      </div>
      <p class="hint">{de.connections.caldav.disconnectHint}</p>
    {/if}
  {/if}
  {#if message !== undefined}
    <p class={message.ok ? 'ok' : 'error'} role="alert">{message.text}</p>
  {/if}
</section>

<style>
  .caldav,
  form,
  .pick {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  .pick {
    border: 0;
    margin: 0;
    padding: 0;
  }
  legend {
    font-weight: 600;
    padding: 0;
    margin-bottom: 0.5rem;
  }
  h3 {
    margin: 0;
    font-size: 1.05rem;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  label.check {
    flex-direction: row;
    align-items: center;
  }
  .hint,
  .state {
    margin: 0;
    color: var(--muted);
  }
  .error,
  .ok {
    margin: 0;
    font-weight: 600;
  }
  .error {
    color: var(--danger);
  }
  .ok {
    color: var(--primary);
  }
</style>
