<!-- Box "Zuordnung nachholen" and "Alles neu zuordnen": how many ingredients and pantry items would get or change a food, and one tap that does it for all; only for the admin and with connection (ADR-031, ADR-047, P21). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Swap from '../icons/Swap.svelte';
  import { untrack } from 'svelte';
  import {
    backfillCountsResponse,
    backfillResponse,
    type BackfillCounts,
  } from '../../domain/contract/foods.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import { de, fill } from '../i18n/de.ts';
  import type { Notify } from '../notice.ts';
  import { track } from '../track.ts';

  let {
    mode,
    reloadKey,
    notify,
    onDone,
  }: {
    /** `missing`: foods for what has none; `all`: match everything again. */
    mode: 'missing' | 'all';
    reloadKey: number;
    notify: Notify;
    /** Recipes and pantry changed on the server. */
    onDone: () => Promise<void>;
  } = $props();

  /** `undefined` until read, `null` when the server could not be reached. */
  let counts = $state<BackfillCounts | null | undefined>(undefined);
  let busy = $state(false);
  let message = $state('');

  const all = $derived(mode === 'all');
  const path = $derived(all ? '/api/foods/reassign' : '/api/foods/backfill');
  const titleId = $derived(all ? 'reassign-title' : 'backfill-title');
  const texts = $derived({
    title: all ? de.foods.reassignTitle : de.foods.backfillTitle,
    count: all ? de.foods.reassignCount : de.foods.backfillCount,
    run: all ? de.foods.reassignRun : de.foods.backfillRun,
    none: all ? de.foods.reassignNone : de.foods.backfillNone,
    done: all ? de.foods.reassignDone : de.foods.backfillDone,
  });

  const empty = $derived(
    counts !== undefined &&
      counts !== null &&
      counts.recipes + counts.ingredients + counts.pantryItems + counts.moved === 0,
  );

  async function load(): Promise<void> {
    const result = await getJson(path, backfillCountsResponse);
    counts = result.ok ? result.value : null;
  }

  $effect(() => {
    track(reloadKey);
    untrack(() => void load());
  });

  async function run(): Promise<void> {
    busy = true;
    message = '';
    const result = await sendJson('POST', path, {}, backfillResponse);
    busy = false;
    if (!result.ok) {
      message = result.status === 409 ? de.foods.stale : de.errors.network;
      await load();
      return;
    }
    notify(texts.done, result.value.tx, 'recipes-pantry');
    await onDone();
    await load();
  }
</script>

<section class="page backfill" aria-labelledby={titleId}>
  <h3 id={titleId}>{texts.title}</h3>
  {#if all}<p class="hint">{de.foods.reassignHint}</p>{/if}
  {#if message}<p class="error" role="alert">{message}</p>{/if}
  {#if counts === undefined}
    <p>{de.recipes.loading}</p>
  {:else if counts === null}
    <p class="error" role="alert">{de.errors.network}</p>
  {:else if empty}
    <p class="empty">{texts.none}</p>
  {:else}
    <p>{fill(texts.count, { ...counts })}</p>
    <button
      use:tip={de.tips.foods.backfillRun}
      type="button"
      class="primary"
      disabled={busy}
      onclick={run}
      ><Swap />
      {texts.run}
    </button>
  {/if}
</section>

<style>
  .backfill {
    margin-top: 2rem;
  }
  .empty,
  .hint {
    color: var(--muted);
  }
  .error {
    color: var(--danger);
    font-weight: 600;
  }
</style>
