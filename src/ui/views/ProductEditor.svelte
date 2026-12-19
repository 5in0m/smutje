<!-- Creates, changes or deletes a product with pack unit, fill and price, shows the base price and how much stock a new fill restated (K2); a new price goes into the history with day and person; barcodes as a list, one more by scan or typing (V5); lookup at Open Food Facts (V6) (ARCHITECTURE.md §8, ADR-012, ADR-017, ADR-027, ADR-048). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import LoadFailed from '../components/LoadFailed.svelte';
  import Scan from '../icons/Scan.svelte';
  import Trash from '../icons/Trash.svelte';
  import ConfirmDialog from '../components/ConfirmDialog.svelte';
  import Close from '../icons/Close.svelte';
  import Check from '../icons/Check.svelte';
  import Sync from '../icons/Sync.svelte';
  import { untrack } from 'svelte';
  import { listPeopleResponse, type PersonView } from '../../domain/contract/accounts.ts';
  import { setPriceResponse } from '../../domain/contract/products.ts';
  import { storeListResponse } from '../../domain/contract/stores.ts';
  import {
    conflictResponse,
    invalidResponse,
    writeResponse,
  } from '../../domain/contract/recipes.ts';
  import { parseScan } from '../../domain/model/ean.ts';
  import { currentPrice } from '../../domain/model/product.ts';
  import {
    productSchema,
    type Food,
    type PantryItem,
    type Product,
    type Store,
  } from '../../domain/model/schema.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import MoreBelow from '../components/MoreBelow.svelte';
  import PriceHistory from '../components/PriceHistory.svelte';
  import BuyHereStores from '../components/BuyHereStores.svelte';
  import PackFields from '../components/PackFields.svelte';
  import ProductLookup from '../components/ProductLookup.svelte';
  import ScanBox from '../components/ScanBox.svelte';
  import { de, fill } from '../i18n/de.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import { productOf } from '../offline/pantry-area.ts';
  import { askLeave, isDirty, setLeaveGuard } from '../leave-guard.ts';
  import { canLookup, currentOfForm, withLookupForm, type LookupPick } from '../product-lookup.ts';
  import { readPantrySnapshot } from '../offline/pantry-local.ts';
  import { readRecipeSnapshot } from '../offline/recipes-local.ts';
  import type { PullResult } from '../offline/sync.ts';
  import { carriedBy, saveBuyHere } from '../buy-here.ts';
  import { scanMessage } from '../stock-in-form.ts';
  import {
    basePriceText,
    codesOf,
    fromProductForm,
    priceLabel,
    priceRows,
    productFindings,
    restatedText,
    toProductForm,
    type ProductField,
    type ProductForm,
    withCode,
    withoutCode,
  } from '../product-form.ts';

  let {
    id,
    notify,
    navigate,
    store,
    offline,
    onPull,
  }: {
    id: string | undefined;
    notify: Notify;
    navigate: (path: string) => void;
    store: LocalStore;
    offline: boolean;
    onPull: (area: SyncArea) => Promise<PullResult>;
  } = $props();

  let form = $state<ProductForm | undefined>(undefined);
  let product = $state<Product | undefined>(undefined);
  let version = $state(0);
  let currency = $state('EUR');
  let foods = $state<Food[]>([]);
  let people = $state<PersonView[] | undefined>(undefined);
  let status = $state<'loading' | 'ready' | 'missing' | 'no-device'>('loading');
  let errors = $state<Partial<Record<ProductField, string>>>({});
  let conflict = $state(false);
  let busy = $state(false);
  let scanning = $state(false);
  let offEnabled = $state(false);
  let pantry = $state<PantryItem[]>([]);
  /** Stores for „Kaufe ich bei“ (L4); `undefined` when they could not be read. */
  let stores = $state<Store[] | undefined>(undefined);
  let buyHereBefore = $state<string[]>([]);
  let buyHere = $state<string[]>([]);

  const rows = $derived(product === undefined ? [] : priceRows(product, currency, people ?? []));

  /** Product and currency from the pantry copy, foods from the recipe copy on the device. */
  /** Counts the reads; a failed read shows the hint instead of „Lädt …“ forever (X5). */
  let loadRun = 0;
  let loadFailed = $state(false);

  async function load(): Promise<void> {
    const run = ++loadRun;
    loadFailed = false;
    try {
      await loadOnce();
    } catch {
      if (run === loadRun) loadFailed = true;
    }
  }

  /** The form as loaded or last saved; typed changes differ from it (ADR-070). */
  let baseline = $state<ProductForm | undefined>(undefined);
  const dirty = $derived(
    status === 'ready' &&
      isDirty(
        { form: baseline, buyHere: [...buyHereBefore].sort() },
        form === undefined
          ? undefined
          : { form: $state.snapshot(form), buyHere: [...buyHere].sort() },
      ),
  );
  $effect(() => {
    setLeaveGuard(dirty ? askLeave : undefined);
  });
  $effect(() => () => {
    setLeaveGuard(undefined);
  });

  async function loadOnce(): Promise<void> {
    status = 'loading';
    errors = {};
    const snapshot = await readPantrySnapshot(store);
    foods = (await readRecipeSnapshot(store))?.foods ?? [];
    if (snapshot === undefined) {
      status = 'no-device';
      return;
    }
    const found = id === undefined ? undefined : productOf(snapshot, id);
    if (id !== undefined && found === undefined) {
      status = 'missing';
      return;
    }
    currency = snapshot.settings.currency;
    pantry = snapshot.items.map((entry) => entry.item);
    offEnabled = snapshot.settings.openFoodFacts;
    product = found?.product;
    version = found?.version ?? 0;
    form = toProductForm(found?.product, foods);
    baseline = $state.snapshot(form);
    await loadStores();
    status = 'ready';
  }

  /** The stores and which of them carry this product; without them the ticks stay away. */
  async function loadStores(): Promise<void> {
    const result = await getJson('/api/stores', storeListResponse);
    if (!result.ok) {
      stores = undefined;
      buyHereBefore = [];
      buyHere = [];
      return;
    }
    stores = result.value.stores.map((entry) => entry.store);
    buyHereBefore = id === undefined ? [] : carriedBy({ kind: 'product', id }, stores);
    buyHere = [...buyHereBefore];
  }

  /** Names for the history; without connection the person column stays empty. */
  async function loadPeople(): Promise<void> {
    const result = await getJson('/api/people', listPeopleResponse);
    if (result.ok) people = result.value.people;
  }

  $effect(() => {
    untrack(() => {
      void load();
      if (id !== undefined && !offline) void loadPeople();
    });
  });

  /** After every write the device takes the pantry again, so that price, day and person are the server's. */
  async function done(
    message: string,
    tx: number | null,
    target?: string,
    productId?: string,
  ): Promise<void> {
    notify(message, tx, 'pantry');
    await onPull('pantry');
    if (productId !== undefined) await applyBuyHere(productId);
    setLeaveGuard(undefined);
    navigate(target ?? '/produkte');
  }

  /** The ticks of „Kaufe ich bei“ go to the stores after the product is saved (L4). */
  async function applyBuyHere(productId: string): Promise<void> {
    if (stores === undefined) return;
    const outcome = await saveBuyHere({ kind: 'product', id: productId }, buyHereBefore, buyHere);
    if (outcome === 'failed') notify(de.buyHere.failed, null);
    else if (outcome === 'saved') await onPull('shopping');
  }

  const card = (productId: string | undefined): string =>
    productId === undefined ? '/produkte' : `/produkte/${encodeURIComponent(productId)}`;

  async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (form === undefined) return;
    const built = fromProductForm(form, foods);
    if (!built.ok) {
      errors = productFindings(built.findings);
      return;
    }
    busy = true;
    conflict = false;
    if (id === undefined) {
      const body =
        built.cents === undefined
          ? { product: built.draft }
          : { product: built.draft, cents: built.cents };
      const result = await sendJson('POST', '/api/products', body, writeResponse);
      busy = false;
      if (result.ok)
        await done(
          de.undo.saved,
          result.value.tx,
          result.value.id === undefined ? undefined : card(result.value.id),
          result.value.id,
        );
      else await failed(result.status, result.body);
      return;
    }
    let tx: number | null = null;
    let current = version;
    let message: string = de.undo.saved;
    const before = fromProductForm(toProductForm(product, foods), foods);
    if (!before.ok || JSON.stringify(before.draft) !== JSON.stringify(built.draft)) {
      const path = `/api/products/${encodeURIComponent(id)}`;
      const result = await sendJson('PUT', path, { product: built.draft, version }, writeResponse);
      if (!result.ok) {
        busy = false;
        await failed(result.status, result.body);
        return;
      }
      tx = result.value.tx;
      current = result.value.version ?? current;
      message = restatedMessage(built.draft) || message;
    }
    if (
      built.cents !== undefined &&
      product !== undefined &&
      built.cents !== currentPrice(product)
    ) {
      const path = `/api/products/${encodeURIComponent(id)}/price`;
      const result = await sendJson(
        'POST',
        path,
        { cents: built.cents, version: current },
        setPriceResponse,
      );
      if (!result.ok) {
        busy = false;
        await failed(result.status, result.body);
        return;
      }
      tx = result.value.tx ?? tx;
    }
    busy = false;
    await done(message, tx, card(id), id);
  }

  /** „1 Eintrag im Vorrat in g umgerechnet.“, counted on the device before saving; empty when the fill is not new. */
  function restatedMessage(draft: Record<string, unknown>): string {
    if (product === undefined || product.pack !== undefined) return '';
    const next = productSchema.safeParse({ ...draft, id: product.id, prices: product.prices });
    return next.success ? restatedText(pantry, next.data) : '';
  }

  /** New product: the scanned code goes into the field in normal form; saved with the form (V12). */
  function scanIntoForm(raw: string): void {
    if (form === undefined) return;
    const scan = parseScan(raw);
    if (!scan.ok) {
      errors = { ...errors, eans: scanMessage(scan) ?? de.scan.badCode };
      return;
    }
    const next = { ...errors };
    delete next.eans;
    errors = next;
    form = withCode(form, scan.code);
    scanning = false;
  }

  /** Command `product.add-ean` at once; the form keeps what was typed and gets the code in normal form. */
  async function addCode(raw: string): Promise<void> {
    if (id === undefined || form === undefined || product === undefined) return;
    const scan = parseScan(raw);
    if (!scan.ok) {
      errors = { ...errors, eans: scanMessage(scan) ?? de.scan.badCode };
      return;
    }
    busy = true;
    const path = `/api/products/${encodeURIComponent(id)}/ean`;
    const result = await sendJson('POST', path, { code: scan.code, version }, setPriceResponse);
    busy = false;
    if (!result.ok) {
      await failedCode(result.status, result.body);
      return;
    }
    clearCodeError();
    scanning = false;
    version = result.value.version;
    product = { ...product, eans: [...product.eans.filter((c) => c !== scan.code), scan.code] };
    form = withCode(form, scan.code);
    // The code is stored at once; only the codes of the baseline move, typed changes stay changes.
    if (baseline !== undefined) baseline = withCode(baseline, scan.code);
    if (result.value.tx !== null) notify(de.undo.saved, result.value.tx, 'pantry');
    await onPull('pantry');
  }

  /** Command `product.update` at once with the stored product minus this code; typed changes stay in the form. */
  async function removeCode(code: string): Promise<void> {
    if (id === undefined || form === undefined || product === undefined) return;
    const without = { ...product, eans: product.eans.filter((c) => c !== code) };
    const built = fromProductForm(toProductForm(without, foods), foods);
    if (!built.ok) return;
    busy = true;
    const path = `/api/products/${encodeURIComponent(id)}`;
    const result = await sendJson('PUT', path, { product: built.draft, version }, writeResponse);
    busy = false;
    if (!result.ok) {
      await failedCode(result.status, result.body);
      return;
    }
    clearCodeError();
    version = result.value.version ?? version;
    product = without;
    form = withoutCode(form, code);
    if (baseline !== undefined) baseline = withoutCode(baseline, code);
    notify(de.undo.saved, result.value.tx, 'pantry');
    await onPull('pantry');
  }

  let deleteDialog = $state<{ ask: () => Promise<boolean> }>();

  async function remove(): Promise<void> {
    if (id === undefined) return;
    if (!(await deleteDialog?.ask())) return;
    busy = true;
    const path = `/api/products/${encodeURIComponent(id)}?version=${String(version)}`;
    const result = await sendJson('DELETE', path, undefined, writeResponse);
    busy = false;
    if (result.ok) await done(de.products.deleted, result.value.tx);
    else await failed(result.status, result.body);
  }

  /** After a code was saved only the message at the codes goes; other messages stay (A8). */
  function clearCodeError(): void {
    const next = { ...errors };
    delete next.eans;
    errors = next;
  }

  /** A conflict while adding or removing a code: take product, version and codes from the fresh copy; what was typed stays (A8). */
  async function failedCode(code: number, body: unknown): Promise<void> {
    if (
      code !== 409 ||
      !conflictResponse.safeParse(body).success ||
      id === undefined ||
      form === undefined
    ) {
      await failed(code, body);
      return;
    }
    await onPull('pantry');
    const snapshot = await readPantrySnapshot(store);
    const found = snapshot === undefined ? undefined : productOf(snapshot, id);
    if (found === undefined) {
      await failed(404, body);
      return;
    }
    const eans = found.product.eans.join(' ');
    product = found.product;
    version = found.version;
    form = { ...form, eans };
    if (baseline !== undefined) baseline = { ...baseline, eans };
    errors = { ...errors, eans: de.editor.changedElsewhere };
  }

  /** „Neu laden“ after a conflict: asks first when something was typed (Q6), then takes the pantry again. */
  async function reloadAfterConflict(): Promise<void> {
    if (dirty && !(await askLeave())) return;
    conflict = false;
    await onPull('pantry');
    await load();
  }

  async function failed(code: number, body: unknown): Promise<void> {
    const invalid = invalidResponse.safeParse(body);
    if (code === 422 && invalid.success) {
      errors = productFindings(invalid.data.findings);
    } else if (code === 409 && conflictResponse.safeParse(body).success) {
      conflict = true;
    } else if (code === 404) {
      await onPull('pantry');
      await load();
    } else {
      errors = { general: de.errors.network };
    }
  }

  let codesSection = $state<HTMLElement | undefined>(undefined);

  const describedBy = (field: ProductField): string | undefined =>
    errors[field] ? `error-${field}` : undefined;
</script>

{#snippet fieldError(field: ProductField)}
  {#if errors[field]}<span class="error" id={`error-${field}`}>{errors[field]}</span>{/if}
{/snippet}

<section aria-labelledby="product-editor-title" class="page">
  <h2 id="product-editor-title">{id === undefined ? de.products.new : de.products.title}</h2>

  {#if offline}<p class="message" role="status">{de.pantry.needOnline}</p>{/if}

  {#if loadFailed}
    <LoadFailed onRetry={() => void load()} />
  {:else if status === 'loading'}
    <p>{de.recipes.loading}</p>
  {:else if status === 'no-device'}
    <p class="empty">{de.pantry.noDevice}</p>
  {:else if status === 'missing' || form === undefined}
    <p role="alert">{de.products.notFound}</p>
  {:else}
    <form onsubmit={save} novalidate>
      <label>
        {de.products.field.name}
        <input
          bind:value={form.name}
          name="name"
          autocomplete="off"
          aria-invalid={errors.name ? 'true' : undefined}
          aria-describedby={describedBy('name')}
        />
        {@render fieldError('name')}
      </label>

      <label>
        {de.household.foodOrArticle}
        <input
          bind:value={form.food}
          name="food"
          list="product-foods"
          autocomplete="off"
          aria-invalid={errors.food ? 'true' : undefined}
          aria-describedby={describedBy('food')}
        />
        <datalist id="product-foods">
          {#each foods as food (food.id)}<option value={food.name}></option>{/each}
        </datalist>
        {@render fieldError('food')}
      </label>

      <PackFields bind:form {errors} />

      <label>
        {priceLabel({ packUnit: form.packKind })}
        <input
          bind:value={form.price}
          name="price"
          inputmode="decimal"
          autocomplete="off"
          aria-invalid={errors.price ? 'true' : undefined}
          aria-describedby={describedBy('price')}
        />
        {#if product !== undefined && basePriceText(product, currency)}
          <span class="hint">{basePriceText(product, currency)}</span>
        {/if}
        {@render fieldError('price')}
      </label>

      {#if stores !== undefined}
        <BuyHereStores {stores} bind:chosen={buyHere} disabled={busy || offline} />
      {/if}

      {#if id === undefined}
        <label>
          {de.products.field.eans}
          <input
            bind:value={form.eans}
            name="eans"
            inputmode="numeric"
            autocomplete="off"
            aria-invalid={errors.eans ? 'true' : undefined}
            aria-describedby={describedBy('eans')}
          />
          {@render fieldError('eans')}
        </label>
        {#if scanning}
          <ScanBox
            onScan={(raw: string) => {
              scanIntoForm(raw);
            }}
          />
        {:else}
          <button
            use:tip={de.tips.products.scanNew}
            class="secondary"
            type="button"
            disabled={busy}
            onclick={() => {
              scanning = true;
            }}><Scan />{de.products.scanNew}</button
          >
        {/if}
        {#if canLookup({ offline, enabled: offEnabled, codes: codesOf(form).length })}
          {@const first = codesOf(form)[0]}
          {#if first !== undefined}
            {#key first}
              <ProductLookup
                target={{
                  kind: 'draft',
                  code: first,
                  current: currentOfForm(form, foods),
                  onPick: (pick: LookupPick) => {
                    if (form !== undefined) form = withLookupForm(form, pick, foods);
                  },
                }}
                {foods}
                disabled={busy}
              />
            {/key}
          {/if}
        {/if}
      {/if}

      {#if errors.general}<p class="message" role="alert">{errors.general}</p>{/if}
      {#if conflict}
        <div class="message" role="alert">
          <p>{de.editor.conflictItem}</p>
          <button
            use:tip={de.tips.recipes.reload}
            class="secondary"
            type="button"
            onclick={reloadAfterConflict}><Sync />{de.editor.reload}</button
          >
        </div>
      {/if}

      <div class="button-row">
        <button
          use:tip={de.tips.common.save}
          type="submit"
          class="primary"
          disabled={busy || offline}><Check />{de.pantry.save}</button
        >
        <a
          use:tip={de.tips.common.leave}
          class="button ghost"
          href={id === undefined ? '/produkte' : card(id)}><Close />{de.editor.cancel}</a
        >
        {#if id !== undefined}
          <button
            use:tip={de.tips.products.delete}
            type="button"
            class="danger"
            onclick={remove}
            disabled={busy || offline}
            ><Trash />
            {de.pantry.delete}
          </button>
        {/if}
      </div>
    </form>

    {#if id !== undefined}
      <section class="codes" aria-labelledby="codes-title" bind:this={codesSection}>
        <h3 id="codes-title">{de.products.field.eans}</h3>
        <ul>
          {#each codesOf(form) as code (code)}
            <li>
              <span class="code">{code}</span>
              <button
                use:tip={de.tips.products.removeCode}
                class="secondary icon-button"
                type="button"
                disabled={busy || offline}
                onclick={() => void removeCode(code)}
                aria-label={de.scan.remove}><Trash /></button
              >
            </li>
          {/each}
        </ul>
        {#if scanning && !offline}
          <ScanBox onScan={(raw: string) => void addCode(raw)} />
        {:else}
          <button
            use:tip={de.tips.products.addCode}
            class="secondary"
            type="button"
            disabled={busy || offline}
            onclick={() => {
              scanning = true;
            }}><Scan />{de.products.addCode}</button
          >
        {/if}
        {#if errors.eans}<p class="error" role="alert">{errors.eans}</p>{/if}
      </section>
      <MoreBelow target={codesSection} label={de.products.moreBelow} />
      {#if product !== undefined && canLookup( { offline, enabled: offEnabled, codes: product.eans.length } )}
        <ProductLookup
          target={{
            kind: 'product',
            product,
            version,
            onApplied: (tx: number) => void done(de.undo.saved, tx, card(id)),
            onFailed: (code: number, body: unknown) => void failed(code, body),
          }}
          {foods}
          disabled={busy}
        />
      {/if}
    {/if}

    <PriceHistory {rows} withPerson={people !== undefined} />
  {/if}
</section>

<ConfirmDialog
  bind:this={deleteDialog}
  text={fill(de.confirm.delete, { name: form?.name.trim() ?? '' })}
  confirm={de.pantry.delete}
  confirmTip={de.tips.confirmDelete.yes}
  cancel={de.editor.cancel}
  cancelTip={de.tips.confirmDelete.no}
  danger
/>

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .codes {
    margin-top: 1.5rem;
  }
  .codes ul {
    list-style: none;
    margin: 0 0 0.75rem;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .codes li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }
  .codes .code {
    font-variant-numeric: tabular-nums;
  }
  .codes li button {
    width: auto;
  }
  .hint {
    color: var(--muted);
    font-size: 0.875rem;
  }
  .error {
    color: var(--danger);
    font-weight: 600;
  }
  .message {
    color: var(--danger);
    font-weight: 600;
  }
  .empty {
    color: var(--muted);
  }
</style>
