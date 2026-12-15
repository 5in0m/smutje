<!-- Menu of one line: not bought, back to planned, plan elsewhere, take back (unsent only); price and product change, removing an own line (E15) and its amount (E17) online (ADR-012, ADR-013, ADR-014, ADR-017). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Close from '../icons/Close.svelte';
  import Check from '../icons/Check.svelte';
  import Swap from '../icons/Swap.svelte';
  import Pencil from '../icons/Pencil.svelte';
  import Undo from '../icons/Undo.svelte';
  import Store from '../icons/Store.svelte';
  import Trash from '../icons/Trash.svelte';
  import {
    productListResponse,
    setPriceResponse,
    type ProductEntry,
  } from '../../domain/contract/products.ts';
  import { invalidResponse, writeResponse } from '../../domain/contract/recipes.ts';
  import type { ShoppingListEntry } from '../../domain/contract/shopping.ts';
  import { currentPrice } from '../../domain/model/product.ts';
  import type { LineStatus } from '../../domain/model/schema.ts';
  import { canTransition } from '../../domain/model/shopping.ts';
  import { parseAmountField } from '../../domain/model/shopping-input.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import { de, fill } from '../i18n/de.ts';
  import type { LineView } from '../offline/shopping-local.ts';
  import { centsInput, packText, parseCents, priceLabel } from '../product-form.ts';
  import { amountText } from '../recipe-display.ts';

  let {
    view,
    entry,
    offline,
    elsewhere,
    planned,
    onElsewhere,
    onStatus,
    onTakeBack,
    onChanged,
    onRemove,
  }: {
    view: LineView;
    entry: ShoppingListEntry;
    offline: boolean;
    /** The stores that have the food and that the line can go to („Bei … kaufen“, ADR-014, ADR-063). */
    elsewhere: { id: string; name: string }[];
    /** The line has an own store choice that „Kein Laden“ takes back. */
    planned: boolean;
    /** A store id, or `null` for „Kein Laden“. */
    onElsewhere: (storeId: string | null) => Promise<void>;
    onStatus: (status: LineStatus) => Promise<void>;
    onTakeBack: () => Promise<void>;
    /** After a price or product change on the server; `tx` is `null` when nothing was written. */
    onChanged: (tx: number | null, area: 'shopping' | 'pantry') => Promise<void>;
    /** Removes an own line on the server (E15). */
    onRemove: () => Promise<void>;
  } = $props();

  let mode = $state<'menu' | 'price' | 'product' | 'amount'>('menu');
  let products = $state<ProductEntry[] | undefined>(undefined);
  let price = $state('');
  let productId = $state('');
  let amount = $state('');
  let busy = $state(false);
  let message = $state('');
  /** The field the message belongs to (A6): it stands under that field, not at the bottom. */
  let fieldInvalid = $state<'price' | 'amount' | undefined>(undefined);

  function say(text: string, field?: 'price' | 'amount'): void {
    message = text;
    fieldInvalid = field;
  }

  const status = $derived(view.status);
  const line = $derived(view.line);
  const product = $derived(products?.find((p) => p.product.id === line.productId));
  const choices = $derived(
    (products ?? []).filter((p) => line.foodId === undefined || p.product.foodId === line.foodId),
  );

  async function loadProducts(): Promise<boolean> {
    say('');
    const result = await getJson('/api/products', productListResponse);
    if (!result.ok) {
      say(result.status === 0 ? de.shopping.needOnline : de.shopping.failed);
      return false;
    }
    products = result.value.products;
    return true;
  }

  async function open(next: 'price' | 'product'): Promise<void> {
    if (!(await loadProducts())) return;
    price = centsInput(product === undefined ? undefined : currentPrice(product.product));
    productId = line.productId ?? '';
    mode = next;
  }

  async function savePrice(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const cents = parseCents(price);
    if (product === undefined || cents === undefined || cents === null) {
      say(de.products.priceInvalid, 'price');
      return;
    }
    busy = true;
    const result = await sendJson(
      'POST',
      `/api/products/${encodeURIComponent(product.product.id)}/price`,
      { cents, version: product.version },
      setPriceResponse,
    );
    busy = false;
    if (!result.ok) {
      say(result.status === 0 ? de.shopping.needOnline : de.shopping.failed);
      return;
    }
    await onChanged(result.value.tx, 'pantry');
  }

  async function saveProduct(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    busy = true;
    const result = await sendJson(
      'POST',
      `/api/shopping/lists/${encodeURIComponent(entry.list.id)}/lines/product`,
      { version: entry.version, key: line.key, productId: productId === '' ? null : productId },
      writeResponse,
    );
    busy = false;
    if (!result.ok) {
      say(result.status === 0 ? de.shopping.needOnline : de.shopping.failed);
      return;
    }
    await onChanged(result.value.tx, 'shopping');
  }

  /** The amount of the line as typed, without packs, so that saving reads it back (E17). */
  function openAmount(): void {
    say('');
    amount =
      line.amount === undefined
        ? ''
        : amountText({
            amount: line.amount,
            name: '-',
            ...(line.unit === undefined ? {} : { unit: line.unit }),
          });
    mode = 'amount';
  }

  async function saveAmount(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const parsed = parseAmountField(amount);
    if (parsed === undefined) {
      say(de.shopping.amountInvalid, 'amount');
      return;
    }
    busy = true;
    const result = await sendJson(
      'POST',
      `/api/shopping/lists/${encodeURIComponent(entry.list.id)}/lines/amount`,
      { version: entry.version, key: line.key, ...parsed },
      writeResponse,
    );
    busy = false;
    if (!result.ok) {
      const invalid = invalidResponse.safeParse(result.body);
      const duplicate =
        invalid.success && invalid.data.findings.some((f) => f.code === 'duplicate-line');
      if (duplicate) say(de.shopping.duplicateLine, 'amount');
      else say(result.status === 0 ? de.shopping.needOnline : de.shopping.failed);
      return;
    }
    await onChanged(result.value.tx, 'shopping');
  }
</script>

<div class="menu">
  {#if mode === 'menu'}
    {#if status !== 'conflict' && canTransition(status, 'planned')}
      <button
        use:tip={de.tips.shopping.planned}
        class="secondary"
        type="button"
        onclick={() => onStatus('planned')}><Undo />{de.shopping.menu.planned}</button
      >
    {/if}
    {#each elsewhere as target (target.id)}
      <button
        use:tip={de.tips.shopping.elsewhere}
        class="secondary"
        type="button"
        onclick={() => onElsewhere(target.id)}
        ><Store />
        {fill(de.shopping.planAt, { laden: target.name })}
      </button>
    {/each}
    {#if planned}
      <button
        use:tip={de.tips.shopping.elsewhere}
        class="secondary"
        type="button"
        onclick={() => onElsewhere(null)}
        ><Store />
        {de.shopping.storeNone}
      </button>
    {/if}
    {#if view.unsent}
      <button
        use:tip={de.tips.shopping.takeBack}
        class="secondary"
        type="button"
        onclick={onTakeBack}><Undo />{de.shopping.menu.takeBack}</button
      >
    {/if}
    {#if line.manual && !view.unsent && status === 'planned'}
      <button
        use:tip={de.tips.shopping.amount}
        class="secondary"
        type="button"
        disabled={offline}
        onclick={openAmount}
        ><Pencil />
        {de.shopping.menu.amount}
      </button>
    {/if}
    {#if line.productId !== undefined}
      <button
        use:tip={de.tips.shopping.price}
        class="secondary"
        type="button"
        disabled={offline}
        onclick={() => open('price')}
        ><Pencil />
        {de.shopping.menu.price}
      </button>
    {/if}
    <button
      use:tip={de.tips.shopping.product}
      class="secondary"
      type="button"
      disabled={offline}
      onclick={() => open('product')}
      ><Swap />
      {de.shopping.menu.product}
    </button>
    {#if status !== 'conflict' && canTransition(status, 'not-bought')}
      <button
        use:tip={de.tips.shopping.notBought}
        class="secondary"
        type="button"
        onclick={() => onStatus('not-bought')}
        ><Undo />
        {de.shopping.menu.notBought}
      </button>
    {/if}
    {#if line.manual && !view.unsent && (status === 'planned' || status === 'not-bought')}
      <button
        use:tip={de.tips.shopping.remove}
        class="secondary"
        type="button"
        disabled={offline}
        onclick={onRemove}
        ><Trash />
        {de.shopping.menu.remove}
      </button>
    {/if}
    {#if offline}<p class="hint">{de.shopping.needOnline}</p>{/if}
  {:else if mode === 'price'}
    <form onsubmit={savePrice} novalidate>
      <label>
        {priceLabel(product?.product)}
        {#if product !== undefined}<span class="hint">{product.product.name}</span>{/if}
        <input
          bind:value={price}
          inputmode="decimal"
          autocomplete="off"
          aria-invalid={fieldInvalid === 'price' ? 'true' : undefined}
          aria-describedby={fieldInvalid === 'price' ? 'shopping-price-error' : undefined}
        />
        {#if fieldInvalid === 'price'}<span class="error" id="shopping-price-error">{message}</span
          >{/if}
      </label>
      <div class="row">
        <button
          use:tip={de.tips.common.save}
          type="submit"
          class="primary"
          disabled={offline || busy}
          ><Check />
          {de.shopping.save}
        </button>
        <button
          use:tip={de.tips.common.cancel}
          class="secondary"
          type="button"
          onclick={() => (mode = 'menu')}><Close />{de.shopping.cancel}</button
        >
      </div>
    </form>
  {:else if mode === 'amount'}
    <form onsubmit={saveAmount} novalidate>
      <label>
        {de.shopping.amountLabel}
        <input
          bind:value={amount}
          inputmode="text"
          autocomplete="off"
          aria-invalid={fieldInvalid === 'amount' ? 'true' : undefined}
          aria-describedby={fieldInvalid === 'amount' ? 'shopping-amount-error' : undefined}
        />
        {#if fieldInvalid === 'amount'}<span class="error" id="shopping-amount-error"
            >{message}</span
          >{/if}
      </label>
      <div class="row">
        <button
          use:tip={de.tips.common.save}
          type="submit"
          class="primary"
          disabled={offline || busy}
          ><Check />
          {de.shopping.save}
        </button>
        <button
          use:tip={de.tips.common.cancel}
          class="secondary"
          type="button"
          onclick={() => (mode = 'menu')}><Close />{de.shopping.cancel}</button
        >
      </div>
    </form>
  {:else}
    <form onsubmit={saveProduct} novalidate>
      <label>
        {de.pantry.field.product}
        <select bind:value={productId}>
          <option value="">{de.shopping.noProduct}</option>
          {#each choices as choice (choice.product.id)}
            <option value={choice.product.id}>
              {choice.product.name}{packText(choice.product)
                ? ` (${packText(choice.product)})`
                : ''}
            </option>
          {/each}
        </select>
      </label>
      <div class="row">
        <button
          use:tip={de.tips.common.save}
          type="submit"
          class="primary"
          disabled={offline || busy}
          ><Check />
          {de.shopping.save}
        </button>
        <button
          use:tip={de.tips.common.cancel}
          class="secondary"
          type="button"
          onclick={() => (mode = 'menu')}><Close />{de.shopping.cancel}</button
        >
      </div>
    </form>
  {/if}
  {#if message && fieldInvalid === undefined}<p class="message" role="alert">{message}</p>{/if}
</div>

<style>
  .menu {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    padding: 0.5rem 0 0.25rem;
  }
  form {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    width: 100%;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .hint {
    flex-basis: 100%;
    margin: 0;
    color: var(--muted);
    font-size: 0.9rem;
  }
  .message {
    flex-basis: 100%;
    margin: 0;
    color: var(--danger);
    font-weight: 600;
  }
</style>
