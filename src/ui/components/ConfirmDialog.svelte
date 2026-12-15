<!-- A yes/no question in a modal dialog: „Änderungen verwerfen?“, later „Löschen?“; `ask()` answers true or false (ADR-070). -->
<script lang="ts">
  import type { Component } from 'svelte';
  import { tip } from '../tip.ts';
  import Check from '../icons/Check.svelte';
  import Close from '../icons/Close.svelte';
  import Trash from '../icons/Trash.svelte';

  let {
    text,
    confirm,
    confirmTip,
    cancel,
    cancelTip,
    danger = false,
    confirmIcon = danger ? Trash : Check,
    cancelIcon = Close,
  }: {
    text: string;
    confirm: string;
    confirmTip: string;
    cancel: string;
    cancelTip: string;
    danger?: boolean;
    confirmIcon?: Component;
    cancelIcon?: Component;
  } = $props();

  const uid = $props.id();
  const id = `confirm-${uid}`;
  let dialog = $state<HTMLDialogElement>();
  let pending: Promise<boolean> | undefined;
  let settle: ((answer: boolean) => void) | undefined;

  /** Opens the dialog; resolves true on confirm, false on cancel or Esc. Asked twice, it answers once. */
  export function ask(): Promise<boolean> {
    if (pending !== undefined) return pending;
    pending = new Promise<boolean>((resolve) => {
      settle = resolve;
    });
    dialog?.showModal();
    return pending;
  }

  function answer(value: boolean): void {
    const done = settle;
    pending = undefined;
    settle = undefined;
    if (dialog?.open === true) dialog.close();
    done?.(value);
  }

  const ConfirmIcon = $derived(confirmIcon);
  const CancelIcon = $derived(cancelIcon);
</script>

<dialog
  bind:this={dialog}
  aria-labelledby={id}
  onclose={() => {
    // Chrome may send `close` to a dialog that is still open, e.g. right after back in the
    // browser; only a dialog that really closed (Esc) answers „no“.
    if (dialog?.open !== true) answer(false);
  }}
>
  <p {id}>{text}</p>
  <div class="dialog-actions">
    <button
      use:tip={cancelTip}
      class="secondary"
      type="button"
      onclick={() => {
        answer(false);
      }}><CancelIcon />{cancel}</button
    >
    <button
      use:tip={confirmTip}
      class={danger ? 'danger' : 'primary'}
      type="button"
      onclick={() => {
        answer(true);
      }}><ConfirmIcon />{confirm}</button
    >
  </div>
</dialog>

<style>
  dialog {
    max-width: 28rem;
  }
  .dialog-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
