<!-- Page "Schlüssel": own keys (admin: all) with hint and dates, create from a template (calendar feed with its options and address, T2; Reminders with its two addresses, T8), the secret once in a box, revoke with confirmation, the connections per login, the areas AI assistants may read; only with connection (ADR-032, ADR-036, ADR-052). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Trash from '../icons/Trash.svelte';
  import Close from '../icons/Close.svelte';
  import Plus from '../icons/Plus.svelte';
  import Copy from '../icons/Copy.svelte';
  import { untrack } from 'svelte';
  import type { MeResponse } from '../../domain/contract/auth.ts';
  import {
    createKeyResponse,
    listKeysResponse,
    type ApiKeyView,
  } from '../../domain/contract/keys.ts';
  import { invalidResponse } from '../../domain/contract/recipes.ts';
  import { API_KEY_TEMPLATES, type ApiKeyTemplate } from '../../domain/auth/api-keys.ts';
  import { isAssistantTemplate, keyDetails, mcpAddress, templateText } from '../api-keys.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import AssistantAreas from '../components/AssistantAreas.svelte';
  import CalendarFeedAddress from '../components/CalendarFeedAddress.svelte';
  import CalendarOptionsFields from '../components/CalendarOptionsFields.svelte';
  import RemindersAddresses from '../components/RemindersAddresses.svelte';
  import { defaultCalendarOptions } from '../calendar-export.ts';
  import type { CalendarOptions } from '../../domain/calendar/options.ts';
  import OAuthGrants from '../components/OAuthGrants.svelte';
  import { de, fill } from '../i18n/de.ts';

  type Message = { text: string; ok: boolean };

  let { me, offline }: { me: MeResponse; offline: boolean } = $props();

  const isAdmin = $derived(me.account.role === 'admin');
  const templates = Object.keys(API_KEY_TEMPLATES) as ApiKeyTemplate[];

  let phase = $state<'loading' | 'ready' | 'unreachable'>('loading');
  let keys = $state<ApiKeyView[]>([]);
  let name = $state('');
  let template = $state<ApiKeyTemplate>('shortcut-import');
  let feedOptions = $state<CalendarOptions>(defaultCalendarOptions());
  let busy = $state(false);
  let secret = $state<string | undefined>(undefined);
  let secretTemplate = $state<string>('');
  let copied = $state(false);
  let addressCopied = $state(false);
  const address = mcpAddress(location.origin);
  let message = $state<Message | undefined>(undefined);
  let revoking = $state<ApiKeyView | undefined>(undefined);
  let dialog = $state<HTMLDialogElement>();
  let secretField = $state<HTMLInputElement>();
  let addressField = $state<HTMLInputElement>();

  async function load(): Promise<void> {
    const result = await getJson('/api/keys', listKeysResponse);
    if (!result.ok) {
      phase = 'unreachable';
      return;
    }
    keys = result.value.keys;
    phase = 'ready';
  }

  $effect(() => {
    if (!offline) untrack(() => void load());
  });

  async function create(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    busy = true;
    message = undefined;
    secret = undefined;
    copied = false;
    addressCopied = false;
    const result = await sendJson(
      'POST',
      '/api/keys',
      template === 'calendar-feed'
        ? { name: name.trim(), template, options: feedOptions }
        : { name: name.trim(), template },
      createKeyResponse,
    );
    busy = false;
    if (result.ok) {
      secret = result.value.secret;
      secretTemplate = result.value.key.template;
      name = '';
      feedOptions = defaultCalendarOptions();
      await load();
      return;
    }
    const invalid = invalidResponse.safeParse(result.body);
    const code = invalid.success ? invalid.data.findings[0]?.code : undefined;
    message = {
      text:
        code === 'too-many-keys'
          ? de.keys.tooMany
          : code === undefined
            ? de.errors.network
            : de.findings.other,
      ok: false,
    };
  }

  async function copy(): Promise<void> {
    if (secret === undefined) return;
    try {
      await navigator.clipboard.writeText(secret);
      copied = true;
    } catch {
      // Without clipboard the text is selected, so that it can be copied by hand.
      secretField?.select();
    }
  }

  async function copyAddress(): Promise<void> {
    try {
      await navigator.clipboard.writeText(address);
      addressCopied = true;
    } catch {
      addressField?.select();
    }
  }

  function askRevoke(key: ApiKeyView): void {
    revoking = key;
    dialog?.showModal();
  }

  async function revoke(): Promise<void> {
    dialog?.close();
    const key = revoking;
    if (key === undefined) return;
    busy = true;
    message = undefined;
    const result = await sendJson('DELETE', `/api/keys/${encodeURIComponent(key.id)}`, {});
    busy = false;
    if (result.ok || result.status === 404) {
      keys = keys.filter((entry) => entry.id !== key.id);
      message = { text: de.keys.revoked, ok: true };
    } else {
      message = { text: de.errors.network, ok: false };
    }
  }

  const disabled = $derived(busy || offline);
</script>

<section aria-labelledby="keys-title" class="page">
  <h2 id="keys-title">{de.keys.title}</h2>

  {#if offline || phase === 'unreachable'}
    <p class="message" role="alert">{de.keys.offline}</p>
  {:else if phase === 'loading'}
    <p>{de.recipes.loading}</p>
  {:else}
    <p>{de.keys.intro}</p>

    {#if secret !== undefined}
      <div class="secret">
        <h3><label for="key-secret">{de.keys.created}</label></h3>
        <input
          id="key-secret"
          bind:this={secretField}
          type="text"
          readonly
          value={secret}
          autocomplete="off"
          spellcheck="false"
          aria-describedby="secret-warning"
        />
        <p class="warning" id="secret-warning">{de.keys.createdWarning}</p>
        <div class="button-row">
          <button use:tip={de.tips.settings.copy} type="button" class="primary" onclick={copy}
            ><Copy />{de.keys.copy}</button
          >
          {#if copied}<p class="ok" role="status">{de.keys.copied}</p>{/if}
        </div>
        {#if secretTemplate === 'calendar-feed'}
          <CalendarFeedAddress {secret} />
        {/if}
        {#if secretTemplate === 'reminders'}
          <RemindersAddresses />
        {/if}
        {#if isAssistantTemplate(secretTemplate)}
          <h3><label for="key-address">{de.keys.mcpAddress}</label></h3>
          <input
            id="key-address"
            bind:this={addressField}
            type="text"
            readonly
            value={address}
            autocomplete="off"
            spellcheck="false"
            aria-describedby="address-hint"
          />
          <p id="address-hint">{de.keys.mcpHint}</p>
          <div class="button-row">
            <button
              use:tip={de.tips.settings.copyAddress}
              type="button"
              class="secondary"
              onclick={copyAddress}><Copy />{de.keys.copy}</button
            >
            {#if addressCopied}<p class="ok" role="status">{de.keys.copied}</p>{/if}
          </div>
        {/if}
      </div>
    {/if}

    <form onsubmit={create} novalidate>
      <label for="key-name">{de.keys.name}</label>
      <input
        id="key-name"
        type="text"
        bind:value={name}
        name="name"
        maxlength="60"
        autocomplete="off"
        placeholder={de.keys.namePlaceholder}
      />
      <label for="key-template">{de.keys.template}</label>
      <select id="key-template" bind:value={template} name="template">
        {#each templates as option (option)}
          <option value={option}>{templateText(option)}</option>
        {/each}
      </select>
      {#if isAssistantTemplate(template)}
        <p class="hint privacy">{de.keys.assistantPrivacy}</p>
      {/if}
      {#if template === 'calendar-feed'}
        <CalendarOptionsFields bind:options={feedOptions} idPrefix="feed" />
      {/if}
      <div class="button-row">
        <button
          use:tip={de.tips.settings.createKey}
          type="submit"
          class="primary"
          disabled={disabled ||
            name.trim() === '' ||
            (template === 'calendar-feed' && feedOptions.categories.length === 0)}
          ><Plus />
          {de.keys.create}
        </button>
      </div>
    </form>

    {#if message !== undefined}
      <p class={message.ok ? 'ok' : 'error'} role={message.ok ? 'status' : 'alert'}>
        {message.text}
      </p>
    {/if}

    {#if keys.length === 0}
      <p class="hint">{de.keys.empty}</p>
    {:else}
      <ul aria-label={de.keys.title}>
        {#each keys as key (key.id)}
          <li>
            <div class="key">
              <span class="name">{key.name}</span>
              <span class="details">{keyDetails(key, isAdmin).join(' · ')}</span>
            </div>
            <button
              use:tip={de.tips.settings.revokeKey}
              type="button"
              class="danger"
              {disabled}
              onclick={() => {
                askRevoke(key);
              }}
              ><Trash />
              {de.keys.revoke}
            </button>
          </li>
        {/each}
      </ul>
    {/if}

    <OAuthGrants {isAdmin} {offline} />

    <AssistantAreas {isAdmin} {offline} />
  {/if}
</section>

<dialog bind:this={dialog} aria-labelledby="key-revoke-confirm">
  <p id="key-revoke-confirm">{fill(de.keys.revokeConfirm, { name: revoking?.name ?? '' })}</p>
  <div class="button-row">
    <button
      use:tip={de.tips.common.cancel}
      class="secondary"
      type="button"
      onclick={() => dialog?.close()}><Close />{de.editor.cancel}</button
    >
    <button use:tip={de.tips.settings.revokeKeyYes} type="button" class="danger" onclick={revoke}
      ><Trash />{de.keys.revoke}</button
    >
  </div>
</dialog>

<style>
  form,
  .secret {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin-top: 1.5rem;
  }
  .secret {
    padding: 0.75rem 1rem;
    border-left: 4px solid var(--primary);
    border-radius: var(--radius);
    background: var(--surface);
  }
  h3 {
    margin: 0;
    font-size: 1.05rem;
  }
  h3 label {
    display: block;
  }
  .hint.privacy {
    margin: 0;
  }
  #key-secret,
  #key-address {
    font-family: ui-monospace, monospace;
  }
  .warning,
  #address-hint {
    margin: 0;
    font-weight: 600;
  }
  ul {
    margin: 1.5rem 0 0;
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
  .key {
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
  .hint {
    margin: 1.5rem 0 0;
  }
  li button {
    width: auto;
  }
  .ok,
  .error,
  .message {
    margin: 0;
    font-weight: 600;
  }
  .error {
    color: var(--danger);
  }
  .ok {
    color: var(--primary);
  }
  dialog {
    max-width: 28rem;
  }
</style>
