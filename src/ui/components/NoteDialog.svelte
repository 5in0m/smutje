<!-- Dialog with one text field for a note: the note of a step or „Unsere Notizen“ (N1, ADR-020). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Close from '../icons/Close.svelte';
  import Check from '../icons/Check.svelte';
  import { onMount } from 'svelte';
  import { de } from '../i18n/de.ts';
  import { askLeave, setLeaveGuard } from '../leave-guard.ts';

  let {
    title,
    initial,
    max,
    busy,
    message,
    onSave,
    onClose,
  }: {
    title: string;
    initial: string;
    max: number;
    busy: boolean;
    /** Why saving failed; the dialog stays open with the text (Q8). */
    message?: string | undefined;
    onSave: (text: string) => void;
    onClose: () => void;
  } = $props();

  let text = $state('');
  let dialog = $state<HTMLDialogElement | undefined>(undefined);

  // Seeded once: a reload of the recipe after a conflict must not wipe what was typed.
  // svelte-ignore state_referenced_locally
  const opened = initial;
  const dirty = $derived(text !== opened);
  $effect(() => {
    setLeaveGuard(dirty ? askLeave : undefined);
  });
  $effect(() => () => {
    setLeaveGuard(undefined);
  });

  onMount(() => {
    text = opened;
    dialog?.showModal();
  });

  /** „Abbrechen“ and Esc: ask first when the text was changed (ADR-070). */
  async function requestClose(): Promise<void> {
    if (dirty && !(await askLeave())) return;
    setLeaveGuard(undefined);
    dialog?.close();
  }
</script>

<dialog
  bind:this={dialog}
  aria-labelledby="note-title"
  onclose={onClose}
  oncancel={(event) => {
    event.preventDefault();
    void requestClose();
  }}
>
  <form
    onsubmit={(event) => {
      event.preventDefault();
      onSave(text);
    }}
  >
    <h3 id="note-title">{title}</h3>
    <textarea bind:value={text} name="note" rows="5" maxlength={max} aria-label={title}></textarea>
    {#if message !== undefined}<p class="error" role="alert">{message}</p>{/if}
    <div class="button-row actions">
      <button use:tip={de.tips.common.save} type="submit" class="primary" disabled={busy}
        ><Check />{de.notes.save}</button
      >
      <button use:tip={de.tips.common.cancel} type="button" class="secondary" onclick={requestClose}
        ><Close />{de.plan.cancel}</button
      >
    </div>
  </form>
</dialog>

<style>
  dialog {
    width: min(30rem, calc(100vw - 2rem));
  }
  textarea {
    width: 100%;
  }
  .error {
    margin: var(--space-2) 0 0;
    color: var(--danger);
    font-weight: 600;
  }
  .actions {
    margin-top: var(--space-2);
  }
</style>
