<!-- „Nach dem Kochen notieren“: text, the AI's changes as „vorher/nachher“ to accept one by one, or the text as note without AI (N2, ADR-020, ADR-029). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Check from '../icons/Check.svelte';
  import Close from '../icons/Close.svelte';
  import Sparkle from '../icons/Sparkle.svelte';
  import type { NoteChange } from '../../domain/ai/note-tasks.ts';
  import {
    cookNotesPreviewResponse,
    type CookNotesPreview,
  } from '../../domain/contract/cook-notes.ts';
  import { writeResponse } from '../../domain/contract/recipes.ts';
  import { NOTE_TEXT_MAX } from '../../domain/ai/note-tasks.ts';
  import type { Settings } from '../../domain/model/schema.ts';
  import { sendJson } from '../api/client.ts';
  import {
    acceptedChanges,
    changeCards,
    displayFactor,
    type ChangeCard,
    type Decision,
  } from '../cook-notes.ts';
  import { de, fill } from '../i18n/de.ts';

  let {
    recipeId,
    version,
    aiReady,
    settings,
    onSaved,
    onClose,
  }: {
    recipeId: string;
    /** Version of the recipe on the device; „Als Notiz speichern“ sends it. */
    version: number;
    aiReady: boolean;
    settings: Pick<Settings, 'householdPersons' | 'scaling'>;
    onSaved: (message: string, tx: number) => Promise<void>;
    onClose: () => void;
  } = $props();

  let text = $state('');
  let busy = $state<'' | 'ask' | 'apply' | 'note'>('');
  let error = $state('');
  let preview = $state<Extract<CookNotesPreview, { ok: true }> | undefined>(undefined);
  let decisions = $state<Decision[]>([]);

  const cards = $derived<ChangeCard[]>(
    preview === undefined
      ? []
      : changeCards(preview.changes, preview.before, displayFactor(preview.before, settings)),
  );
  const accepted = $derived<NoteChange[]>(
    preview === undefined ? [] : acceptedChanges(preview.changes, decisions),
  );
  const base = $derived(`/api/recipes/${encodeURIComponent(recipeId)}/notes`);

  async function ask(): Promise<void> {
    busy = 'ask';
    error = '';
    const result = await sendJson(
      'POST',
      `${base}/preview`,
      { text: text.trim() },
      cookNotesPreviewResponse,
    );
    busy = '';
    if (!result.ok) {
      error = result.status === 0 ? de.errors.network : de.cookNotes.aiFailed;
      return;
    }
    if (!result.value.ok) {
      preview = undefined;
      error = de.cookNotes.aiFailed;
      return;
    }
    // A new answer replaces the cards; nothing of the conversation is kept.
    preview = result.value;
    decisions = result.value.changes.map(() => 'open');
  }

  function decide(index: number, decision: Decision): void {
    decisions[index] = decisions[index] === decision ? 'open' : decision;
  }

  async function apply(): Promise<void> {
    if (preview === undefined || accepted.length === 0) return;
    busy = 'apply';
    error = '';
    const result = await sendJson(
      'POST',
      `${base}/apply`,
      { version: preview.version, changes: $state.snapshot(accepted) },
      writeResponse,
    );
    busy = '';
    if (!result.ok) {
      error = result.status === 409 ? de.editor.conflict : de.errors.network;
      return;
    }
    await onSaved(de.cookNotes.applied, result.value.tx);
  }

  async function saveNote(): Promise<void> {
    busy = 'note';
    error = '';
    const result = await sendJson(
      'POST',
      `${base}/append`,
      { version, text: text.trim() },
      writeResponse,
    );
    busy = '';
    if (!result.ok) {
      error = result.status === 409 ? de.editor.conflict : de.errors.network;
      return;
    }
    await onSaved(de.cookNotes.noteSaved, result.value.tx);
  }
</script>

<section class="sheet" aria-labelledby="cook-notes-title">
  <div class="head">
    <h3 id="cook-notes-title">{de.cookNotes.title}</h3>
    <button use:tip={de.tips.common.cancel} class="secondary" type="button" onclick={onClose}
      ><Close />{de.plan.cancel}</button
    >
  </div>

  <textarea
    rows="3"
    maxlength={NOTE_TEXT_MAX}
    bind:value={text}
    aria-label={de.cookNotes.title}
    placeholder={de.cookNotes.placeholder}
    disabled={busy !== ''}></textarea>
  {#if !aiReady}<p class="hint">{de.cookNotes.noAi}</p>{/if}
  <div class="button-row">
    {#if aiReady}
      <button
        use:tip={de.tips.recipes.notesAsk}
        type="button"
        class="primary"
        onclick={ask}
        disabled={busy !== '' || text.trim() === ''}><Sparkle />{de.cookNotes.ask}</button
      >
    {/if}
    <button
      use:tip={de.tips.recipes.notesSave}
      type="button"
      class="secondary"
      onclick={saveNote}
      disabled={busy !== '' || text.trim() === ''}><Check />{de.cookNotes.saveNote}</button
    >
  </div>
  {#if busy === 'ask'}<p role="status">{de.pantryText.working}</p>{/if}
  {#if error}<p class="message" role="alert">{error}</p>{/if}

  {#if preview !== undefined}
    {#if preview.dropped > 0}
      <p class="hint">{fill(de.cookNotes.dropped, { n: preview.dropped })}</p>
    {/if}
    {#if cards.length === 0}
      <p role="status">{de.cookNotes.none}</p>
    {:else}
      <ul class="cards">
        {#each cards as card, index (index)}
          <li
            class:accepted={decisions[index] === 'accepted'}
            class:rejected={decisions[index] === 'rejected'}
          >
            <strong>{card.label}</strong>
            <dl>
              <dt>{de.cookNotes.before}</dt>
              <dd>{card.before}</dd>
              <dt>{de.cookNotes.after}</dt>
              <dd>{card.after}</dd>
            </dl>
            {#if card.why}<p class="hint">{card.why}</p>{/if}
            <div class="button-row">
              <button
                use:tip={de.tips.recipes.notesAccept}
                type="button"
                class={decisions[index] === 'accepted' ? 'primary' : 'secondary'}
                aria-pressed={decisions[index] === 'accepted'}
                onclick={() => {
                  decide(index, 'accepted');
                }}><Check />{de.cookNotes.accept}</button
              >
              <button
                use:tip={de.tips.recipes.notesReject}
                type="button"
                class={decisions[index] === 'rejected' ? 'primary' : 'secondary'}
                aria-pressed={decisions[index] === 'rejected'}
                onclick={() => {
                  decide(index, 'rejected');
                }}><Close />{de.cookNotes.reject}</button
              >
            </div>
          </li>
        {/each}
      </ul>
      <button
        use:tip={de.tips.recipes.notesApply}
        type="button"
        class="primary"
        onclick={apply}
        disabled={busy !== '' || accepted.length === 0}
        ><Check />{fill(de.cookNotes.apply, { n: accepted.length })}</button
      >
    {/if}
  {/if}
</section>

<style>
  .sheet {
    margin: 1rem 0;
    padding: 1rem;
    border-radius: var(--radius);
    background: var(--surface);
    border: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .head h3 {
    margin: 0;
  }
  textarea {
    width: 100%;
  }
  .cards {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  .cards li {
    padding: 0.75rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .cards li.accepted {
    border-color: var(--primary);
  }
  .cards li.rejected dd {
    text-decoration: line-through;
    color: var(--muted);
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0.25rem 0.75rem;
    margin: 0.5rem 0;
  }
  dt {
    color: var(--muted);
  }
  dd {
    margin: 0;
    white-space: pre-line;
  }
  .hint {
    margin: 0;
    color: var(--muted);
    font-size: 0.9rem;
  }
</style>
