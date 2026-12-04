<!-- Section „Google Kalender“ of the page „Anbindungen“: short guide, client id and secret (the secret only as a hint once saved), redirect address to copy, „Mit Google verbinden“, then state, options, „Abgleich an“, „Jetzt abgleichen“, „Trennen“, then the switch for Google Tasks or „Für Tasks neu verbinden“ (T9); only admin, only with connection (T6, P13, ADR-040). -->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { CalendarOptions } from '../../domain/calendar/options.ts';
  import {
    googleResponse,
    googleStartResponse,
    type GoogleViewResponse,
  } from '../../domain/contract/connections.ts';
  import { getJson, sendJson, type ApiResult } from '../api/client.ts';
  import { googleResultText, googleState } from '../connections.ts';
  import { de } from '../i18n/de.ts';
  import Check from '../icons/Check.svelte';
  import Copy from '../icons/Copy.svelte';
  import Link from '../icons/Link.svelte';
  import Sync from '../icons/Sync.svelte';
  import Trash from '../icons/Trash.svelte';
  import { tip } from '../tip.ts';
  import CalendarOptionsFields from './CalendarOptionsFields.svelte';

  let { offline }: { offline: boolean } = $props();

  let view = $state<GoogleViewResponse | undefined>(undefined);
  let clientId = $state('');
  let clientSecret = $state('');
  let options = $state<CalendarOptions>({
    categories: ['meals'],
    details: 'title',
    cookAlarm: false,
  });
  let busy = $state(false);
  let copied = $state(false);
  let addressField = $state<HTMLInputElement | undefined>(undefined);
  let message = $state<{ text: string; ok: boolean } | undefined>(
    googleResultText(typeof location === 'undefined' ? '' : location.search),
  );
  const disabled = $derived(offline || busy);
  const syncLine = $derived(view === undefined ? undefined : googleState(view));

  function show(next: GoogleViewResponse): void {
    view = next;
    options = next.options;
  }

  async function load(): Promise<void> {
    const result = await getJson('/api/connections/google', googleResponse);
    if (result.ok) show(result.value.google);
  }

  $effect(() => {
    if (!offline) untrack(() => void load());
  });

  function take(result: ApiResult<{ google: GoogleViewResponse }>, ok?: string): void {
    busy = false;
    if (result.ok) {
      show(result.value.google);
      message = ok === undefined ? undefined : { text: ok, ok: true };
      return;
    }
    if (result.status === 429) message = { text: de.connections.tooSoon, ok: false };
    else message = { text: de.errors.network, ok: false };
  }

  async function saveClient(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    busy = true;
    const secret = clientSecret.trim();
    const body = { clientId: clientId.trim(), ...(secret === '' ? {} : { clientSecret: secret }) };
    take(await sendJson('PUT', '/api/connections/google/client', body, googleResponse));
    clientSecret = '';
  }

  async function connect(tasks = false): Promise<void> {
    busy = true;
    const body = tasks ? { tasks: true } : {};
    const result = await sendJson(
      'POST',
      '/api/connections/google/start',
      body,
      googleStartResponse,
    );
    busy = false;
    if (result.ok) location.assign(result.value.url);
    else message = { text: de.connections.google.result.error, ok: false };
  }

  async function saveOptions(enabled: boolean): Promise<void> {
    busy = true;
    take(await sendJson('PUT', '/api/connections/google', { options, enabled }, googleResponse));
  }

  async function saveTasks(tasksEnabled: boolean): Promise<void> {
    busy = true;
    take(await sendJson('PUT', '/api/connections/google', { tasksEnabled }, googleResponse));
  }

  async function syncNow(): Promise<void> {
    busy = true;
    message = undefined;
    take(await sendJson('POST', '/api/connections/google/sync', {}, googleResponse));
  }

  async function disconnect(): Promise<void> {
    busy = true;
    take(await sendJson('POST', '/api/connections/google/disconnect', {}, googleResponse));
  }

  async function copyAddress(): Promise<void> {
    try {
      await navigator.clipboard.writeText(view?.redirectUri ?? '');
      copied = true;
    } catch {
      addressField?.select();
    }
  }
</script>

<section class="google" aria-labelledby="google-title">
  <h3 id="google-title">{de.connections.google.title}</h3>
  <p class="hint">{de.connections.google.hint}</p>
  {#if view !== undefined && view.redirectUri === undefined}
    <p class="hint" role="status">{de.connections.google.needPublicUrl}</p>
  {:else if view !== undefined}
    <form onsubmit={saveClient} novalidate>
      <label>
        {de.connections.google.clientId}
        <input
          name="google-client-id"
          bind:value={clientId}
          placeholder={view.clientIdHint ?? ''}
          autocomplete="off"
          spellcheck="false"
          maxlength="200"
        />
      </label>
      <label>
        {de.connections.google.clientSecret}
        <input
          name="google-client-secret"
          type="password"
          bind:value={clientSecret}
          placeholder={view.configured ? '••••••••' : ''}
          autocomplete="off"
          maxlength="200"
        />
      </label>
      <label>
        {de.connections.google.redirectUri}
        <input bind:this={addressField} readonly value={view.redirectUri} spellcheck="false" />
      </label>
      <div class="button-row">
        <button
          use:tip={de.tips.settings.copy}
          type="button"
          class="secondary"
          onclick={copyAddress}><Copy />{de.keys.copy}</button
        >
        {#if copied}<p class="ok" role="status">{de.keys.copied}</p>{/if}
        <button
          use:tip={de.tips.settings.googleSave}
          type="submit"
          class="primary"
          disabled={disabled || clientId.trim().length < 10}><Check />{de.connections.save}</button
        >
        {#if view.configured}
          <button
            use:tip={de.tips.settings.googleConnect}
            type="button"
            class={view.connected ? 'secondary' : 'primary'}
            {disabled}
            onclick={() => void connect()}><Link />{de.connections.google.connect}</button
          >
        {/if}
      </div>
    </form>
    {#if view.connected}
      <p class="state" role="status">
        <strong>{de.connections.google.connected}</strong>{#if syncLine !== undefined}
          · <span class:error={syncLine.error}>{syncLine.text}</span>{/if}
      </p>
      <CalendarOptionsFields bind:options idPrefix="google" />
      <label class="check">
        <input
          type="checkbox"
          name="google-enabled"
          checked={view.enabled}
          {disabled}
          onchange={(event) => void saveOptions(event.currentTarget.checked)}
        />
        {de.connections.enabled}
      </label>
      <div class="button-row">
        <button
          use:tip={de.tips.settings.googleOptions}
          type="button"
          class="primary"
          {disabled}
          onclick={() => void saveOptions(view?.enabled ?? false)}
          ><Check />{de.connections.save}</button
        >
        <button
          use:tip={de.tips.settings.googleSyncNow}
          type="button"
          class="secondary"
          disabled={disabled || !(view.enabled || view.tasks.enabled)}
          onclick={syncNow}><Sync />{de.connections.syncNow}</button
        >
        <button
          use:tip={de.tips.settings.googleDisconnect}
          type="button"
          class="danger"
          {disabled}
          onclick={disconnect}><Trash />{de.connections.google.disconnect}</button
        >
      </div>
      <p class="hint">{de.connections.google.disconnectHint}</p>
      <h4 id="google-tasks-title">{de.connections.tasks.title}</h4>
      <p class="hint">{de.connections.tasks.hint}</p>
      {#if view.tasks.granted}
        <label class="check">
          <input
            type="checkbox"
            name="google-tasks-enabled"
            checked={view.tasks.enabled}
            {disabled}
            onchange={(event) => void saveTasks(event.currentTarget.checked)}
          />
          {de.connections.tasks.title}
        </label>
      {:else}
        <div class="button-row">
          <button
            use:tip={de.tips.settings.googleTasksReconnect}
            type="button"
            class="secondary"
            {disabled}
            onclick={() => void connect(true)}><Link />{de.connections.tasks.reconnect}</button
          >
        </div>
      {/if}
    {/if}
  {/if}
  {#if message !== undefined}
    <p class={message.ok ? 'ok' : 'error'} role="alert">{message.text}</p>
  {/if}
</section>

<style>
  .google,
  form {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  h3,
  h4 {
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
