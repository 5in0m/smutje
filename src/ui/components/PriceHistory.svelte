<!-- The price history of a product, newest first, with the person when known; read-only (ADR-012, step U20). -->
<script lang="ts">
  import type { PriceRow } from '../product-form.ts';
  import { de } from '../i18n/de.ts';

  let { rows, withPerson }: { rows: readonly PriceRow[]; withPerson: boolean } = $props();
</script>

{#if rows.length > 0}
  <section class="history" aria-labelledby="price-history-title">
    <h3 id="price-history-title">{de.products.priceHistory}</h3>
    <ul>
      {#each rows as row, index (index)}
        <li>
          <span class="date">{row.date}</span>
          <span class="amount">{row.price}</span>
          {#if withPerson}<span class="person">{row.person}</span>{/if}
        </li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  .history h3 {
    margin: 2rem 0 0.5rem;
    font-size: 1rem;
  }
  .history ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .history li {
    display: flex;
    gap: 1rem;
    padding: 0.5rem 0;
    border-bottom: 1px solid var(--border);
  }
  .amount {
    font-variant-numeric: tabular-nums;
  }
  .person {
    margin-left: auto;
    color: var(--muted);
  }
</style>
