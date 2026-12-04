<!-- Section "Lebensmittel" of the recipe editor: per ingredient the food kept on save, change it, create one, never match the text; without connection only shown (ADR-031, F4). -->
<script lang="ts">
  import { de } from '../i18n/de.ts';
  import type { FoodLine } from '../recipe-form.ts';
  import FoodAssign from './FoodAssign.svelte';

  let {
    lines,
    foods,
    ignored,
    aiReady,
    offline,
    onChoose,
    onCreated,
    onIgnored,
  }: {
    lines: readonly FoodLine[];
    foods: readonly { id: string; name: string }[];
    /** Normalized texts in "Ohne Lebensmittel". */
    ignored: ReadonlySet<string>;
    aiReady: boolean;
    offline: boolean;
    onChoose: (key: string, foodId: string) => void;
    onCreated: (key: string, food: { id: string; name: string }, tx: number) => void;
    onIgnored: (key: string) => void;
  } = $props();

  const foodName = $derived(new Map(foods.map((food) => [food.id, food.name])));
</script>

{#if lines.length > 0}
  <section class="foods" aria-labelledby="editor-foods">
    <h3 id="editor-foods">{de.editor.foods}</h3>
    <ul>
      {#each lines as line (line.key)}
        {@const isIgnored = line.foodId === null && ignored.has(line.key)}
        <li>
          <span class="name">{line.name}</span>
          <span class="food">
            {line.foodId === null ? '–' : (foodName.get(line.foodId) ?? line.foodId)}
          </span>
          {#if isIgnored}
            <span class="via">{de.import.ignored}</span>
          {:else if line.foodId === null}
            <span class="via">{de.editor.foodAuto}</span>
          {/if}
          {#if !offline}
            <FoodAssign
              text={line.name}
              foodId={line.foodId}
              {foods}
              scope="recipe"
              {aiReady}
              {offline}
              allowNone={false}
              ignored={isIgnored}
              onChoose={(foodId: string | null) => {
                if (foodId !== null) onChoose(line.key, foodId);
              }}
              onCreated={(food: { id: string; name: string }, tx: number) => {
                onCreated(line.key, food, tx);
              }}
              onIgnored={() => {
                onIgnored(line.key);
              }}
            />
          {/if}
        </li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  .foods {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  h3 {
    margin: 0;
    font-size: 1rem;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.75rem;
    padding: 0.4rem 0.75rem;
    border-radius: var(--radius);
    border: 1px solid var(--border);
    background: var(--surface);
  }
  .name {
    font-weight: 600;
  }
  .via {
    color: var(--muted);
    font-size: 0.85rem;
  }
</style>
