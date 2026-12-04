<!-- Narrow recipe list beside the week plan: search, drag a recipe onto a meal (Zentrale only, step U25). -->
<script lang="ts">
  import type { Recipe } from '../../domain/model/schema.ts';
  import { de } from '../i18n/de.ts';
  import { recipeHits, RECIPE_MIME } from '../plan-drop.ts';

  let { recipes }: { recipes: readonly Recipe[] } = $props();
  let query = $state('');
  const hits = $derived(recipeHits(recipes, query));
</script>

<aside class="panel card">
  <input
    type="search"
    bind:value={query}
    placeholder={de.plan.dragSearch}
    aria-label={de.plan.dragSearch}
  />
  <p class="hint">{de.plan.dragHint}</p>
  <ul>
    {#each hits as recipe (recipe.id)}
      <li
        draggable="true"
        ondragstart={(e) => {
          e.dataTransfer?.setData(RECIPE_MIME, recipe.id);
        }}
      >
        {recipe.title}
      </li>
    {/each}
  </ul>
</aside>

<style>
  .panel {
    padding: var(--space-3);
    align-self: start;
    position: sticky;
    top: 1rem;
    max-height: calc(100vh - 2rem);
    overflow: auto;
  }
  input {
    width: 100%;
  }
  .hint {
    margin: 0.5rem 0;
    color: var(--muted);
    font-size: 0.875rem;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    padding: 0.375rem 0.5rem;
    border-radius: var(--radius);
    cursor: grab;
  }
  li:hover {
    background: var(--surface);
  }
</style>
