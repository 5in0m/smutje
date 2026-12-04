<!-- List "Noch zuordnen": ingredients without a food across all recipes; one choice assigns it in every recipe at once; only with connection (ADR-031, F4). -->
<script lang="ts">
  import { untrack } from 'svelte';
  import { aiStatusResponse } from '../../domain/contract/ai.ts';
  import {
    assignFoodResponse,
    unassignedResponse,
    type UnassignedItem,
  } from '../../domain/contract/foods.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import FoodAssign from '../components/FoodAssign.svelte';
  import { de, fill } from '../i18n/de.ts';
  import type { Notify } from '../notice.ts';
  import { track } from '../track.ts';

  let {
    reloadKey,
    foods,
    notify,
    onAssigned,
    onIgnored,
  }: {
    reloadKey: number;
    /** Foods from the snapshot on the device. */
    foods: readonly { id: string; name: string }[];
    notify: Notify;
    /** Recipes changed on the server: the device takes the recipe area again. */
    onAssigned: () => Promise<void>;
    /** "Ohne Lebensmittel" changed. */
    onIgnored: () => void;
  } = $props();

  /** `undefined` until read, `null` when the server could not be reached. */
  let items = $state<UnassignedItem[] | null | undefined>(undefined);
  let added = $state<{ id: string; name: string }[]>([]);
  let aiReady = $state(false);
  let message = $state('');
  let busy = $state(false);

  const choices = $derived(
    [...foods, ...added.filter((food) => !foods.some((f) => f.id === food.id))].sort((a, b) =>
      a.name.localeCompare(b.name, 'de'),
    ),
  );

  async function load(): Promise<void> {
    const result = await getJson('/api/foods/unassigned', unassignedResponse);
    items = result.ok ? result.value.items : null;
  }

  $effect(() => {
    track(reloadKey);
    untrack(() => void load());
  });

  $effect(() => {
    untrack(() => {
      void getJson('/api/ai/status', aiStatusResponse).then((result) => {
        if (result.ok) aiReady = result.value.enabled;
      });
    });
  });

  const countText = (count: number): string =>
    count === 1 ? de.foods.unassignedOne : fill(de.foods.unassignedCount, { count });

  /** One command for all recipes of the entry; a changed recipe reloads the list. */
  async function assign(item: UnassignedItem, foodId: string): Promise<void> {
    busy = true;
    message = '';
    const result = await sendJson(
      'POST',
      '/api/foods/assign',
      { text: item.text, foodId, recipes: item.ids },
      assignFoodResponse,
    );
    busy = false;
    if (!result.ok) {
      message = result.status === 409 ? de.foods.stale : de.errors.network;
      await load();
      return;
    }
    await onAssigned();
    await load();
    notify(
      fill(de.foods.assigned, { text: item.text, count: item.recipes }),
      result.value.tx,
      'area',
    );
  }

  function ignored(item: UnassignedItem): void {
    items = (items ?? []).filter((entry) => entry !== item);
    onIgnored();
  }
</script>

<section class="unassigned" aria-labelledby="unassigned-title">
  <h3 id="unassigned-title">{de.foods.unassignedTitle}</h3>
  <p>{de.foods.unassignedIntro}</p>
  {#if message}<p class="error" role="alert">{message}</p>{/if}

  {#if items === undefined}
    <p>{de.recipes.loading}</p>
  {:else if items === null}
    <p class="error" role="alert">{de.errors.network}</p>
  {:else if items.length === 0}
    <p class="empty">{de.foods.unassignedEmpty}</p>
  {:else}
    <ul>
      {#each items as item (item.text)}
        <li>
          <span class="name">{item.text}</span>
          <span class="count">{countText(item.recipes)}</span>
          <FoodAssign
            text={item.text}
            foodId={null}
            foods={choices}
            scope="recipe"
            {aiReady}
            offline={busy}
            allowNone={false}
            onChoose={(foodId: string | null) => {
              if (foodId !== null) void assign(item, foodId);
            }}
            onCreated={(food: { id: string; name: string }) => {
              added = [...added, food];
              void assign(item, food.id);
            }}
            onIgnored={() => {
              ignored(item);
            }}
          />
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .unassigned {
    margin-top: 2rem;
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
  .count {
    color: var(--muted);
    font-size: 0.85rem;
  }
  .empty {
    color: var(--muted);
  }
  .error {
    color: var(--danger);
    font-weight: 600;
  }
</style>
