<!-- Shopping list from the device by aisle, A–Z, recipe or newest, sorted for a chosen store; „Was fehlt?“ with suggestions (focused by `?aufschreiben`, U3), also without network: tap = bought without network, menu per line, conflicts, send bar; creating and refreshing the list online (ARCHITECTURE.md §8, ADR-013, ADR-014, ADR-017, ADR-028, ADR-043). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Plus from '../icons/Plus.svelte';
  import Basket from '../icons/Basket.svelte';
  import { tick, untrack } from 'svelte';
  import { writeResponse } from '../../domain/contract/recipes.ts';
  import {
    deviceEventSchema,
    sendEventsResponse,
    type DeviceEvent,
    type ShoppingSnapshot,
  } from '../../domain/contract/shopping.ts';
  import type { Food, LineStatus, Product } from '../../domain/model/schema.ts';
  import { storeOfLine, storesFor } from '../../domain/model/stores.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import { sendJson } from '../api/client.ts';
  import { today } from '../clock.ts';
  import ShoppingAdd from '../components/ShoppingAdd.svelte';
  import ShoppingConflict from '../components/ShoppingConflict.svelte';
  import ShoppingCreate from '../components/ShoppingCreate.svelte';
  import ShoppingLineMenu from '../components/ShoppingLineMenu.svelte';
  import ShoppingLineRow from '../components/ShoppingLineRow.svelte';
  import { rangeText } from '../shopping-range.ts';
  import ShoppingRefresh from '../components/ShoppingRefresh.svelte';
  import ShoppingSendBar from '../components/ShoppingSendBar.svelte';
  import ShoppingSortBar from '../components/ShoppingSortBar.svelte';
  import SyncButton from '../components/SyncButton.svelte';
  import { de, fill } from '../i18n/de.ts';
  import type { LocalStore, PendingChange, ShoppingSort } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import { noteOwnTx, type DeviceState } from '../offline/device.ts';
  import { readPantrySnapshot } from '../offline/pantry-local.ts';
  import { readRecipeSnapshot } from '../offline/recipes-local.ts';
  import {
    addShoppingEvents,
    lineView,
    nextEvent,
    pendingAddsOf,
    pendingEventEntriesOf,
    pendingEventsOf,
    pendingOf,
    readShoppingSnapshot,
    undoPending,
    type Clock,
    type LineView,
  } from '../offline/shopping-local.ts';
  import { sendShoppingAll } from '../offline/shopping-add-send.ts';
  import { nameOfKey } from '../offline/shopping-discard.ts';
  import { putLineOnList } from '../offline/shopping-add.ts';
  import { basketsToSend } from '../offline/basket-local.ts';
  import { sendWaitingBaskets } from '../basket-flow.ts';
  import { sendText, unsentText } from '../stock-in-form.ts';
  import type { PullResult } from '../offline/sync.ts';
  import {
    groupLines,
    sendItems,
    SHOPPING_SORTS,
    splitArchived,
    splitNotBought,
    toBuyCount,
    totalText,
    withToPantry,
    type AddChoice,
    type LineGroup,
  } from '../shopping-view.ts';
  import { track } from '../track.ts';

  let {
    reloadKey,
    device,
    store,
    offline,
    notify,
    onPull,
    write = false,
  }: {
    reloadKey: number;
    device: DeviceState;
    store: LocalStore;
    offline: boolean;
    notify: Notify;
    onPull: (area: SyncArea) => Promise<PullResult>;
    /** `?aufschreiben` from „Heute“: „Was fehlt?“ gets the focus (U3). */
    write?: boolean;
  } = $props();

  /** `undefined` until read, `null` without a copy on the device. */
  let snapshot = $state<ShoppingSnapshot | null | undefined>(undefined);
  let pending = $state<PendingChange[]>([]);
  let products = $state<Product[]>([]);
  let foods = $state<Food[]>([]);
  let dialog = $state<'create' | 'refresh' | undefined>(undefined);
  let menuKey = $state<string | undefined>(undefined);
  let conflictKey = $state<string | undefined>(undefined);
  let recipeNames = $state<ReadonlyMap<string, string>>(new Map());
  /** The archive opens by itself when a suggestion points to an archived line. */
  let archiveOpen = $state(false);
  /** The not-bought section starts closed; it opens when a suggestion points to one of its lines (E12). */
  let notBoughtOpen = $state(false);
  let message = $state('');
  /** What the single live region of the page says (P22). */
  let announcement = $state('');
  /** The store chosen on this device; empty = none (ADR-014). */
  let storeId = $state('');
  /** The sorting chosen on this device (P22). */
  let sort = $state<ShoppingSort>('aisle');
  /** „Laden und Zettel“ opens by itself without a list or with news, never closes by itself. */
  let moreOpen = $state(false);
  /** The device copy could not be read (X2). */
  let loadError = $state(false);
  const day = today();
  const clock: Clock = { newId: () => crypto.randomUUID(), now: () => new Date().toISOString() };

  const info = $derived(device.areas.shopping);
  const entry = $derived(snapshot?.list ?? undefined);
  const events = $derived(pendingEventsOf(pending));
  const adds = $derived(pendingAddsOf(pending));
  const baskets = $derived(basketsToSend(pending));
  const views = $derived(snapshot ? lineView(snapshot, events, adds, { foods, products }) : []);
  const items = $derived(sendItems(pendingEventEntriesOf(pending), views));
  const willBook = $derived(
    items.filter((item) => item.toPantry).length +
      baskets.reduce((sum, waiting) => sum + waiting.basket.lines.length, 0),
  );
  const stores = $derived(snapshot?.stores ?? []);
  const chosenStore = $derived(stores.find((entry) => entry.id === storeId));
  const split = $derived(splitArchived(views));
  const parts = $derived(splitNotBought(split.active));
  const open = $derived(toBuyCount(split.active));
  /** A–Z and newest are one group without a heading; the list is named by the sorting. */
  const untitled = $derived(sort === 'alpha' || sort === 'added');
  const createdAt = $derived(entry?.list.createdAt ?? '');
  const groups = $derived(
    groupLines(parts.rest, sort, chosenStore, recipeNames, createdAt, stores),
  );
  const notBoughtGroups = $derived(
    groupLines(parts.notBought, sort, chosenStore, recipeNames, createdAt, stores),
  );
  const archivedGroups = $derived(
    groupLines(split.archived, sort, chosenStore, recipeNames, createdAt, stores),
  );
  const conflict = $derived(views.find((view) => view.line.key === conflictKey));
  const currency = $derived(snapshot?.settings.currency ?? 'EUR');
  const news = $derived(device.news?.shopping.count ?? 0);
  const changes = $derived([
    ...baskets.map(unsentText),
    ...adds.map((add) => fill(de.shopping.addPending, { name: add.name })),
    ...events
      .filter((event) => event.status !== 'bought')
      .map((event) => {
        const name =
          views.find((view) => view.line.key === event.key)?.line.name ??
          nameOfKey(event.key, foods);
        return `${name}: ${de.shopping.status[event.status]}`;
      }),
  ]);

  /** Counts the reads; only the newest one writes its result (X2). */
  let loadRun = 0;

  /** Reads the device; a failed read shows a hint instead of „Lädt …“ forever (X2). */
  async function load(): Promise<void> {
    const run = ++loadRun;
    try {
      const read = (await readShoppingSnapshot(store)) ?? null;
      const waiting = await store.listPending();
      const pantry = await readPantrySnapshot(store);
      const recipes = await readRecipeSnapshot(store);
      const meta = await store.readMeta();
      if (run !== loadRun) return;
      snapshot = read;
      if (!read?.list) moreOpen = true;
      pending = waiting;
      products = (pantry?.products ?? []).map((p) => p.product);
      foods = recipes?.foods ?? [];
      recipeNames = new Map(recipes?.recipes.map(({ recipe }) => [recipe.id, recipe.title]) ?? []);
      storeId = meta.shoppingStoreId ?? '';
      sort = SHOPPING_SORTS.find((choice) => choice === meta.shoppingSort) ?? 'aisle';
      loadError = false;
    } catch {
      if (run !== loadRun) return;
      snapshot = null;
      loadError = true;
      moreOpen = true;
    }
  }

  /** Keeps a bought item out of the pantry or lets it in again; the waiting change is replaced as a whole (E8). */
  async function toggleToPantry(pendingId: string, toPantry: boolean): Promise<void> {
    const change = pending.find((entry) => entry.id === pendingId);
    const parsed = deviceEventSchema.safeParse(change?.body);
    if (change === undefined || !parsed.success) return;
    await store.replacePending({ ...change, body: withToPantry(parsed.data, toPantry) });
    await load();
    const name = items.find((item) => item.pendingId === pendingId)?.name ?? parsed.data.key;
    await announce(
      fill(toPantry ? de.shopping.announceToPantry : de.shopping.announceNotToPantry, { name }),
    );
  }

  async function chooseStore(): Promise<void> {
    await store.writeMeta({ shoppingStoreId: storeId });
  }

  async function chooseSort(choice: ShoppingSort): Promise<void> {
    // Stored first: what shows as chosen survives a reload.
    await store.writeMeta({ shoppingSort: choice });
    sort = choice;
  }

  /** Says the text in the live region; emptied first so the same text is said again. */
  async function announce(text: string): Promise<void> {
    announcement = '';
    await tick();
    announcement = text;
  }

  /** The stores the menu offers: all that have the food, except the one the line belongs to now (ADR-063). */
  function elsewhereOf(view: LineView): { id: string; name: string }[] {
    if (view.line.foodId === undefined) return [];
    const owner = storeOfLine(view.line, view.storeId, chosenStore?.id, stores);
    return storesFor(view.line.foodId, stores).filter((entry) => entry.id !== owner?.id);
  }

  const storeName = (id: string | null | undefined): string | undefined =>
    id === null || id === undefined ? undefined : stores.find((entry) => entry.id === id)?.name;

  async function planElsewhere(view: LineView, target: string | null): Promise<void> {
    menuKey = undefined;
    if (entry !== undefined) await record(nextEvent(view, entry.list.id, 'planned', clock, target));
  }

  $effect(() => {
    if (news > 0) moreOpen = true;
  });

  $effect(() => {
    track(reloadKey, info?.pulledAt, info?.count, device.pending);
    untrack(() => void load());
  });

  // Back from the background (app on the home screen), the device is read again (X2).
  $effect(() => {
    const listener = (): void => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', listener);
    return () => {
      document.removeEventListener('visibilitychange', listener);
    };
  });

  async function record(event: DeviceEvent): Promise<void> {
    await store.addPending(pendingOf(event));
    device.pending = (await store.listPending()).length;
    await load();
  }

  /**
   * Ticks a planned line, opens a conflict, or takes an own unsent tick back. The line stays where
   * it is until sent, so the focus stays on it; the live region says what is left.
   */
  async function tap(view: LineView): Promise<void> {
    const key = view.line.key;
    if (view.status === 'conflict') conflictKey = key;
    else if (view.status === 'bought' && view.unsent) await takeBack(view);
    else if (view.status === 'planned' && entry !== undefined) {
      await record(nextEvent(view, entry.list.id, 'bought', clock));
      await announce(
        open === 0
          ? de.shopping.allDone
          : fill(de.shopping.announceBought, { name: view.line.name, n: open }),
      );
    }
    await tick();
    document.querySelector<HTMLElement>(`li[data-key="${CSS.escape(key)}"] .tap`)?.focus();
  }

  async function setStatus(view: LineView, status: LineStatus): Promise<void> {
    menuKey = undefined;
    if (entry !== undefined) await record(nextEvent(view, entry.list.id, status, clock));
  }

  /** Long press: not bought, and back to planned; no question asked (E13). */
  async function hold(view: LineView): Promise<void> {
    const back = view.status === 'not-bought';
    await setStatus(view, back ? 'planned' : 'not-bought');
    await announce(
      fill(back ? de.shopping.announceBack : de.shopping.announceNotBought, {
        name: view.line.name,
      }),
    );
  }

  async function takeBack(view: LineView): Promise<void> {
    menuKey = undefined;
    const id = undoPending(pending, view.line.key);
    if (id === undefined) return;
    await store.removePending([id]);
    device.pending = (await store.listPending()).length;
    await load();
  }

  /**
   * Sends baskets, lines written down and events in this order (ADR-028, ADR-043); the text says how
   * it went. What went into the pantry is shown with „Rückgängig“ for the last write (then the text
   * is empty).
   */
  async function send(): Promise<string> {
    /** What the events booked into the pantry, with the last transaction that did. */
    const fromList: { booked: number; skipped: number; tx: number | null } = {
      booked: 0,
      skipped: 0,
      tx: null,
    };
    const result = await sendShoppingAll({
      baskets: () => sendWaitingBaskets(device, store, onPull),
      adds: {
        store,
        post: (listId, body) =>
          sendJson(
            'POST',
            `/api/shopping/lists/${encodeURIComponent(listId)}/lines`,
            body,
            writeResponse,
          ),
        onAdded: (tx) => noteOwnTx(device, store, tx),
      },
      events: {
        store,
        post: async (body) => {
          const answer = await sendJson('POST', '/api/shopping/events', body, sendEventsResponse);
          const pantryItems = answer.ok ? (answer.value.booked?.pantryItems ?? 0) : 0;
          const purchases = answer.ok ? (answer.value.booked?.purchases ?? 0) : 0;
          if (answer.ok && purchases > 0) {
            fromList.booked += pantryItems;
            fromList.skipped += Math.max(0, purchases - pantryItems);
            fromList.tx = answer.value.tx;
          }
          return answer;
        },
        onConfirmed: async (done, tx) => {
          await addShoppingEvents(device, store, done);
          if (tx !== null) await noteOwnTx(device, store, tx);
        },
        pull: onPull,
      },
    });
    device.pending = (await store.listPending()).length;
    await load();
    const { baskets: fromBaskets, adds: fromAdds, events: fromEvents } = result;
    if (fromBaskets.failure !== undefined || fromAdds?.failure !== undefined) {
      return de.shopping.sendFailed;
    }
    if (fromEvents !== undefined && !fromEvents.ok) return de.shopping.sendFailed;
    const booked = fromList.booked + fromBaskets.booked;
    const bookTx = fromList.tx ?? fromBaskets.tx;
    const skipped = fromList.skipped;
    if (booked > 0 || skipped > 0) {
      // Bought without a pantry entry is named after the pantry part, or alone (E8).
      const parts = [
        ...(booked > 0 ? [fill(de.shopping.sent, { n: booked })] : []),
        ...(skipped > 0 ? [fill(de.shopping.sentSkipped, { n: skipped })] : []),
      ];
      notify(parts.join(' · '), bookTx, 'shopping-pantry');
    }
    const lost = (fromAdds?.rejected ?? []).map((name) => fill(de.shopping.addRejected, { name }));
    // Events whose line or list is gone were dropped; name them (X14).
    const gone = (fromEvents?.dropped ?? []).map((event) =>
      fill(de.shopping.dropped, { name: nameOfKey(event.key, foods) }),
    );
    // Merged products and refused baskets, without the booked count the notice already shows.
    const fromBasketsOnly = sendText({ ...fromBaskets, sent: 0 });
    const refused = (fromEvents?.rejected.length ?? 0) + (fromAdds?.kept ?? 0);
    const text =
      refused > 0
        ? fill(de.shopping.rejected, { n: refused })
        : booked > 0 || skipped > 0 || lost.length > 0 || gone.length > 0
          ? ''
          : de.shopping.sentOnly;
    return [fromBasketsOnly, ...lost, ...gone, text].filter((part) => part !== '').join(' ');
  }

  /** Resolving goes out at once; an empty text means it went through. */
  async function resolve(event: DeviceEvent): Promise<string> {
    if (offline) return de.shopping.needOnline;
    await record(event);
    const text = await send();
    return text === de.shopping.sentOnly ? '' : text;
  }

  /** After a write on the server: own command, then the areas it changed. */
  async function afterServer(tx: number | null, area: 'shopping' | 'pantry'): Promise<void> {
    menuKey = undefined;
    if (tx !== null) await noteOwnTx(device, store, tx);
    await onPull('shopping');
    if (area === 'pantry') await onPull('pantry');
  }

  /** Removes an own line on the server; the notice offers „Rückgängig“ (E15). */
  async function removeLine(view: LineView): Promise<void> {
    message = '';
    if (entry === undefined) return;
    const result = await sendJson(
      'POST',
      `/api/shopping/lists/${encodeURIComponent(entry.list.id)}/lines/remove`,
      { version: entry.version, key: view.line.key },
      writeResponse,
    );
    if (!result.ok) {
      message = result.status === 0 ? de.shopping.needOnline : de.shopping.failed;
      return;
    }
    const text = fill(de.shopping.removed, { name: view.line.name });
    notify(text, result.value.tx, 'shopping');
    await afterServer(result.value.tx, 'shopping');
    await tick();
    document.querySelector<HTMLElement>('#shopping-add')?.focus();
    await announce(text);
  }

  /**
   * Sends a typed or chosen line (E6); without network it waits on the device and goes out with
   * „Senden“ (ADR-043). `true` when it is on the list.
   */
  async function addLine(choice: AddChoice): Promise<boolean> {
    message = '';
    if (entry === undefined) return false;
    const outcome = await putLineOnList({
      store,
      device,
      list: { id: entry.list.id, version: entry.version },
      offline,
      choice,
      catalog: { foods, products },
      knownKeys: new Set(views.map((view) => view.line.key)),
      clock,
    });
    if (outcome.kind === 'elsewhere') {
      await afterServer(null, 'shopping');
      await showLine(outcome.key, choice.name);
      return false;
    }
    if (outcome.kind === 'there') {
      await showLine(outcome.key, choice.name);
      return false;
    }
    if (outcome.kind === 'failed') {
      message = de.shopping.failed;
      return false;
    }
    if (outcome.kind === 'added') await afterServer(outcome.tx, 'shopping');
    else await load();
    await announce(fill(de.shopping.announceAdded, { name: choice.name }));
    return true;
  }

  /** A suggestion that is already on the list: no second line, the focus goes to it (E6). */
  async function showLine(key: string, name: string): Promise<void> {
    if (split.archived.some((view) => view.line.key === key)) archiveOpen = true;
    if (parts.notBought.some((view) => view.line.key === key)) notBoughtOpen = true;
    await tick();
    const row = document.querySelector<HTMLElement>(`li[data-key="${CSS.escape(key)}"] .tap`);
    row?.scrollIntoView({ block: 'center' });
    row?.focus();
    await announce(fill(de.shopping.suggest.alreadyThere, { name }));
  }
</script>

{#snippet groupList(list: readonly LineGroup[], readonly: boolean, prefix: string)}
  {#each list as group (group.id)}
    <section class="group" aria-labelledby={untitled ? undefined : `${prefix}-${group.id}`}>
      {#if !untitled}
        <svelte:element this={readonly ? 'h4' : 'h3'} id={`${prefix}-${group.id}`}>
          {group.title}
        </svelte:element>
      {/if}
      <ul class="list" aria-label={untitled ? de.shopping.sort[sort] : undefined}>
        {#each group.views as view (view.line.key)}
          <ShoppingLineRow
            {view}
            {products}
            {foods}
            {currency}
            {day}
            {readonly}
            storeName={storeName(view.storeId)}
            menuOpen={menuKey === view.line.key}
            onTap={() => tap(view)}
            onHold={() => hold(view)}
            onToggleMenu={() => (menuKey = menuKey === view.line.key ? undefined : view.line.key)}
          >
            {#snippet menu()}
              {#if entry !== undefined}
                <ShoppingLineMenu
                  {view}
                  {entry}
                  {offline}
                  elsewhere={view.status === 'planned' ? elsewhereOf(view) : []}
                  planned={typeof view.storeId === 'string'}
                  onElsewhere={(target: string | null) => planElsewhere(view, target)}
                  onStatus={(status: LineStatus) => setStatus(view, status)}
                  onTakeBack={() => takeBack(view)}
                  onChanged={afterServer}
                  onRemove={() => removeLine(view)}
                />
              {/if}
            {/snippet}
          </ShoppingLineRow>
        {/each}
      </ul>
    </section>
  {/each}
{/snippet}

<section aria-labelledby="shopping-title" class="page">
  <h2 id="shopping-title">{de.shopping.title}</h2>
  {#if entry !== undefined}
    <p class="range">{rangeText(entry.list.from, entry.list.to)}</p>
    <p class="summary">
      {open === 0 ? de.shopping.allDone : fill(de.shopping.toBuy, { n: open })}
      · {totalText(views, products, currency)}
    </p>

    <ShoppingAdd
      {foods}
      {products}
      lines={views.map((view) => view.line)}
      frequent={snapshot?.frequent ?? []}
      {currency}
      onAdd={addLine}
      onShowLine={showLine}
      {announce}
      autofocus={write}
      planChanges={snapshot?.planChanges ?? 0}
      planDisabled={offline}
      onPlan={() => (dialog = 'refresh')}
    />
    {#if message}<p class="message" role="alert">{message}</p>{/if}

    <ShoppingSortBar {sort} onChoose={chooseSort} />
  {/if}

  {#if loadError}
    <p class="message" role="alert">{de.shopping.loadFailed}</p>
  {:else if snapshot === undefined}
    <p>{de.recipes.loading}</p>
  {:else if snapshot === null}
    <p class="empty">{de.shopping.noDevice}</p>
  {:else if entry === undefined}
    <p class="empty">{de.shopping.empty}</p>
  {:else}
    {@render groupList(groups, false, 'group')}
    {#if parts.notBought.length > 0}
      <details class="not-bought" bind:open={notBoughtOpen}>
        <summary>{fill(de.shopping.notBoughtSection, { n: parts.notBought.length })}</summary>
        {@render groupList(notBoughtGroups, false, 'not-bought')}
      </details>
    {/if}
    {#if split.archived.length > 0}
      <details class="archive" bind:open={archiveOpen}>
        <summary>{fill(de.shopping.archived, { n: split.archived.length })}</summary>
        {@render groupList(archivedGroups, true, 'archived')}
      </details>
    {/if}
  {/if}

  <details class="more" bind:open={moreOpen}>
    <summary>{de.shopping.more}</summary>
    <div class="more-body">
      {#if stores.length > 0}
        <label class="store">
          {de.shopping.store}
          <select bind:value={storeId} onchange={chooseStore}>
            <option value="">{de.shopping.storeNone}</option>
            {#each stores as choice (choice.id)}<option value={choice.id}>{choice.name}</option
              >{/each}
          </select>
        </label>
      {/if}
      <a class="stores-link" href="/laeden">{de.nav.stores}</a>
      <SyncButton
        area="shopping"
        {device}
        {onPull}
        detail={entry === undefined ? '' : fill(de.shopping.lines, { n: entry.list.lines.length })}
      />
      {#if news > 0}<p class="warn" role="status">{de.shopping.changedOnServer}</p>{/if}
      <div class="button-row">
        <a use:tip={de.tips.shopping.basket} class="button ghost" href="/einkauf/korb"
          ><Basket />{de.shopping.basket}</a
        >
        {#if entry === undefined}
          <button
            use:tip={de.tips.shopping.create}
            type="button"
            class="primary"
            disabled={offline}
            onclick={() => (dialog = 'create')}
            ><Plus />
            {de.shopping.create}
          </button>
        {/if}
      </div>
    </div>
  </details>

  <p class="sr-only" aria-live="polite">{announcement}</p>

  <ShoppingSendBar
    count={events.length + baskets.length + adds.length}
    {willBook}
    {items}
    {changes}
    {offline}
    onToggle={toggleToPantry}
    onSend={send}
  />
</section>

{#if dialog === 'create'}
  <ShoppingCreate
    {offline}
    onCreated={(tx: number | null) => afterServer(tx, 'shopping')}
    onClose={() => (dialog = undefined)}
  />
{:else if dialog === 'refresh' && entry !== undefined}
  <ShoppingRefresh
    {entry}
    {foods}
    {offline}
    onApplied={(tx: number | null) => afterServer(tx, 'shopping')}
    onStale={() => afterServer(null, 'shopping')}
    onClose={() => (dialog = undefined)}
  />
{/if}
{#if conflict !== undefined && entry !== undefined && snapshot}
  <ShoppingConflict
    view={conflict}
    listId={entry.list.id}
    people={snapshot.people}
    {foods}
    {offline}
    onResolve={resolve}
    onClose={() => (conflictKey = undefined)}
  />
{/if}

<style>
  .range {
    margin: 0 0 0.25rem;
    color: var(--muted);
  }
  .summary {
    margin: 0 0 1rem;
    font-weight: 600;
  }
  .group h3,
  .group h4 {
    margin: 1.25rem 0 0.5rem;
    font-size: 1rem;
    color: var(--muted);
  }
  .list {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  details {
    margin-top: 1.5rem;
  }
  summary {
    display: flex;
    align-items: center;
    min-height: 2.75rem;
    font-weight: 600;
    cursor: pointer;
  }
  .more-body {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.75rem;
    padding-top: 0.5rem;
  }
  .store {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    max-width: 20rem;
  }
  .warn,
  .message {
    font-weight: 600;
  }
  .message {
    color: var(--danger);
  }
  .empty {
    color: var(--muted);
  }
</style>
