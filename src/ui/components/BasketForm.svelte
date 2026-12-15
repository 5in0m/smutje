<!-- Scanning into a basket on the device, with or without network: the open basket is kept in `pending`, confirming sends at once or waits; waiting baskets can be taken back; lines take photos, a photo alone makes a line without code (ADR-017, ADR-026, ADR-028, ADR-038). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import BoxIn from '../icons/BoxIn.svelte';
  import Close from '../icons/Close.svelte';
  import Plus from '../icons/Plus.svelte';
  import { untrack } from 'svelte';
  import type { ShoppingSnapshot } from '../../domain/contract/shopping.ts';
  import { productByCodeResponse } from '../../domain/contract/stock-in.ts';
  import { matchBasketToList } from '../../domain/model/basket-shopping.ts';
  import {
    MAX_BASKET_LINES,
    type BasketLine,
    type BasketOrigin,
  } from '../../domain/model/basket.ts';
  import { parseScan } from '../../domain/model/ean.ts';
  import { locationFor } from '../../domain/model/pantry.ts';
  import type { Food, Product, Settings } from '../../domain/model/schema.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import { getJson } from '../api/client.ts';
  import { sendWaitingBaskets } from '../basket-flow.ts';
  import { today } from '../clock.ts';
  import { de, fill } from '../i18n/de.ts';
  import type { LocalStore, PendingChange } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import {
    addLine,
    basketsToSend,
    confirm,
    draftOf,
    inRecentBasket,
    openBasket,
    removeLine,
    storeConfirmed,
    storeDraft,
    takeBack,
    updateLine,
    type BasketDraft,
  } from '../offline/basket-local.ts';
  import type { DeviceState } from '../offline/device.ts';
  import { readPantrySnapshot } from '../offline/pantry-local.ts';
  import {
    newPendingPhoto,
    pendingPhotos,
    removeOrphanPhotos,
    withoutPhoto,
  } from '../offline/photo-local.ts';
  import { shrinkPantryPhoto } from '../pantry-photo.ts';
  import { readRecipeSnapshot } from '../offline/recipes-local.ts';
  import { pendingEventsOf, readShoppingSnapshot } from '../offline/shopping-local.ts';
  import type { PullResult } from '../offline/sync.ts';
  import { fillProblems, scanMessage, sendText, withoutHouseholdDates } from '../stock-in-form.ts';
  import BasketLines from './BasketLines.svelte';
  import LinePhoto from './LinePhoto.svelte';
  import ScanBox from './ScanBox.svelte';
  import UnsentBaskets from './UnsentBaskets.svelte';

  let {
    origin,
    title,
    empty,
    confirmText,
    bookedText,
    notify,
    store,
    device,
    offline,
    onPull,
    onDone,
  }: {
    origin: BasketOrigin;
    title: string;
    empty: string;
    /** The button, with `{n}` for the number of lines. */
    confirmText: string;
    /** The notice after booking, with `{n}` for the pantry items. */
    bookedText: string;
    notify: Notify;
    store: LocalStore;
    device: DeviceState;
    offline: boolean;
    onPull: (area: SyncArea) => Promise<PullResult>;
    /** After confirming, whether it went out or waits. */
    onDone: () => void;
  } = $props();

  const clock = { newId: () => crypto.randomUUID(), now: () => new Date().toISOString() };

  let draft = $state<BasketDraft | undefined>(undefined);
  let createdAt = '';
  let pending = $state<PendingChange[]>([]);
  let products = $state<Product[]>([]);
  let foods = $state<Food[]>([]);
  let locations = $state<Settings['locations']>([]);
  let offEnabled = $state(false);
  let basketCodes: { code: string; date: string }[] = [];
  let shopping = $state<ShoppingSnapshot | undefined>(undefined);
  let message = $state<string | undefined>(undefined);
  /** A change of the open basket that could not be kept on the device. */
  let saveError = $state<string | undefined>(undefined);
  /** A code bought with a basket lately; stock-in asks before taking it. */
  let asked = $state<string | undefined>(undefined);
  let busy = $state(false);
  /** Codes asked at the server right now; a second scan meanwhile counts as one. */
  let asking: string[] = [];

  const lines = $derived(draft?.lines ?? []);
  /** What is typed in „Inhalt“ per line, and the lines whose text is no amount (Q3). */
  let fillTexts = $state<Record<string, string>>({});
  let fillErrors = $state<Record<string, string>>({});
  const waiting = $derived(basketsToSend(pending));
  const photos = $derived(pendingPhotos(pending));
  const onList = $derived.by(() => {
    const list = shopping?.list?.list;
    if (origin !== 'basket' || list === undefined || shopping === undefined)
      return new Set<string>();
    const events = [...shopping.events, ...pendingEventsOf(pending)];
    const hits = matchBasketToList({ lines, list, events, productIds: new Map(), products });
    return new Set(hits.map((hit) => hit.eventId));
  });

  async function load(): Promise<void> {
    await removeOrphanPhotos(store);
    pending = await store.listPending();
    const open = draftOf(pending, origin);
    draft = open?.draft ?? openBasket(pending, origin, clock);
    createdAt = open?.createdAt ?? clock.now();
    const snapshot = await readPantrySnapshot(store);
    products = (snapshot?.products ?? []).map((entry) => entry.product);
    basketCodes = snapshot?.basketCodes ?? [];
    locations = snapshot?.settings.locations ?? [];
    offEnabled = snapshot?.settings.openFoodFacts ?? false;
    foods = (await readRecipeSnapshot(store))?.foods ?? [];
    shopping = await readShoppingSnapshot(store);
  }

  $effect(() => {
    untrack(() => void load());
  });

  /** Keeps the open basket on the device; an empty one is not kept. */
  /** Changes of the open basket run one after the other, each on the result of the one before. */
  let queue: Promise<void> = Promise.resolve();

  /**
   * Keeps the open basket on the device (an empty one is not kept) and shows it only once the write
   * is done, so that a restart right after never loses a line (Falle IndexedDB, P5).
   */
  function save(update: (current: BasketDraft) => BasketDraft | undefined): Promise<void> {
    queue = queue.then(async () => {
      if (draft === undefined) return;
      const next = update($state.snapshot(draft));
      if (next === undefined) return;
      try {
        if (next.lines.length === 0) await store.removePending([next.basketId]);
        else await storeDraft(store, next, createdAt);
      } catch {
        // The line stays unshown; the queue goes on and the next success clears the message (Q5).
        saveError = de.scan.saveFailed;
        return;
      }
      saveError = undefined;
      draft = next;
      pending = await store.listPending();
      device.pending = pending.length;
    });
    // Anything else that fails leaves the line unshown; later changes still run.
    queue = queue.catch(() => undefined);
    return queue;
  }

  function locationOf(product: Product | undefined): string {
    return locationFor(
      foods.find((food) => food.id === product?.foodId),
      locations,
    );
  }

  /** The copy on the device first; with network the server may know a newer product. */
  async function lookup(code: string): Promise<Product | undefined> {
    const known = products.find((product) => product.eans.includes(code));
    if (known !== undefined || offline) return known;
    const result = await getJson(
      `/api/products/by-code/${encodeURIComponent(code)}`,
      productByCodeResponse,
    );
    if (!result.ok) return undefined;
    products = [...products, result.value.product];
    return result.value.product;
  }

  async function add(code: string): Promise<void> {
    if (draft === undefined || asking.includes(code)) return;
    asking = [...asking, code];
    const product = await lookup(code);
    asking = asking.filter((c) => c !== code);
    const locationId = locationOf(product);
    await save((current) => {
      const result = addLine(current, code, products, clock, locationId);
      if (result.ok) return result.basket;
      message = de.basket.full;
      return undefined;
    });
  }

  async function scanned(raw: string): Promise<void> {
    const result = parseScan(raw);
    message = scanMessage(result);
    if (!result.ok || draft === undefined) return;
    const { code } = result;
    const inDraft = draft.lines.some((line) => line.code === code);
    if (!inDraft && origin === 'stock-in' && inRecentBasket(code, pending, basketCodes, today())) {
      asked = code;
      return;
    }
    await add(code);
  }

  async function change(eventId: string, update: (line: BasketLine) => BasketLine): Promise<void> {
    await save((current) => updateLine(current, eventId, update));
  }

  async function remove(eventId: string): Promise<void> {
    await save((current) => removeLine(current, eventId));
    await dropOrphanPhotos();
  }

  async function dropOrphanPhotos(): Promise<void> {
    await removeOrphanPhotos(store);
    pending = await store.listPending();
    device.pending = pending.length;
  }

  /** Shrinks the photo, keeps it in `pending` (at most 10) and lets `place` name it in the basket. */
  async function withPhoto(
    file: File,
    place: (current: BasketDraft, pendingId: string) => BasketDraft | undefined,
  ): Promise<void> {
    message = undefined;
    const base64 = await shrinkPantryPhoto(file);
    if (base64 === undefined) {
      message = de.findings.other;
      return;
    }
    const added = newPendingPhoto(await store.listPending(), base64, clock.newId(), clock.now());
    if (!added.ok) {
      message = de.photo.tooMany;
      return;
    }
    await store.addPending(added.change);
    await save((current) => place(current, added.change.id));
    await dropOrphanPhotos();
  }

  /** A photo alone: a line without code, named „Foto“ until the user types a name. */
  function photoLine(file: File): Promise<void> {
    return withPhoto(file, (current, pendingId) => {
      if (current.lines.length >= MAX_BASKET_LINES) {
        message = de.basket.full;
        return undefined;
      }
      const line: BasketLine = {
        eventId: clock.newId(),
        name: de.photo.take,
        photoPendingId: pendingId,
        locationId: locationOf(undefined),
        at: clock.now(),
      };
      return { ...current, lines: [line, ...current.lines] };
    });
  }

  async function removePhoto(eventId: string): Promise<void> {
    await save((current) => updateLine(current, eventId, withoutPhoto));
    await dropOrphanPhotos();
  }

  async function takeBackBasket(basketId: string): Promise<void> {
    const id = takeBack(pending, basketId);
    if (id === undefined) return;
    await store.removePending([id]);
    await dropOrphanPhotos();
  }

  async function confirmNow(): Promise<void> {
    await queue;
    if (draft === undefined) return;
    const plain = $state.snapshot(draft);
    fillErrors = fillProblems(plain.lines, fillTexts);
    if (Object.keys(fillErrors).length > 0) return;
    const result = confirm(
      { ...plain, lines: withoutHouseholdDates(plain.lines, products, foods) },
      pending,
      clock.now(),
    );
    if (!result.ok) {
      if (result.reason === 'too-many-baskets') message = de.basket.tooMany;
      return;
    }
    busy = true;
    message = undefined;
    await storeConfirmed(store, result.basket, createdAt);
    const sent = offline ? undefined : await sendWaitingBaskets(device, store, onPull);
    busy = false;
    await load();
    device.pending = pending.length;
    const ownGone = !basketsToSend(pending).some(
      (w) => w.basket.basketId === result.basket.basketId,
    );
    if (sent !== undefined && ownGone) {
      notify(
        sendText(sent, bookedText),
        sent.tx,
        origin === 'basket' ? 'shopping-pantry' : 'pantry',
      );
    } else {
      const refused = sent !== undefined && sent.rejected > 0;
      notify(refused ? de.basket.rejected : de.basket.waiting, null);
    }
    onDone();
  }
</script>

<section aria-labelledby="basket-title">
  <h2 id="basket-title">{title}</h2>

  <UnsentBaskets {waiting} onTakeBack={(id: string) => void takeBackBasket(id)} />

  <ScanBox onScan={(raw: string) => void scanned(raw)} />
  <LinePhoto base64={undefined} onPick={(file: File) => void photoLine(file)} onRemove={() => {}} />

  {#if message}<p class="message" role="alert">{message}</p>{/if}
  {#if saveError}<p class="message" role="alert">{saveError}</p>{/if}

  {#if asked !== undefined}
    {@const code = asked}
    <div class="ask" role="alert">
      <p>{de.stockIn.alreadyInBasket} <span class="code">{code}</span></p>
      <div class="button-row">
        <button
          use:tip={de.tips.basket.anyway}
          type="button"
          class="primary"
          onclick={() => {
            asked = undefined;
            void add(code);
          }}><Plus />{de.stockIn.anyway}</button
        >
        <button
          use:tip={de.tips.basket.skip}
          class="secondary"
          type="button"
          onclick={() => {
            asked = undefined;
          }}><Close />{de.stockIn.skip}</button
        >
      </div>
    </div>
  {/if}

  {#if lines.length === 0}
    <p class="empty">{empty}</p>
  {:else}
    <BasketLines
      {lines}
      {locations}
      {products}
      {foods}
      {onList}
      lookup={{ enabled: offEnabled, offline }}
      {fillErrors}
      onFillText={(id: string, text: string) => {
        fillTexts[id] = text;
        fillErrors = Object.fromEntries(Object.entries(fillErrors).filter(([key]) => key !== id));
      }}
      onChange={(id: string, update: (line: BasketLine) => BasketLine) => void change(id, update)}
      onRemove={(id: string) => void remove(id)}
      {photos}
      onPhoto={(id: string, file: File) =>
        void withPhoto(file, (current, pendingId) =>
          updateLine(current, id, (line) => ({ ...line, photoPendingId: pendingId })),
        )}
      onPhotoRemove={(id: string) => void removePhoto(id)}
    />
  {/if}

  <div class="button-row">
    <button
      use:tip={de.tips.basket.confirm}
      type="button"
      class="primary"
      disabled={busy || lines.length === 0}
      onclick={() => void confirmNow()}
      ><BoxIn />
      {fill(confirmText, { n: lines.length })}
    </button>
  </div>
</section>

<style>
  section {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }
  .ask {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 0.75rem;
    border: 1px solid var(--soon);
    border-radius: 0.5rem;
  }
  .ask p {
    margin: 0;
    font-weight: 600;
  }
  .code {
    font-weight: 400;
    color: var(--muted);
  }
  .message {
    color: var(--danger);
    font-weight: 600;
  }
  .empty {
    color: var(--muted);
  }
</style>
