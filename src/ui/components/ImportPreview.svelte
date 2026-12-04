<!-- Preview of an import: one recipe in full, or a list with a tick per recipe and its state; nothing is stored here (ADR-031). -->
<script lang="ts">
  import { de, fill } from '../i18n/de.ts';
  import { statusCounts, type Choice, type PreviewItem } from '../import-preview.ts';
  import ImportRecipe from './ImportRecipe.svelte';

  let {
    items,
    choices = $bindable(),
    foods,
    aiReady,
    offline,
    ignored,
    onFood,
    onCreated,
    onIgnored,
  }: {
    items: readonly PreviewItem[];
    choices: Choice[];
    foods: readonly { id: string; name: string }[];
    aiReady: boolean;
    offline: boolean;
    ignored: readonly string[];
    onFood: (index: number, path: string, foodId: string | null) => void;
    onCreated: (
      index: number,
      path: string,
      food: { id: string; name: string },
      tx: number,
    ) => void;
    onIgnored: (index: number, path: string) => void;
  } = $props();

  const counts = $derived(statusCounts(items));
</script>

{#if items.length === 1 && items[0] !== undefined && choices[0] !== undefined}
  {#if items[0].status !== 'new'}
    <p class="state">{de.import.status[items[0].status]}</p>
  {/if}
  <ImportRecipe
    item={items[0]}
    bind:choice={choices[0]}
    showChoice={true}
    {foods}
    {aiReady}
    {offline}
    {ignored}
    onFood={(path: string, foodId: string | null) => {
      onFood(0, path, foodId);
    }}
    onCreated={(path: string, food: { id: string; name: string }, tx: number) => {
      onCreated(0, path, food, tx);
    }}
    onIgnored={(path: string) => {
      onIgnored(0, path);
    }}
  />
{:else if items.length > 1}
  <p class="state">
    {fill(de.import.counts, { new: counts.new, same: counts.same, changed: counts.changed })}
  </p>
  <ul class="list">
    {#each items as item, index (index)}
      {#if choices[index] !== undefined}
        <li class:same={item.status === 'same'}>
          <div class="row">
            <input
              type="checkbox"
              aria-label={item.draft.title}
              bind:checked={choices[index].selected}
              disabled={item.status === 'same'}
            />
            <details>
              <summary>
                <span class="title">{item.draft.title}</span>
                <span class="badge">{de.import.status[item.status]}</span>
              </summary>
              <ImportRecipe
                {item}
                bind:choice={choices[index]}
                showChoice={false}
                {foods}
                {aiReady}
                {offline}
                {ignored}
                onFood={(path: string, foodId: string | null) => {
                  onFood(index, path, foodId);
                }}
                onCreated={(path: string, food: { id: string; name: string }, tx: number) => {
                  onCreated(index, path, food, tx);
                }}
                onIgnored={(path: string) => {
                  onIgnored(index, path);
                }}
              />
            </details>
          </div>
          {#if item.status === 'changed'}
            <div class="choice" role="radiogroup" aria-label={item.draft.title}>
              <label
                ><input type="radio" bind:group={choices[index].replace} value={true} />
                {de.import.replace}</label
              >
              <label
                ><input type="radio" bind:group={choices[index].replace} value={false} />
                {de.import.keep}</label
              >
            </div>
          {/if}
        </li>
      {/if}
    {/each}
  </ul>
{/if}

<style>
  .state {
    font-weight: 600;
  }
  .list {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .list > li {
    padding: 0.5rem 0.75rem;
    border-radius: var(--radius);
    background: var(--surface);
    border: 1px solid var(--border);
  }
  .list > li.same {
    opacity: 0.6;
  }
  .row {
    display: flex;
    align-items: flex-start;
    gap: 0.75rem;
  }
  .row input {
    width: 1.4rem;
    height: 1.4rem;
    min-height: 1.4rem;
    margin: 0.7rem 0 0;
    flex: none;
  }
  details {
    flex: 1;
    min-width: 0;
  }
  summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.75rem;
    min-height: 44px;
    cursor: pointer;
  }
  .title {
    font-weight: 600;
  }
  .badge {
    color: var(--muted);
    font-size: 0.9rem;
  }
  .choice {
    display: flex;
    flex-wrap: wrap;
    gap: 1rem;
    padding-left: 2.15rem;
  }
  .choice input {
    width: 1.25rem;
    min-height: 1.25rem;
    margin: 0;
  }
  .choice label {
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 0.4rem;
    min-height: 44px;
  }
</style>
