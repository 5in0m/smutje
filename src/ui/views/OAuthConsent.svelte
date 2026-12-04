<!-- Page "Zugriff erlauben" under /oauth/authorize: checks the request of the assistant, shows name, account and return host, allows or denies and leads back; only with connection (ADR-052). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Check from '../icons/Check.svelte';
  import Close from '../icons/Close.svelte';
  import {
    authorizeCheckResponse,
    authorizeDecisionResponse,
    type AuthorizeCheckResponse,
  } from '../../domain/contract/oauth.ts';
  import { sendJson } from '../api/client.ts';
  import { de, fill } from '../i18n/de.ts';
  import { authorizeQuery, refusalText } from '../oauth-view.ts';

  let { onUnauthorized }: { onUnauthorized: () => void } = $props();

  type Ready = Extract<AuthorizeCheckResponse, { ok: true }>;
  type Phase =
    | { name: 'loading' }
    | { name: 'ready'; check: Ready }
    | { name: 'done' }
    | { name: 'refused'; text: string };

  const params = authorizeQuery(location.search);
  let phase = $state<Phase>({ name: 'loading' });
  let busy = $state(false);

  /** Leaves Smutje for the assistant; the address comes from the server, which checked it. */
  function leave(redirect: string): void {
    location.href = redirect;
  }

  /** 401 leads to the login and back; without an answer the page says it needs a connection. */
  function refuse(status: number, text: string): void {
    if (status === 401) {
      onUnauthorized();
      return;
    }
    phase = { name: 'refused', text: status === 0 ? de.oauth.offline : text };
  }

  async function check(): Promise<void> {
    const result = await sendJson(
      'POST',
      '/api/oauth/authorize/check',
      params,
      authorizeCheckResponse,
    );
    if (!result.ok) {
      refuse(result.status, result.status === 400 ? refusalText('invalid') : de.errors.network);
      return;
    }
    const answer = result.value;
    if (answer.ok) phase = { name: 'ready', check: answer };
    else if (answer.reason === 'redirect') leave(answer.redirect);
    else phase = { name: 'refused', text: refusalText(answer.reason) };
  }

  async function decide(allow: boolean): Promise<void> {
    busy = true;
    const result = await sendJson(
      'POST',
      '/api/oauth/authorize',
      { ...params, allow },
      authorizeDecisionResponse,
    );
    if (!result.ok) {
      busy = false;
      const known = Object.hasOwn(de.oauth.error, result.error);
      const fallback = result.status === 400 ? refusalText('invalid') : de.errors.network;
      refuse(
        result.status,
        known ? refusalText(result.error as keyof typeof de.oauth.error) : fallback,
      );
      return;
    }
    phase = { name: 'done' };
    leave(result.value.redirect);
  }

  void check();
</script>

<section aria-labelledby="oauth-title" class="page">
  <h2 id="oauth-title">{de.oauth.title}</h2>
  {#if phase.name === 'loading'}
    <p>{de.oauth.loading}</p>
  {:else if phase.name === 'ready'}
    <p>{fill(de.oauth.intro, { client: phase.check.clientName })}</p>
    <p>{fill(de.oauth.account, { login: phase.check.login })}</p>
    <p>{fill(de.oauth.redirect, { host: phase.check.redirectHost })}</p>
    {#if phase.check.loopback}
      <p class="warning" role="note">
        {fill(de.oauth.loopback, { host: phase.check.redirectHost })}
      </p>
    {/if}
    <div class="button-row">
      <button
        use:tip={de.tips.oauth.allow}
        type="button"
        class="primary"
        disabled={busy}
        onclick={() => decide(true)}><Check />{de.oauth.allow}</button
      >
      <button
        use:tip={de.tips.oauth.deny}
        type="button"
        class="secondary"
        disabled={busy}
        onclick={() => decide(false)}><Close />{de.oauth.deny}</button
      >
    </div>
  {:else if phase.name === 'done'}
    <p class="ok" role="status">{de.oauth.done}</p>
  {:else}
    <p class="message" role="alert">{phase.text}</p>
    <p><a href="/">{de.oauth.toToday}</a></p>
  {/if}
</section>

<style>
  .warning {
    padding: 0.75rem 1rem;
    border-left: 4px solid var(--danger);
    border-radius: var(--radius);
    background: var(--surface);
    font-weight: 600;
  }
  .ok {
    color: var(--primary);
    font-weight: 600;
  }
</style>
