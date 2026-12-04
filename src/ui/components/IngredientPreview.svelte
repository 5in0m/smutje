<!-- Shows how Smutje reads the ingredient lines of the editor (ADR-010). -->
<script lang="ts">
  import { parseIngredientLines } from '../../domain/ingredients/parse-line.ts';
  import { de } from '../i18n/de.ts';
  import { amountText, groupIngredients } from '../recipe-display.ts';

  let { text }: { text: string } = $props();

  const groups = $derived(groupIngredients(parseIngredientLines(text)));
</script>

{#if groups.length > 0}
  <section class="preview" aria-labelledby="preview-title">
    <h3 id="preview-title">{de.editor.preview}</h3>
    {#each groups as group, index (index)}
      {#if group.name}<h4>{group.name}</h4>{/if}
      <ul>
        {#each group.items as ingredient, line (line)}
          <li>
            {#if ingredient.amount !== undefined}
              <strong>{amountText(ingredient)}</strong>
            {/if}
            {ingredient.name}{#if ingredient.note}<span class="note">, {ingredient.note}</span>{/if}
          </li>
        {/each}
      </ul>
    {/each}
  </section>
{/if}

<style>
  .preview {
    padding: 0.5rem 1rem;
    border-radius: var(--radius);
    background: var(--surface);
    border: 1px dashed var(--border);
  }
  h3 {
    margin: 0.25rem 0;
    font-size: 0.95rem;
    color: var(--muted);
  }
  h4 {
    margin: 0.5rem 0 0;
    font-size: 0.95rem;
  }
  ul {
    margin: 0.25rem 0;
    padding-left: 1.25rem;
  }
  .note {
    color: var(--muted);
  }
</style>
