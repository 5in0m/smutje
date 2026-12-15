<!-- Stocktake per location: tick what is there, change amount and date, scan or type what is new; the sheet shows what drops out, comes new and changes, one tap applies (undo in the toast); only online, progress only in this tab (ADR-012, ADR-026). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import ChevronLeft from '../icons/ChevronLeft.svelte';
  import Check from '../icons/Check.svelte';
  import Close from '../icons/Close.svelte';
  import { untrack } from 'svelte';
  import { pantryListResponse } from '../../domain/contract/pantry.ts';
  import { productByCodeResponse } from '../../domain/contract/stock-in.ts';
  import { MAX_BASKET_LINES, type BasketLine } from '../../domain/model/basket.ts';
  import { parseScan } from '../../domain/model/ean.ts';
  import type { Food, PantryItem, Product, Settings } from '../../domain/model/schema.ts';
  import {
    stocktakePreviewResponse,
    stocktakeResponse,
    type StocktakePreview,
  } from '../../domain/model/stocktake.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import BasketLines from '../components/BasketLines.svelte';
  import StocktakePacks from '../components/StocktakePacks.svelte';
  import ScanBox from '../components/ScanBox.svelte';
  import { de, fill } from '../i18n/de.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import { addLine, updateLine } from '../offline/basket-local.ts';
  import { readPantrySnapshot } from '../offline/pantry-local.ts';
  import { readRecipeSnapshot } from '../offline/recipes-local.ts';
  import { packStateOf } from '../pantry-packs.ts';
  import { QUICK_DATES, quickDate, showsBestBefore } from '../pantry-form.ts';
  import { today } from '../clock.ts';
  import { fillProblems, scanMessage } from '../stock-in-form.ts';
  import { readDone, requestOf, rowsOf, writeDone, type StocktakeRow } from '../stocktake-form.ts';

  let { notify, store, offline }: { notify: Notify; store: LocalStore; offline: boolean } =
    $props();

  const clock = { newId: () => crypto.randomUUID(), now: () => new Date().toISOString() };
  const storage = ((): Storage | undefined => {
    try {
      return sessionStorage;
    } catch {
      return undefined;
    }
  })();

  let items = $state<PantryItem[]>([]);
  let locations = $state<Settings['locations']>([]);
  let products = $state<Product[]>([]);
  let foods = $state<Food[]>([]);
  let offEnabled = $state(false);
  let loaded = $state(false);
  let failed = $state(false);
  let done = $state<string[]>(readDone(storage));
  /** The location being counted. */
  let current = $state<string | undefined>(undefined);
  let rows = $state<StocktakeRow[]>([]);
  let added = $state<BasketLine[]>([]);
  let preview = $state<StocktakePreview | undefined>(undefined);
  let message = $state<string | undefined>(undefined);
  let busy = $state(false);
  /** Ids of rows whose typed amount is no number above 0; shown at the field, blocks „Fertig“ (Q3). */
  let invalidRows = $state<string[]>([]);
  /** The same for „Inhalt“ of lines with a new product. */
  let fillTexts = $state<Record<string, string>>({});
  let fillErrors = $state<Record<string, string>>({});
  let asking: string[] = [];

  const currentName = $derived(locations.find((l) => l.id === current)?.name ?? '');

  /** The row reads in packs of its product (K4). */
  function packsFit(row: StocktakeRow, product: Product): boolean {
    return packStateOf(row.amount, row.item.unit ?? '', product) !== undefined;
  }

  async function load(): Promise<void> {
    const snapshot = await readPantrySnapshot(store);
    locations = snapshot?.settings.locations ?? [];
    offEnabled = snapshot?.settings.openFoodFacts ?? false;
    products = (snapshot?.products ?? []).map((entry) => entry.product);
    foods = (await readRecipeSnapshot(store))?.foods ?? [];
    failed = false;
    if (!offline) {
      const list = await getJson('/api/pantry', pantryListResponse);
      if (list.ok) items = list.value.items.map((entry) => entry.item);
      else failed = true;
    }
    loaded = true;
  }

  $effect(() => {
    untrack(() => void load());
  });

  function open(locationId: string): void {
    current = locationId;
    rows = rowsOf(items, locationId);
    added = [];
    preview = undefined;
    message = undefined;
  }

  function leave(): void {
    current = undefined;
    preview = undefined;
  }

  async function scanned(raw: string): Promise<void> {
    const result = parseScan(raw);
    message = scanMessage(result);
    if (!result.ok || asking.includes(result.code)) return;
    const { code } = result;
    asking = [...asking, code];
    if (!products.some((p) => p.eans.includes(code))) {
      const found = await getJson(
        `/api/products/by-code/${encodeURIComponent(code)}`,
        productByCodeResponse,
      );
      if (found.ok) products = [...products, found.value.product];
    }
    asking = asking.filter((c) => c !== code);
    const draft = { basketId: clock.newId(), origin: 'stock-in' as const, lines: added };
    const next = addLine(draft, code, products, clock, current);
    if (next.ok) added = next.basket.lines;
    else message = de.basket.full;
  }

  async function finish(): Promise<void> {
    if (current === undefined) return;
    const { request, invalid } = requestOf(current, rows, added, foods);
    invalidRows = invalid;
    fillErrors = fillProblems(added, fillTexts);
    if (invalid.length > 0 || Object.keys(fillErrors).length > 0) return;
    busy = true;
    message = undefined;
    const result = await sendJson(
      'POST',
      '/api/pantry/stocktake/preview',
      request,
      stocktakePreviewResponse,
    );
    busy = false;
    if (result.ok) preview = result.value;
    else message = de.findings.other;
  }

  async function apply(): Promise<void> {
    if (current === undefined) return;
    busy = true;
    const result = await sendJson(
      'POST',
      '/api/pantry/stocktake',
      requestOf(current, rows, added, foods).request,
      stocktakeResponse,
    );
    busy = false;
    if (!result.ok) {
      message = de.findings.other;
      return;
    }
    done = [...new Set([...done, current])];
    writeDone(storage, done);
    notify(fill(de.stocktake.applied, { ort: currentName }), result.value.tx, 'pantry');
    leave();
    await load();
  }
</script>

<section aria-labelledby="stocktake-title" class="page">
  <h2 id="stocktake-title">{de.stocktake.title}</h2>

  {#if offline}
    <p class="message" role="status">{de.pantry.needOnline}</p>
  {:else if !loaded}
    <p class="muted">…</p>
  {:else if failed}
    <p class="message" role="alert">{de.stocktake.loadFailed}</p>
  {:else if current === undefined}
    <p>{de.stocktake.help}</p>
    <p class="progress">
      {fill(de.stocktake.progress, {
        n: locations.filter((l) => done.includes(l.id)).length,
        m: locations.length,
      })}
    </p>
    <ul class="locations">
      {#each locations as location (location.id)}
        <li>
          <button
            use:tip={de.tips.pantry.stocktakeLocation}
            class="secondary"
            type="button"
            onclick={() => {
              open(location.id);
            }}
          >
            {location.name}
            {#if done.includes(location.id)}
              <span class="done">✓ {de.stocktake.doneMark}</span>
            {/if}
          </button>
        </li>
      {/each}
    </ul>
    <a use:tip={de.tips.common.leave} class="button ghost" href="/vorrat"
      ><Close />{de.editor.cancel}</a
    >
  {:else}
    <h3>{currentName}</h3>
    <p>{de.stocktake.help}</p>

    <h3>{de.stocktake.newHere}</h3>
    <ScanBox onScan={(raw: string) => void scanned(raw)} />
    {#if message}<p class="message" role="alert">{message}</p>{/if}
    {#if added.length > 0}
      <BasketLines
        lines={added}
        {locations}
        {products}
        {foods}
        onList={new Set()}
        lookup={{ enabled: offEnabled, offline }}
        {fillErrors}
        onFillText={(id: string, text: string) => {
          fillTexts[id] = text;
          fillErrors = Object.fromEntries(Object.entries(fillErrors).filter(([key]) => key !== id));
        }}
        onChange={(id: string, update: (line: BasketLine) => BasketLine) => {
          const draft = { basketId: clock.newId(), origin: 'stock-in' as const, lines: added };
          added = updateLine(draft, id, update).lines;
        }}
        onRemove={(id: string) => {
          added = added.filter((line) => line.eventId !== id);
        }}
      />
    {/if}
    {#if added.length >= MAX_BASKET_LINES}<p class="message">{de.basket.full}</p>{/if}

    <h3>{de.stocktake.alreadyHere}</h3>
    {#if rows.length === 0}
      <p class="muted">{de.stocktake.noItems}</p>
    {:else}
      <ul class="rows">
        {#each rows as row, i (row.item.id)}
          {@const rowProduct = products.find((p) => p.id === row.item.productId)}

          <li>
            <label class="tick">
              <input
                type="checkbox"
                name="kept"
                checked={row.kept}
                onchange={(event: Event & { currentTarget: HTMLInputElement }) => {
                  rows[i] = { ...row, kept: event.currentTarget.checked };
                }}
              />
              <span>{row.item.name}</span>
            </label>
            {#if rowProduct !== undefined && packsFit(row, rowProduct)}
              <StocktakePacks
                item={row.item}
                product={rowProduct}
                amount={row.amount}
                onAmount={(text: string) => {
                  if (rows[i]?.amount !== text) rows[i] = { ...row, amount: text };
                }}
              />
            {:else}
              <label>
                {de.stocktake.amount}
                <input
                  name="amount"
                  inputmode="decimal"
                  autocomplete="off"
                  value={row.amount}
                  aria-invalid={invalidRows.includes(row.item.id) ? 'true' : undefined}
                  aria-describedby={invalidRows.includes(row.item.id)
                    ? `amount-error-${row.item.id}`
                    : undefined}
                  oninput={(event: Event & { currentTarget: HTMLInputElement }) => {
                    rows[i] = { ...row, amount: event.currentTarget.value };
                    invalidRows = invalidRows.filter((id) => id !== row.item.id);
                  }}
                />
              </label>
              {#if invalidRows.includes(row.item.id)}
                <p class="error" id="amount-error-{row.item.id}" role="alert">
                  {de.findings.amount}
                </p>
              {/if}
            {/if}
            {#if showsBestBefore(row.item.foodId, foods)}
              <label>
                {de.stocktake.bestBefore}
                <input
                  name="best-before"
                  type="date"
                  value={row.bestBefore}
                  onchange={(event: Event & { currentTarget: HTMLInputElement }) => {
                    rows[i] = { ...row, bestBefore: event.currentTarget.value };
                  }}
                />
              </label>
              <div class="quick">
                {#each QUICK_DATES as quick (quick.label)}
                  <button
                    use:tip={de.tips.pantry.quickDate}
                    class="secondary"
                    type="button"
                    onclick={() => {
                      rows[i] = { ...row, bestBefore: quickDate(today(), quick) };
                    }}>{quick.label}</button
                  >
                {/each}
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}

    {#if preview !== undefined}
      <div class="sheet" role="dialog" aria-label={de.stocktake.done}>
        <h3>{fill(de.stocktake.removes, { n: preview.remove.length })}</h3>
        <ul>
          {#each preview.remove as item (item.id)}<li>{item.name}</li>{/each}
        </ul>
        <h3>{fill(de.stocktake.adds, { n: preview.create.length })}</h3>
        <ul>
          {#each preview.create as item, i (i)}<li>{item.name}</li>{/each}
        </ul>
        <h3>{fill(de.stocktake.updates, { n: preview.update.length })}</h3>
        <ul>
          {#each preview.update as item (item.id)}<li>{item.name}</li>{/each}
        </ul>
        <div class="button-row">
          <button
            use:tip={de.tips.pantry.stocktakeApply}
            type="button"
            class="primary"
            disabled={busy}
            onclick={() => {
              void apply();
            }}
            ><Check />
            {de.stocktake.apply}
          </button>
          <button
            use:tip={de.tips.common.cancel}
            class="secondary"
            type="button"
            onclick={() => {
              preview = undefined;
            }}><Close />{de.editor.cancel}</button
          >
        </div>
      </div>
    {:else}
      <div class="button-row">
        <button
          use:tip={de.tips.pantry.stocktakeDone}
          type="button"
          class="primary"
          disabled={busy}
          onclick={() => void finish()}
          ><Check />
          {de.stocktake.done}
        </button>
        <button
          use:tip={de.tips.pantry.stocktakeBack}
          class="secondary"
          type="button"
          onclick={leave}><ChevronLeft />{de.stocktake.back}</button
        >
      </div>
    {/if}
  {/if}
</section>

<style>
  section {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }
  .quick {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .quick button {
    width: auto;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .rows > li {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 0.75rem;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--border, currentColor);
    border-radius: 0.5rem;
  }
  .tick {
    flex: 1 1 100%;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-weight: 600;
  }
  .sheet {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 0.75rem;
    border: 1px solid var(--soon);
    border-radius: 0.5rem;
  }
  .message {
    color: var(--danger);
    font-weight: 600;
  }
  .muted,
  .done {
    color: var(--muted);
    font-weight: 400;
  }
  h3 {
    margin: 0;
  }
</style>
