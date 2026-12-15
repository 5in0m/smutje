<!-- A counted pantry item of a product in packs: the stock as text, „Flaschen“ with −/+ and „Angebrochen, Rest“; the total goes back to the row as its amount (K4, ADR-012, ADR-048). -->
<script lang="ts">
  import { parseDecimal } from '../../domain/model/decimal.ts';
  import { untrack } from 'svelte';
  import type { PantryItem, Product } from '../../domain/model/schema.ts';
  import { packUnitOf } from '../../domain/model/package.ts';
  import { de } from '../i18n/de.ts';
  import { amountOfPacks, packStateOf, type PackState } from '../pantry-packs.ts';
  import { stockText } from '../product-form.ts';
  import PantryPackFields from './PantryPackFields.svelte';

  let {
    item,
    product,
    amount,
    onAmount,
  }: {
    item: PantryItem;
    product: Product;
    /** The amount of the row as typed. */
    amount: string;
    onAmount: (text: string) => void;
  } = $props();

  let packState = $state<PackState | undefined>(
    untrack(() => packStateOf(amount, item.unit ?? '', product)),
  );
  let openError = $state<string | undefined>(undefined);

  const typed = $derived(parseDecimal(amount));
  const text = $derived(
    stockText({ ...item, ...(typed === undefined ? {} : { amount: typed }) }, product),
  );

  $effect(() => {
    if (packState === undefined) return;
    const total = amountOfPacks(packState);
    openError = total === undefined ? de.findings.other : undefined;
    if (total !== undefined) {
      untrack(() => {
        onAmount(total.amount);
      });
    }
  });
</script>

{#if text !== undefined}<p class="stock">{text}</p>{/if}
{#if packState !== undefined}
  <PantryPackFields
    bind:packState
    packUnit={packUnitOf(product)}
    amountError={undefined}
    {openError}
  />
{/if}

<style>
  .stock {
    margin: 0;
    color: var(--muted);
  }
</style>
