<!-- Page "Mein Konto": change the own name (undoable) and password, log out on every device with confirmation; only with connection (ADR-004). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Logout from '../icons/Logout.svelte';
  import Close from '../icons/Close.svelte';
  import Key from '../icons/Key.svelte';
  import Check from '../icons/Check.svelte';
  import { untrack } from 'svelte';
  import { listPeopleResponse, renamePersonResponse } from '../../domain/contract/accounts.ts';
  import type { MeResponse } from '../../domain/contract/auth.ts';
  import { failureText, newPasswordProblem } from '../accounts.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import { de } from '../i18n/de.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import { track } from '../track.ts';

  type Message = { text: string; ok: boolean };

  let {
    me,
    store,
    offline,
    reloadKey,
    notify,
    onLogout,
  }: {
    me: MeResponse;
    store: LocalStore;
    offline: boolean;
    reloadKey: number;
    notify: Notify;
    onLogout: () => void;
  } = $props();

  let phase = $state<'loading' | 'ready' | 'unreachable'>('loading');
  let name = $state('');
  let version = $state(0);
  let current = $state('');
  let next = $state('');
  let repeat = $state('');
  let busy = $state(false);
  let nameMessage = $state<Message | undefined>(undefined);
  let passwordMessage = $state<Message | undefined>(undefined);
  let logoutMessage = $state<string | undefined>(undefined);
  let dialog = $state<HTMLDialogElement>();

  async function load(): Promise<void> {
    const result = await getJson('/api/people', listPeopleResponse);
    const own = result.ok
      ? result.value.people.find((person) => person.id === me.person.id)
      : undefined;
    if (own === undefined) {
      phase = 'unreachable';
      return;
    }
    name = own.name;
    version = own.version;
    phase = 'ready';
  }

  $effect(() => {
    track(reloadKey);
    if (!offline) untrack(() => void load());
  });

  /** Empty name on submit: the message stands at the field, nothing is sent (Q9). */
  let nameEmpty = $state(false);

  async function saveName(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    nameEmpty = name.trim() === '';
    if (nameEmpty) return;
    busy = true;
    nameMessage = undefined;
    const result = await sendJson(
      'PUT',
      `/api/people/${encodeURIComponent(me.person.id)}`,
      { name: name.trim(), version },
      renamePersonResponse,
    );
    busy = false;
    if (!result.ok) {
      nameMessage = { text: failureText(result), ok: false };
      return;
    }
    version = result.value.version;
    notify(de.undo.saved, result.value.tx);
  }

  async function savePassword(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const problem = newPasswordProblem(next, repeat);
    if (problem !== undefined) {
      passwordMessage = { text: problem, ok: false };
      return;
    }
    busy = true;
    passwordMessage = undefined;
    const result = await sendJson('PUT', '/api/me/password', { current, next });
    busy = false;
    if (!result.ok) {
      passwordMessage = { text: failureText(result), ok: false };
      return;
    }
    current = '';
    next = '';
    repeat = '';
    passwordMessage = { text: de.myAccount.passwordChanged, ok: true };
  }

  async function logoutEverywhere(): Promise<void> {
    dialog?.close();
    busy = true;
    logoutMessage = undefined;
    const result = await sendJson('POST', '/api/me/logout-everywhere', {});
    busy = false;
    if (result.ok || result.status === 401) {
      await store.clearAccount();
      onLogout();
    } else {
      logoutMessage = failureText(result);
    }
  }

  const disabled = $derived(busy || offline);
</script>

<section aria-labelledby="me-title" class="page">
  <h2 id="me-title">{de.myAccount.title}</h2>

  {#if offline || phase === 'unreachable'}
    <p class="message" role="alert">{de.settings.offline}</p>
  {:else if phase === 'loading'}
    <p>{de.recipes.loading}</p>
  {:else}
    <p class="hint">{me.account.login}</p>

    <form onsubmit={saveName} novalidate>
      <label for="me-name">{de.myAccount.name}</label>
      <input
        id="me-name"
        type="text"
        bind:value={name}
        maxlength="60"
        autocomplete="name"
        oninput={() => (nameEmpty = false)}
        aria-invalid={nameEmpty ? 'true' : undefined}
        aria-describedby={nameEmpty ? 'me-name-error' : undefined}
      />
      {#if nameEmpty}<p id="me-name-error" class="error">{de.findings.too_small}</p>{/if}
      <div class="button-row">
        <button use:tip={de.tips.me.saveName} type="submit" class="primary" {disabled}
          ><Check />
          {de.myAccount.saveName}
        </button>
      </div>
      {#if nameMessage !== undefined}
        <p class="error" role="alert">{nameMessage.text}</p>
      {/if}
    </form>

    <form onsubmit={savePassword} novalidate>
      <h3>{de.myAccount.password}</h3>
      <label for="me-current">{de.myAccount.current}</label>
      <input id="me-current" type="password" bind:value={current} autocomplete="current-password" />
      <label for="me-next">{de.myAccount.next}</label>
      <input id="me-next" type="password" bind:value={next} autocomplete="new-password" />
      <label for="me-repeat">{de.myAccount.repeat}</label>
      <input id="me-repeat" type="password" bind:value={repeat} autocomplete="new-password" />
      <div class="button-row">
        <button
          use:tip={de.tips.me.password}
          type="submit"
          class="primary"
          disabled={disabled || current === '' || next === '' || repeat === ''}
          ><Key />
          {de.myAccount.password}
        </button>
      </div>
      {#if passwordMessage !== undefined}
        <p
          class={passwordMessage.ok ? 'ok' : 'error'}
          role={passwordMessage.ok ? 'status' : 'alert'}
        >
          {passwordMessage.text}
        </p>
      {/if}
    </form>

    <div class="logout">
      <button
        use:tip={de.tips.me.logoutEverywhere}
        type="button"
        class="danger"
        {disabled}
        onclick={() => dialog?.showModal()}
        ><Logout />
        {de.myAccount.logoutEverywhere}
      </button>
      {#if logoutMessage !== undefined}<p class="error" role="alert">{logoutMessage}</p>{/if}
    </div>
  {/if}
</section>

<dialog bind:this={dialog} aria-labelledby="me-logout-confirm">
  <p id="me-logout-confirm">{de.myAccount.logoutEverywhereConfirm}</p>
  <div class="button-row">
    <button
      use:tip={de.tips.common.cancel}
      class="secondary"
      type="button"
      onclick={() => dialog?.close()}><Close />{de.editor.cancel}</button
    >
    <button
      use:tip={de.tips.me.logoutEverywhereYes}
      type="button"
      class="danger"
      onclick={logoutEverywhere}
      ><Logout />
      {de.myAccount.logoutEverywhere}
    </button>
  </div>
</dialog>

<style>
  form,
  .logout {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin-top: 1.5rem;
  }
  h3 {
    margin: 0;
    font-size: 1.05rem;
  }
  .hint {
    margin: 0;
    color: var(--muted);
  }
  .logout button {
    width: auto;
    align-self: flex-start;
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
