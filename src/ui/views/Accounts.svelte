<!-- Page "Konten" (admin): accounts with login, role and „du“, create with the one-time password once in a box, reset, role and remove with confirmation; the own row only changes its role; only with connection (ADR-004, ADR-032). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Close from '../icons/Close.svelte';
  import Plus from '../icons/Plus.svelte';
  import Trash from '../icons/Trash.svelte';
  import Key from '../icons/Key.svelte';
  import Person from '../icons/Person.svelte';
  import Copy from '../icons/Copy.svelte';
  import { untrack } from 'svelte';
  import {
    createAccountResponse,
    listAccountsResponse,
    passwordResponse,
    type AccountView,
  } from '../../domain/contract/accounts.ts';
  import { LOGIN_PATTERN } from '../../domain/contract/auth.ts';
  import type { Role } from '../../domain/ports.ts';
  import { accountDetails, failureText } from '../accounts.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import { de, fill } from '../i18n/de.ts';

  type Message = { text: string; ok: boolean };
  type Pending = { action: 'reset' | 'remove'; account: AccountView };

  let { offline }: { offline: boolean } = $props();

  let phase = $state<'loading' | 'ready' | 'unreachable'>('loading');
  let accounts = $state<AccountView[]>([]);
  let login = $state('');
  let name = $state('');
  let busy = $state(false);
  let oneTime = $state<{ login: string; password: string } | undefined>(undefined);
  let copied = $state(false);
  let message = $state<Message | undefined>(undefined);
  let pending = $state<Pending | undefined>(undefined);
  let dialog = $state<HTMLDialogElement>();
  let passwordField = $state<HTMLInputElement>();

  async function load(): Promise<void> {
    const result = await getJson('/api/accounts', listAccountsResponse);
    if (!result.ok) {
      phase = 'unreachable';
      return;
    }
    accounts = result.value.accounts;
    phase = 'ready';
  }

  $effect(() => {
    if (!offline) untrack(() => void load());
  });

  function start(): void {
    busy = true;
    message = undefined;
    oneTime = undefined;
    copied = false;
  }

  /** Empty name on submit: the message stands at the field, nothing is sent (Q9). */
  let nameEmpty = $state(false);

  async function create(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const wanted = login.trim().toLowerCase();
    nameEmpty = name.trim() === '';
    const loginBad = !LOGIN_PATTERN.test(wanted);
    if (loginBad) message = { text: de.errors.loginInvalid, ok: false };
    if (loginBad || nameEmpty) return;
    start();
    const result = await sendJson(
      'POST',
      '/api/accounts',
      { login: wanted, name: name.trim() },
      createAccountResponse,
    );
    busy = false;
    if (!result.ok) {
      message = { text: failureText(result), ok: false };
      return;
    }
    oneTime = { login: result.value.account.login, password: result.value.password };
    login = '';
    name = '';
    await load();
  }

  async function setRole(account: AccountView, role: Role): Promise<void> {
    start();
    const result = await sendJson('PUT', `/api/accounts/${encodeURIComponent(account.id)}/role`, {
      role,
    });
    busy = false;
    if (!result.ok) {
      message = { text: failureText(result), ok: false };
      return;
    }
    // Without admin this page is closed; a reload shows the settings with the new role.
    if (account.isSelf) window.location.assign('/einstellungen');
    else await load();
  }

  function ask(action: Pending['action'], account: AccountView): void {
    pending = { action, account };
    dialog?.showModal();
  }

  async function confirm(): Promise<void> {
    dialog?.close();
    const current = pending;
    if (current === undefined) return;
    const path = `/api/accounts/${encodeURIComponent(current.account.id)}`;
    start();
    if (current.action === 'reset') {
      const result = await sendJson('POST', `${path}/reset-password`, {}, passwordResponse);
      busy = false;
      if (result.ok) oneTime = { login: current.account.login, password: result.value.password };
      else message = { text: failureText(result), ok: false };
      return;
    }
    const result = await sendJson('DELETE', path, {});
    busy = false;
    if (!result.ok && result.status !== 404) {
      message = { text: failureText(result), ok: false };
      return;
    }
    await load();
  }

  async function copy(): Promise<void> {
    if (oneTime === undefined) return;
    try {
      await navigator.clipboard.writeText(oneTime.password);
      copied = true;
    } catch {
      // Without clipboard the text is selected, so that it can be copied by hand.
      passwordField?.select();
    }
  }

  const disabled = $derived(busy || offline);
  const question = $derived(
    pending === undefined
      ? ''
      : fill(pending.action === 'reset' ? de.accounts.resetConfirm : de.accounts.removeConfirm, {
          login: pending.account.login,
        }),
  );
</script>

<section aria-labelledby="accounts-title" class="page">
  <h2 id="accounts-title">{de.accounts.title}</h2>

  {#if offline || phase === 'unreachable'}
    <p class="message" role="alert">{de.accounts.offline}</p>
  {:else if phase === 'loading'}
    <p>{de.recipes.loading}</p>
  {:else}
    <p>{de.accounts.intro}</p>

    {#if oneTime !== undefined}
      <div class="secret">
        <h3>
          <label for="account-password"
            >{fill(de.accounts.password, { login: oneTime.login })}</label
          >
        </h3>
        <input
          id="account-password"
          bind:this={passwordField}
          type="text"
          readonly
          value={oneTime.password}
          autocomplete="off"
          spellcheck="false"
          aria-describedby="password-warning"
        />
        <p class="warning" id="password-warning">{de.accounts.passwordWarning}</p>
        <div class="button-row">
          <button use:tip={de.tips.settings.copy} type="button" class="primary" onclick={copy}
            ><Copy />{de.keys.copy}</button
          >
          {#if copied}<p class="ok" role="status">{de.keys.copied}</p>{/if}
        </div>
      </div>
    {/if}

    {#if message !== undefined}
      <p class={message.ok ? 'ok' : 'error'} role={message.ok ? 'status' : 'alert'}>
        {message.text}
      </p>
    {/if}

    <ul aria-label={de.accounts.title}>
      {#each accounts as account (account.id)}
        <li>
          <div class="account">
            <span class="name">{account.name}</span>
            <span class="details">{accountDetails(account).join(' · ')}</span>
          </div>
          <div class="button-row">
            {#if account.role === 'admin'}
              <button
                use:tip={de.tips.settings.makeMember}
                class="secondary"
                type="button"
                {disabled}
                onclick={() => setRole(account, 'member')}
                ><Person />
                {de.accounts.makeMember}
              </button>
            {:else}
              <button
                use:tip={de.tips.settings.makeAdmin}
                class="secondary"
                type="button"
                {disabled}
                onclick={() => setRole(account, 'admin')}
                ><Key />
                {de.accounts.makeAdmin}
              </button>
            {/if}
            {#if !account.isSelf}
              <button
                use:tip={de.tips.settings.resetPassword}
                class="secondary"
                type="button"
                {disabled}
                onclick={() => {
                  ask('reset', account);
                }}
                ><Key />
                {de.accounts.resetPassword}
              </button>
              <button
                use:tip={de.tips.settings.removeAccount}
                type="button"
                class="danger"
                {disabled}
                onclick={() => {
                  ask('remove', account);
                }}
                ><Trash />
                {de.accounts.remove}
              </button>
            {/if}
          </div>
        </li>
      {/each}
    </ul>

    <form onsubmit={create} novalidate>
      <h3>{de.accounts.create}</h3>
      <label for="account-login">{de.accounts.login}</label>
      <input
        id="account-login"
        type="text"
        bind:value={login}
        name="login"
        maxlength="40"
        autocomplete="off"
        autocapitalize="none"
        spellcheck="false"
      />
      <label for="account-name">{de.accounts.name}</label>
      <input
        id="account-name"
        type="text"
        bind:value={name}
        name="name"
        maxlength="60"
        autocomplete="off"
        oninput={() => (nameEmpty = false)}
        aria-invalid={nameEmpty ? 'true' : undefined}
        aria-describedby={nameEmpty ? 'account-name-error' : undefined}
      />
      {#if nameEmpty}<p id="account-name-error" class="error">{de.findings.too_small}</p>{/if}
      <div class="button-row">
        <button use:tip={de.tips.settings.createAccount} type="submit" class="primary" {disabled}
          ><Plus />
          {de.accounts.create}
        </button>
      </div>
    </form>
  {/if}
</section>

<dialog bind:this={dialog} aria-labelledby="account-confirm">
  <p id="account-confirm">{question}</p>
  <div class="button-row">
    <button
      use:tip={de.tips.common.cancel}
      class="secondary"
      type="button"
      onclick={() => dialog?.close()}><Close />{de.editor.cancel}</button
    >
    <button
      use:tip={de.tips.settings.confirmAccount}
      type="button"
      class="danger"
      onclick={confirm}
    >
      {pending?.action === 'reset' ? de.accounts.resetPassword : de.accounts.remove}
    </button>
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
  #account-password {
    font-family: ui-monospace, monospace;
  }
  .warning {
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
  .account {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    min-width: 0;
  }
  .name {
    font-weight: 600;
  }
  .details {
    color: var(--muted);
    overflow-wrap: anywhere;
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
