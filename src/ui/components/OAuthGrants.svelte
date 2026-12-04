<!-- Connections per login on the page "Schlüssel": own ones (admin: all) with name and dates, revoke with confirmation; missing when OAuth is off (ADR-052). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Trash from '../icons/Trash.svelte';
  import Close from '../icons/Close.svelte';
  import { untrack } from 'svelte';
  import { listGrantsResponse, type GrantView } from '../../domain/contract/oauth.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import { de, fill } from '../i18n/de.ts';
  import { grantDetails } from '../oauth-view.ts';

  type Message = { text: string; ok: boolean };

  let { isAdmin, offline }: { isAdmin: boolean; offline: boolean } = $props();

  let phase = $state<'loading' | 'ready' | 'off' | 'unreachable'>('loading');
  let grants = $state<GrantView[]>([]);
  let busy = $state(false);
  let message = $state<Message | undefined>(undefined);
  let revoking = $state<GrantView | undefined>(undefined);
  let dialog = $state<HTMLDialogElement>();

  async function load(): Promise<void> {
    const result = await getJson('/api/oauth/grants', listGrantsResponse);
    if (result.ok) {
      grants = result.value.grants;
      phase = 'ready';
    } else {
      phase = result.status === 404 ? 'off' : 'unreachable';
    }
  }

  $effect(() => {
    if (!offline) untrack(() => void load());
  });

  function askRevoke(grant: GrantView): void {
    revoking = grant;
    dialog?.showModal();
  }

  async function revoke(): Promise<void> {
    dialog?.close();
    const grant = revoking;
    if (grant === undefined) return;
    busy = true;
    message = undefined;
    const result = await sendJson(
      'DELETE',
      `/api/oauth/grants/${encodeURIComponent(grant.id)}`,
      {},
    );
    busy = false;
    if (result.ok || result.status === 404) {
      grants = grants.filter((entry) => entry.id !== grant.id);
      message = { text: de.keys.revoked, ok: true };
    } else {
      message = { text: de.errors.network, ok: false };
    }
  }

  const disabled = $derived(busy || offline);
</script>

{#if phase === 'ready'}
  <section aria-labelledby="grants-title" class="grants">
    <h3 id="grants-title">{de.keys.grants}</h3>
    {#if message !== undefined}
      <p class={message.ok ? 'ok' : 'error'} role={message.ok ? 'status' : 'alert'}>
        {message.text}
      </p>
    {/if}
    {#if grants.length === 0}
      <p class="hint">{de.keys.grantsEmpty}</p>
    {:else}
      <ul aria-label={de.keys.grants}>
        {#each grants as grant (grant.id)}
          <li>
            <div class="grant">
              <span class="name">{grant.clientName}</span>
              <span class="details">{grantDetails(grant, isAdmin).join(' · ')}</span>
            </div>
            <button
              use:tip={de.tips.keys.revokeGrant}
              type="button"
              class="danger"
              {disabled}
              onclick={() => {
                askRevoke(grant);
              }}
              ><Trash />
              {de.keys.revoke}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
{/if}

<dialog bind:this={dialog} aria-labelledby="grant-revoke-confirm">
  <p id="grant-revoke-confirm">
    {fill(de.keys.grantRevokeConfirm, { name: revoking?.clientName ?? '' })}
  </p>
  <div class="button-row">
    <button
      use:tip={de.tips.common.cancel}
      class="secondary"
      type="button"
      onclick={() => dialog?.close()}><Close />{de.editor.cancel}</button
    >
    <button use:tip={de.tips.keys.revokeGrant} type="button" class="danger" onclick={revoke}
      ><Trash />{de.keys.revoke}</button
    >
  </div>
</dialog>

<style>
  .grants {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin-top: 1.5rem;
  }
  h3 {
    margin: 0;
    font-size: 1.05rem;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 1rem;
    padding: 0.75rem 1rem;
    border-radius: var(--radius);
    background: var(--surface);
  }
  .grant {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    min-width: 0;
  }
  .name {
    font-weight: 600;
  }
  .details,
  .hint {
    color: var(--muted);
    overflow-wrap: anywhere;
  }
  .hint,
  .ok,
  .error {
    margin: 0;
  }
  .ok,
  .error {
    font-weight: 600;
  }
  .error {
    color: var(--danger);
  }
  .ok {
    color: var(--primary);
  }
  li button {
    width: auto;
  }
  dialog {
    max-width: 28rem;
  }
</style>
