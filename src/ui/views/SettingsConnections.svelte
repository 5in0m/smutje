<!-- Page „Anbindungen“ (/einstellungen/anbindungen): the calendar for special days that Smutje reads once a day – address, save, state of the last read, „Jetzt lesen“, „Entfernen“; below it Google Calendar (T6) and CalDAV (T7); only admin, only with connection (T5, T6, T7, P13, ADR-024, ADR-030, ADR-040, ADR-041). -->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { MeResponse } from '../../domain/contract/auth.ts';
  import { feedResponse, type FeedViewResponse } from '../../domain/contract/connections.ts';
  import { getJson, sendJson, type ApiResult } from '../api/client.ts';
  import CaldavCalendarSection from '../components/CaldavCalendarSection.svelte';
  import GoogleCalendarSection from '../components/GoogleCalendarSection.svelte';
  import { feedState } from '../connections.ts';
  import { de } from '../i18n/de.ts';
  import Check from '../icons/Check.svelte';
  import Sync from '../icons/Sync.svelte';
  import Trash from '../icons/Trash.svelte';
  import { tip } from '../tip.ts';

  let { me, offline }: { me: MeResponse; offline: boolean } = $props();

  const isAdmin = $derived(me.account.role === 'admin');
  let phase = $state<'loading' | 'ready' | 'unreachable'>('loading');
  let feed = $state<FeedViewResponse | null>(null);
  let url = $state('');
  let busy = $state(false);
  let message = $state<{ text: string; ok: boolean } | undefined>(undefined);
  const disabled = $derived(offline || busy);
  const lastRead = $derived(feed === null ? undefined : feedState(feed));

  async function load(): Promise<void> {
    phase = 'loading';
    const result = await getJson('/api/connections/feed', feedResponse);
    if (!result.ok) {
      phase = 'unreachable';
      return;
    }
    feed = result.value.feed;
    url = feed?.url ?? '';
    phase = 'ready';
  }

  $effect(() => {
    if (isAdmin && !offline) untrack(() => void load());
  });

  /** Takes the answer over; errors become a message. */
  function take(result: ApiResult<{ feed: FeedViewResponse | null }>, ok?: string): void {
    busy = false;
    if (result.ok) {
      feed = result.value.feed;
      url = feed?.url ?? '';
      message = ok === undefined ? undefined : { text: ok, ok: true };
      return;
    }
    if (result.status === 422) message = { text: de.import.errors['bad-url'], ok: false };
    else if (result.status === 429) message = { text: de.connections.tooSoon, ok: false };
    else message = { text: de.errors.network, ok: false };
  }

  async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    busy = true;
    take(await sendJson('PUT', '/api/connections/feed', { url: url.trim() }, feedResponse));
  }

  async function remove(): Promise<void> {
    busy = true;
    take(await sendJson('PUT', '/api/connections/feed', { url: null }, feedResponse));
  }

  async function fetchNow(): Promise<void> {
    busy = true;
    message = undefined;
    take(await sendJson('POST', '/api/connections/feed/refresh', {}, feedResponse));
  }
</script>

<section aria-labelledby="connections-title" class="page">
  <h2 id="connections-title">{de.connections.title}</h2>

  {#if !isAdmin}
    <p class="message" role="alert">{de.settings.adminOnly}</p>
  {:else if offline || phase === 'unreachable'}
    <p class="message" role="alert">{de.settings.offline}</p>
  {:else if phase === 'loading'}
    <p>{de.recipes.loading}</p>
  {:else}
    <form onsubmit={save} novalidate aria-labelledby="feed-title">
      <h3 id="feed-title">{de.connections.feedTitle}</h3>
      <p class="hint">{de.connections.feedHint}</p>
      <label>
        {de.connections.feedUrl}
        <input
          type="url"
          name="feed-url"
          bind:value={url}
          autocomplete="off"
          inputmode="url"
          maxlength="2000"
        />
      </label>
      {#if lastRead !== undefined}
        <p class={lastRead.error ? 'error' : 'state'} role="status">{lastRead.text}</p>
      {/if}
      <div class="button-row">
        <button
          use:tip={de.tips.settings.feedSave}
          type="submit"
          class="primary"
          disabled={disabled || url.trim() === ''}><Check />{de.connections.save}</button
        >
        {#if feed !== null}
          <button
            use:tip={de.tips.settings.feedFetchNow}
            type="button"
            class="secondary"
            {disabled}
            onclick={fetchNow}><Sync />{de.connections.fetchNow}</button
          >
          <button
            use:tip={de.tips.settings.feedRemove}
            type="button"
            class="danger"
            {disabled}
            onclick={remove}><Trash />{de.connections.remove}</button
          >
        {/if}
      </div>
      {#if message !== undefined}
        <p class={message.ok ? 'ok' : 'error'} role="alert">{message.text}</p>
      {/if}
    </form>
    <GoogleCalendarSection {offline} />
    <CaldavCalendarSection {offline} />
  {/if}
</section>

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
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
  .hint,
  .state {
    margin: 0;
    color: var(--muted);
  }
  .message,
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
