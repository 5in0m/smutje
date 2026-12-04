<!-- Logout with the question about unsent changes; under „Ich“ and in the settings, with tips (ADR-004, ADR-017, ADR-050). -->
<script lang="ts">
  import { sendJson } from '../api/client.ts';
  import { de, fill } from '../i18n/de.ts';
  import Close from '../icons/Close.svelte';
  import Logout from '../icons/Logout.svelte';
  import type { LocalStore } from '../local/store.ts';
  import type { DeviceState } from '../offline/device.ts';
  import { tip } from '../tip.ts';

  let {
    label,
    device,
    store,
    onLogout,
  }: { label: string; device: DeviceState; store: LocalStore; onLogout: () => void } = $props();

  let message = $state('');
  let dialog = $state<HTMLDialogElement>();

  function askLogout(): void {
    message = '';
    if (!navigator.onLine) {
      message = de.offline.readOnly;
      return;
    }
    if (device.pending > 0) dialog?.showModal();
    else void logout();
  }

  async function logout(): Promise<void> {
    dialog?.close();
    const result = await sendJson('POST', '/api/logout', {});
    if (result.ok || result.status === 401) {
      await store.clearAccount();
      onLogout();
    } else {
      message = result.status === 0 ? de.offline.readOnly : de.errors.network;
    }
  }
</script>

<button class="secondary" type="button" onclick={askLogout} use:tip={de.tips.me.logout}
  ><Logout />{label}</button
>
{#if message}<p class="message" role="alert">{message}</p>{/if}

<dialog bind:this={dialog} aria-labelledby="logout-pending">
  <p id="logout-pending">{fill(de.offline.logoutPending, { count: device.pending })}</p>
  <div class="actions">
    <button
      class="secondary"
      type="button"
      onclick={() => dialog?.close()}
      use:tip={de.tips.me.logoutNo}><Close />{de.offline.logoutNo}</button
    >
    <button type="button" class="danger" onclick={logout} use:tip={de.tips.me.logoutYes}
      ><Logout />{de.offline.logoutYes}</button
    >
  </div>
</dialog>

<style>
  .message {
    flex-basis: 100%;
    font-weight: 600;
  }
  dialog {
    max-width: 28rem;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
  }
</style>
