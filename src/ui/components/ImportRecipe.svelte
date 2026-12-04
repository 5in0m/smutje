<!-- One recipe of the import preview: recipe as in the view, notes, differences to the stored one, foods with the origin of the match, a new food or "Nie zuordnen" per ingredient (ADR-031). -->
<script lang="ts">
  import { normalizeName } from '../../domain/foods/normalize.ts';
  import { formatAmount, formatIngredientLine } from '../../domain/ingredients/format-line.ts';
  import { de, fill } from '../i18n/de.ts';
  import type { Choice, PreviewItem } from '../import-preview.ts';
  import { groupIngredients } from '../recipe-display.ts';
  import FoodAssign from './FoodAssign.svelte';

  let {
    item,
    choice = $bindable(),
    showChoice,
    foods,
    aiReady,
    offline,
    ignored,
    onFood,
    onCreated,
    onIgnored,
  }: {
    item: PreviewItem;
    choice: Choice;
    showChoice: boolean;
    foods: readonly { id: string; name: string }[];
    aiReady: boolean;
    offline: boolean;
    /** Normalized texts set to "Nie zuordnen" in this preview. */
    ignored: readonly string[];
    onFood: (path: string, foodId: string | null) => void;
    onCreated: (path: string, food: { id: string; name: string }, tx: number) => void;
    onIgnored: (path: string) => void;
  } = $props();

  const draft = $derived(item.draft);
  const groups = $derived(groupIngredients(draft.ingredients));
  const foodName = $derived(new Map(foods.map((food) => [food.id, food.name])));
  const basis = $derived(
    draft.basis.kind === 'person'
      ? de.recipes.perPerson
      : fill(de.recipes.fixed, {
          amount: formatAmount(draft.basis.amount),
          unit: draft.basis.unit,
        }),
  );
</script>

<article class="recipe" aria-label={draft.title}>
  <h3>{draft.title}</h3>
  <p class="meta">
    {basis}{#if draft.sourceServings !== undefined}
      · {fill(de.recipes.original, { count: draft.sourceServings })}{/if}
  </p>

  {#if draft.reviewNotes.length > 0}
    <aside class="notes-box" aria-label={de.review.title}>
      <ul>
        {#each draft.reviewNotes as note, index (index)}
          <li>
            <strong>{de.review.codes[note.code]}</strong>
            {#if note.text}<span>– {note.text}</span>{/if}
          </li>
        {/each}
      </ul>
    </aside>
  {/if}

  {#if item.status === 'changed'}
    <section class="diff" aria-label={de.import.diff}>
      <h4>{de.import.diff}</h4>
      {#each item.diff as change (change.field)}
        <div class="change">
          <h5>{de.import.fields[change.field]}</h5>
          <div class="sides">
            <div>
              <span class="side">{de.import.before}</span>
              <p>{change.before}</p>
            </div>
            <div>
              <span class="side">{de.import.after}</span>
              <p>{change.after}</p>
            </div>
          </div>
        </div>
      {/each}
      {#if showChoice}
        <div class="choice" role="radiogroup" aria-label={de.import.diff}>
          <label
            ><input type="radio" bind:group={choice.replace} value={true} />
            {de.import.replace}</label
          >
          <label
            ><input type="radio" bind:group={choice.replace} value={false} />
            {de.import.keep}</label
          >
        </div>
      {/if}
    </section>
  {/if}

  {#if draft.ingredients.length > 0}
    <h4>{de.recipes.ingredients}</h4>
    {#each groups as group, index (index)}
      {#if group.name}<h5>{group.name}</h5>{/if}
      <ul class="ingredients">
        {#each group.items as ingredient, line (line)}
          <li>{formatIngredientLine(ingredient)}</li>
        {/each}
      </ul>
    {/each}
  {/if}

  {#if draft.steps.length > 0}
    <h4>{de.recipes.steps}</h4>
    <ol class="steps">
      {#each draft.steps as step, index (index)}<li>{step}</li>{/each}
    </ol>
  {/if}

  {#if draft.notes}
    <h4>{de.recipes.notes}</h4>
    <p class="text">{draft.notes}</p>
  {/if}

  {#if item.matches.length > 0}
    <section class="foods" aria-label={de.import.foods}>
      <h4>{de.import.foods}</h4>
      <ul>
        {#each item.matches as match (match.path)}
          {@const isIgnored = match.foodId === null && ignored.includes(normalizeName(match.name))}
          <li class:ai={match.via === 'ai'}>
            <span class="name">{match.name}</span>
            <span class="food">
              {match.foodId === null ? '–' : (foodName.get(match.foodId) ?? match.foodId)}
            </span>
            {#if isIgnored}
              <span class="via">{de.import.ignored}</span>
            {:else if match.via !== null}
              <span class="via">{de.import.via[match.via]}</span>
            {:else if match.foodId === null}
              <span class="via">{de.import.via.none}</span>
            {/if}
            <FoodAssign
              text={match.name}
              foodId={match.foodId}
              {foods}
              scope="recipe"
              {aiReady}
              {offline}
              allowNone={true}
              ignored={isIgnored}
              onChoose={(foodId: string | null) => {
                onFood(match.path, foodId);
              }}
              onCreated={(food: { id: string; name: string }, tx: number) => {
                onCreated(match.path, food, tx);
              }}
              onIgnored={() => {
                onIgnored(match.path);
              }}
            />
          </li>
        {/each}
      </ul>
      <p class="hint">{de.import.learnHint}</p>
    </section>
  {/if}
</article>

<style>
  .recipe {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  h3 {
    margin: 0.5rem 0 0;
  }
  h4 {
    margin: 1rem 0 0.25rem;
    font-size: 1rem;
  }
  h5 {
    margin: 0.5rem 0 0.25rem;
    font-size: 0.95rem;
  }
  .meta,
  .hint {
    color: var(--muted);
    font-size: 0.9rem;
    margin: 0.25rem 0;
  }
  .notes-box {
    margin: 0.5rem 0;
    padding: 0.5rem 1rem;
    border-radius: var(--radius);
    border: 2px solid var(--accent);
    background: var(--surface);
  }
  .notes-box ul,
  .ingredients {
    margin: 0.25rem 0;
    padding-left: 1.25rem;
  }
  .steps li {
    margin-bottom: 0.5rem;
  }
  .text {
    white-space: pre-line;
  }
  .diff {
    padding: 0.5rem 1rem 1rem;
    border-radius: var(--radius);
    border: 1px solid var(--border);
    background: var(--surface);
  }
  .diff h4 {
    margin-top: 0.25rem;
  }
  .sides {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0.5rem;
  }
  .sides p {
    margin: 0.25rem 0 0;
    white-space: pre-line;
    overflow-wrap: anywhere;
  }
  .side {
    color: var(--muted);
    font-size: 0.85rem;
    font-weight: 600;
  }
  .choice {
    display: flex;
    flex-wrap: wrap;
    gap: 1rem;
    margin-top: 1rem;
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
    font-weight: 600;
  }
  .foods ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }
  .foods li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.75rem;
    padding: 0.4rem 0.75rem;
    border-radius: var(--radius);
    border: 1px solid var(--border);
    background: var(--surface);
  }
  .foods li.ai {
    border: 2px solid var(--accent);
  }
  .name {
    font-weight: 600;
  }
  .via {
    color: var(--muted);
    font-size: 0.85rem;
  }
  @media (min-width: 700px) {
    .sides {
      grid-template-columns: 1fr 1fr;
    }
  }
</style>
