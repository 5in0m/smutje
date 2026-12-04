<!-- Review notes of a recipe "zu prüfen" with the button "Freigeben" (ADR-010). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Check from '../icons/Check.svelte';
  import type { ReviewNote } from '../../domain/model/schema.ts';
  import { de, fill } from '../i18n/de.ts';

  let {
    notes,
    busy,
    onApprove,
  }: { notes: readonly ReviewNote[]; busy: boolean; onApprove: () => void } = $props();
</script>

<aside class="review" aria-labelledby="review-title">
  <h3 id="review-title">{de.review.title}</h3>
  {#if notes.length > 0}
    <ul>
      {#each notes as note, index (index)}
        <li>
          <strong>{de.review.codes[note.code]}</strong>
          {#if note.text}<span>– {note.text}</span>{/if}
          {#if note.path}<span class="field">{fill(de.review.field, { field: note.path })}</span
            >{/if}
        </li>
      {/each}
    </ul>
  {/if}
  <button
    use:tip={de.tips.recipes.approve}
    type="button"
    class="primary"
    onclick={onApprove}
    disabled={busy}
    ><Check />
    {de.review.approve}
  </button>
</aside>

<style>
  .review {
    margin: 1rem 0;
    padding: 0.75rem 1rem 1rem;
    border-radius: var(--radius);
    border: 2px solid var(--accent);
    background: var(--surface);
  }
  h3 {
    margin: 0 0 0.5rem;
    font-size: 1rem;
  }
  ul {
    margin: 0 0 0.75rem;
    padding-left: 1.25rem;
  }
  .field {
    display: block;
    color: var(--muted);
    font-size: 0.9rem;
  }
</style>
