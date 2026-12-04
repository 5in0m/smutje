<!-- Confirmed baskets that wait on the device for a connection, each with „Zurücknehmen“ until it is sent (ADR-017, ADR-028). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Undo from '../icons/Undo.svelte';
  import { de } from '../i18n/de.ts';
  import type { WaitingBasket } from '../offline/basket-local.ts';
  import { unsentText } from '../stock-in-form.ts';

  let {
    waiting,
    onTakeBack,
  }: {
    waiting: readonly WaitingBasket[];
    onTakeBack: (basketId: string) => void;
  } = $props();
</script>

{#if waiting.length > 0}
  <ul class="unsent" aria-label={de.basket.title}>
    {#each waiting as entry (entry.basket.basketId)}
      <li>
        <span>{unsentText(entry)}</span>
        <button
          use:tip={de.tips.basket.takeBack}
          class="secondary"
          type="button"
          onclick={() => {
            onTakeBack(entry.basket.basketId);
          }}><Undo />{de.basket.takeBack}</button
        >
      </li>
    {/each}
  </ul>
{/if}

<style>
  .unsent {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--soon);
    border-radius: 0.5rem;
    font-weight: 600;
  }
  li button {
    width: auto;
  }
</style>
