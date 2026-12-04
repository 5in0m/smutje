<!-- Dialog with one text field for a note: the note of a step or „Unsere Notizen“ (N1, ADR-020). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Close from '../icons/Close.svelte';
  import Check from '../icons/Check.svelte';
  import { de } from '../i18n/de.ts';

  let {
    title,
    initial,
    max,
    busy,
    onSave,
    onClose,
  }: {
    title: string;
    initial: string;
    max: number;
    busy: boolean;
    onSave: (text: string) => void;
    onClose: () => void;
  } = $props();

  let text = $state('');
  let dialog = $state<HTMLDialogElement | undefined>(undefined);

  $effect(() => {
    text = initial;
    dialog?.showModal();
  });
</script>

<dialog bind:this={dialog} aria-labelledby="note-title" onclose={onClose}>
  <form
    onsubmit={(event) => {
      event.preventDefault();
      onSave(text);
    }}
  >
    <h3 id="note-title">{title}</h3>
    <textarea bind:value={text} name="note" rows="5" maxlength={max} aria-label={title}></textarea>
    <div class="button-row actions">
      <button use:tip={de.tips.common.save} type="submit" class="primary" disabled={busy}
        ><Check />{de.notes.save}</button
      >
      <button
        use:tip={de.tips.common.cancel}
        type="button"
        class="secondary"
        onclick={() => dialog?.close()}><Close />{de.plan.cancel}</button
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
  .actions {
    margin-top: var(--space-2);
  }
</style>
