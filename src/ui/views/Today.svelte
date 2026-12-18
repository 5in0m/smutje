<!-- Start view after login: logo and greeting (festive logo by date, ADR-069), quick actions (U3), what is next with „Jetzt kochen“ (long press: „Gekocht“), today's plan without that dish and with a „Rezept“ button per row, what expires soon, what runs short with „Auf die Einkaufsliste“ (V11, ADR-053), shopping and stats as info fields with buttons, sync per area, tip for the home screen (U16); tips on its buttons (ADR-050); settings and logout are under „Ich“ (ADR-044, ARCHITECTURE.md §8, ADR-004, ADR-011, ADR-017). -->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { MeResponse } from '../../domain/contract/auth.ts';
  import { cookedResponse } from '../../domain/contract/cooking.ts';
  import { shortOfKeep } from '../../domain/model/keep.ts';
  import { isReady } from '../../domain/model/prepared.ts';
  import { expiringSoon, expiryState } from '../../domain/model/pantry.ts';
  import type { PantryItem, PlanEntry, Recipe, Settings } from '../../domain/model/schema.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import CookedDialog from '../components/CookedDialog.svelte';
  import HoldButton from '../components/HoldButton.svelte';
  import Logo from '../components/Logo.svelte';
  import { logoOn } from '../occasion-logo.ts';
  import { clockTime } from '../cook-view.ts';
  import { installHintKind, type InstallHintKind } from '../install-hint.ts';
  import Book from '../icons/Book.svelte';
  import Chart from '../icons/Chart.svelte';
  import Check from '../icons/Check.svelte';
  import Calendar from '../icons/Calendar.svelte';
  import Cart from '../icons/Cart.svelte';
  import Jar from '../icons/Jar.svelte';
  import Pan from '../icons/Pan.svelte';
  import Store from '../icons/Store.svelte';
  import type { Notify } from '../notice.ts';
  import { recipePath } from '../router.ts';
  import { tip } from '../tip.ts';
  import { nextEntry } from '../today-view.ts';
  import { createRandom } from '../../domain/random.ts';
  import { pickGreeting } from '../greeting.ts';
  import Badge from '../components/Badge.svelte';
  import { sendJson } from '../api/client.ts';
  import { sendWaitingBaskets } from '../basket-flow.ts';
  import SyncPanel from '../components/SyncPanel.svelte';
  import { de, fill } from '../i18n/de.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { DeviceState } from '../offline/device.ts';
  import { readPantrySnapshot } from '../offline/pantry-local.ts';
  import { keepRows, type KeepRow } from '../keep-today.ts';
  import { putLineOnList } from '../offline/shopping-add.ts';
  import { noteOwnTx } from '../offline/device.ts';
  import { entriesOn } from '../offline/plan-area.ts';
  import { readPlanSnapshot } from '../offline/plan-local.ts';
  import { readRecipeSnapshot } from '../offline/recipes-local.ts';
  import {
    lineView,
    pendingAddsOf,
    pendingEventsOf,
    readShoppingSnapshot,
    type Catalog,
  } from '../offline/shopping-local.ts';
  import { BUILT_AREAS, type PullResult } from '../offline/sync.ts';
  import { pullAll, pullFailureText } from '../offline/pull-all.ts';
  import Sync from '../icons/Sync.svelte';
  import { today } from '../clock.ts';
  import { expiryLabel } from '../pantry-form.ts';
  import { entryTitle, personsText } from '../plan-form.ts';
  import { openCount } from '../shopping-view.ts';
  import { track } from '../track.ts';

  /** At most this many items under "Läuft bald ab". */
  const EXPIRING_MAX = 5;

  let {
    me,
    device,
    store,
    reloadKey,
    offline,
    notify,
    navigate,
    onPull,
  }: {
    me: MeResponse;
    device: DeviceState;
    store: LocalStore;
    reloadKey: number;
    offline: boolean;
    notify: Notify;
    navigate: (path: string) => void;
    onPull: (area: SyncArea) => Promise<PullResult>;
  } = $props();

  const QUICK = [
    { text: de.today.quickAdd, href: '/einkauf?aufschreiben', icon: Cart },
    { text: de.today.quickUsed, href: '/vorrat', icon: Jar },
    { text: de.today.quickStockIn, href: '/vorrat/einlagern', icon: Store },
    { text: de.today.quickRecipe, href: '/rezepte/hinzufuegen', icon: Book },
    { text: de.today.quickWeek, href: '/plan', icon: Calendar },
    { text: de.today.quickCook, href: '/rezepte', icon: Pan },
  ] as const;

  /** The entry a long press marks as cooked. */
  let cooking = $state<string | undefined>(undefined);
  /** Said after a long press without connection. */
  let message = $state('');

  const syncing = $derived(BUILT_AREAS.some((area) => device.pulling[area] === true));

  /** The symbol at the top: sends waiting baskets, then pulls every area (U15). */
  async function syncAll(): Promise<void> {
    message = '';
    const result = await pullAll(
      BUILT_AREAS,
      onPull,
      async () => (await sendWaitingBaskets(device, store, onPull)).failure === undefined,
    );
    if (result.ok) message = de.sync.allDone;
    else if (result.reason === 'send') message = de.sync.allSendFailed;
    else if (result.reason !== 'unauthorized') message = pullFailureText(result);
  }

  function holdCooked(id: string): void {
    if (offline) {
      message = de.cook.needOnline;
      return;
    }
    message = '';
    cooking = id;
  }

  /** „Gegessen“ for a prepared dish: takes its portions from the pantry, no dialog (J5). */
  async function eaten(entry: PlanEntry): Promise<void> {
    const version = planned?.versions.get(entry.id);
    if (offline || version === undefined) {
      message = de.cook.needOnline;
      return;
    }
    message = '';
    const path = `/api/plan/${encodeURIComponent(entry.id)}/cooked`;
    const result = await sendJson('POST', path, { version, takes: [] }, cookedResponse);
    if (!result.ok) {
      message = result.status === 409 ? de.cook.already : de.errors.network;
      await onPull('plan');
      await loadPlan();
      return;
    }
    await onPull('plan');
    await onPull('pantry');
    notify(de.cook.done, result.value.tx, 'plan-pantry');
    await loadPlan();
  }

  const cookPath = (entry: PlanEntry): string => `/kochen/eintrag/${encodeURIComponent(entry.id)}`;
  const recipeHref = (entry: PlanEntry): string =>
    recipePath(
      entry.recipeId ?? '',
      entry.multiple === undefined ? { persons: entry.persons } : { multiple: entry.multiple },
    );
  const mealName = (meals: Settings['meals'], id: string): string =>
    meals.find((meal) => meal.id === id)?.name ?? id;

  /** `undefined` without a pantry on the device: then the section stays away. */
  let expiring = $state<{ items: PantryItem[]; soonDays: number } | undefined>(undefined);
  const day = today();
  const logo = logoOn(day);
  const pantryInfo = $derived(device.areas.pantry);

  async function loadExpiring(): Promise<void> {
    const snapshot = await readPantrySnapshot(store);
    expiring =
      snapshot === undefined
        ? undefined
        : {
            items: expiringSoon(
              snapshot.items.map((entry) => entry.item),
              day,
              snapshot.settings.soonDays,
            ).slice(0, EXPIRING_MAX),
            soonDays: snapshot.settings.soonDays,
          };
  }

  $effect(() => {
    track(reloadKey, pantryInfo?.pulledAt, pantryInfo?.count);
    untrack(() => void loadExpiring());
  });

  const clock = { newId: () => crypto.randomUUID(), now: () => new Date().toISOString() };
  /** What runs short; `undefined` without pantry or foods on the device: then the section stays away. */
  let keep = $state<
    | {
        rows: KeepRow[];
        /** Keys of the lines on the list now; `undefined` without a list on the device. */
        keys: ReadonlySet<string> | undefined;
        list: { id: string; version: number } | undefined;
        catalog: Catalog;
      }
    | undefined
  >(undefined);
  const recipeInfo = $derived(device.areas.recipes);

  async function loadKeep(): Promise<void> {
    const [pantry, recipes, shopping] = await Promise.all([
      readPantrySnapshot(store),
      readRecipeSnapshot(store),
      readShoppingSnapshot(store),
    ]);
    if (pantry === undefined || recipes === undefined) {
      keep = undefined;
      return;
    }
    const products = pantry.products.map((entry) => entry.product);
    const catalog: Catalog = { foods: recipes.foods, products };
    const rows = keepRows(
      shortOfKeep({
        foods: recipes.foods,
        pantry: pantry.items.map((entry) => entry.item),
        products,
      }),
    );
    const entry = shopping?.list ?? undefined;
    if (shopping === undefined || entry === undefined) {
      keep = { rows, keys: undefined, list: undefined, catalog };
      return;
    }
    const pending = await store.listPending();
    const views = lineView(shopping, pendingEventsOf(pending), pendingAddsOf(pending), catalog);
    keep = {
      rows,
      keys: new Set(views.map((view) => view.line.key)),
      list: { id: entry.list.id, version: entry.version },
      catalog,
    };
  }

  $effect(() => {
    track(
      reloadKey,
      pantryInfo?.pulledAt,
      pantryInfo?.count,
      recipeInfo?.pulledAt,
      recipeInfo?.count,
      device.areas.shopping?.pulledAt,
      device.areas.shopping?.count,
      device.pending,
    );
    untrack(() => void loadKeep());
  });

  /** The missing amount goes onto the list, written down on the device without network (ADR-043). */
  async function addKeep(row: KeepRow): Promise<void> {
    if (keep?.list === undefined) return;
    message = '';
    const outcome = await putLineOnList({
      store,
      device,
      list: keep.list,
      offline,
      choice: row.choice,
      catalog: keep.catalog,
      knownKeys: keep.keys ?? new Set(),
      clock,
    });
    if (outcome.kind === 'elsewhere') {
      // Already on the list from elsewhere: fetch it, the row then says „Steht auf der Liste“ (E21).
      await onPull('shopping');
      await loadKeep();
      await loadShopping();
      return;
    }
    if (outcome.kind === 'failed') {
      // Most often the list changed elsewhere: take its new version so that a second tap can work.
      message = de.shopping.failed;
      await onPull('shopping');
      await loadKeep();
      return;
    }
    if (outcome.kind === 'added') {
      await noteOwnTx(device, store, outcome.tx);
      await onPull('shopping');
    }
    await loadKeep();
    await loadShopping();
  }

  /** `undefined` without a plan on the device. */
  let planned = $state<
    | {
        /** The version of each entry as on the device, sent with „Gegessen“ (J5). */
        versions: Map<string, number>;
        entries: PlanEntry[];
        meals: Settings['meals'];
        recipes: Recipe[];
        next: PlanEntry | undefined;
      }
    | undefined
  >(undefined);
  const planInfo = $derived(device.areas.plan);

  async function loadPlan(): Promise<void> {
    const snapshot = await readPlanSnapshot(store);
    if (snapshot === undefined) {
      planned = undefined;
      return;
    }
    const recipes = ((await readRecipeSnapshot(store))?.recipes ?? []).map((e) => e.recipe);
    const entries = entriesOn(snapshot, day);
    const meals = snapshot.settings.meals;
    const versions = new Map(snapshot.entries.map((e) => [e.entry.id, e.version]));
    planned = {
      versions,
      entries,
      meals,
      recipes,
      next: nextEntry(entries, meals, clockTime(new Date())),
    };
  }

  $effect(() => {
    track(reloadKey, planInfo?.pulledAt, planInfo?.count);
    untrack(() => void loadPlan());
  });
  /** Open lines on the list; `undefined` without a list on the device. */
  let shoppingOpen = $state<number | undefined>(undefined);
  const shoppingInfo = $derived(device.areas.shopping);

  async function loadShopping(): Promise<void> {
    const snapshot = await readShoppingSnapshot(store);
    if (snapshot?.list === undefined || snapshot.list === null) {
      shoppingOpen = undefined;
      return;
    }
    const pending = await store.listPending();
    // Lines written down without network count as open too (ADR-043).
    shoppingOpen = openCount(lineView(snapshot, pendingEventsOf(pending), pendingAddsOf(pending)));
  }

  $effect(() => {
    track(reloadKey, shoppingInfo?.pulledAt, shoppingInfo?.count, device.pending);
    untrack(() => void loadShopping());
  });

  let installHint = $state<InstallHintKind | undefined>(undefined);

  $effect(() => {
    const kind = installHintKind({
      standalone:
        'standalone' in navigator ? (navigator as { standalone?: boolean }).standalone : undefined,
      displayStandalone: matchMedia('(display-mode: standalone)').matches,
      userAgent: navigator.userAgent,
    });
    if (kind === undefined) return;
    void store.readMeta().then((meta) => {
      installHint = meta.installHintDismissed ? undefined : kind;
    });
  });

  // The only place with a clock-seeded random source (edge of the UI, step Q1).
  const greetingRandom = createRandom(Date.now());
  let greetingIndex = $state(pickGreeting(greetingRandom, de.today.greetings.length));

  function nextGreeting(): void {
    greetingIndex = pickGreeting(greetingRandom, de.today.greetings.length, greetingIndex);
  }

  async function dismissHint(): Promise<void> {
    installHint = undefined;
    await store.writeMeta({ installHintDismissed: true });
  }
</script>

<section aria-labelledby="today-title" class="page">
  <div class="title">
    <Logo size={40} src={logo.src} alt={logo.alt} />
    <h2 id="today-title">
      <button type="button" class="greeting" use:tip={de.tips.today.greeting} onclick={nextGreeting}
        >{fill(de.today.greetings[greetingIndex] as string, { name: me.person.name })}</button
      >
    </h2>
    <button
      type="button"
      class="ghost icon-button sync-all"
      class:running={syncing}
      onclick={syncAll}
      disabled={syncing}
      aria-label={syncing ? de.sync.running : de.sync.pullAll}
      use:tip={de.tips.sync.pullAll}><Sync /></button
    >
  </div>
  {#if installHint !== undefined}
    <div class="hint card" role="note">
      <p>{installHint === 'ios' ? de.offline.installHint : de.offline.installHintAndroid}</p>
      <button
        class="secondary"
        type="button"
        onclick={dismissHint}
        use:tip={de.tips.today.installDismiss}><Check />{de.offline.installDismiss}</button
      >
    </div>
  {/if}
  <p class="message" role="status">{message}</p>
  <section class="quick" aria-labelledby="quick-title">
    <h3 id="quick-title">{de.today.quick}</h3>
    <ul>
      {#each QUICK as item (item.href)}
        {@const Icon = item.icon}
        <li><a class="card" href={item.href}><Icon />{item.text}</a></li>
      {/each}
    </ul>
  </section>
  {#if planned?.next !== undefined}
    {@const next = planned.next}
    {@const title = entryTitle(next, planned.recipes)}
    <section class="next card" aria-labelledby="next-title" data-entry={next.id}>
      <h3 id="next-title">{de.today.next}</h3>
      <p class="when">
        {mealName(planned.meals, next.mealId)}{#if next.time !== undefined}
          · {next.time}{/if} · {#if next.takeAway === true}{de.plan.takeAwayBadge} ·
        {/if}{personsText(next.persons)}
      </p>
      <p class="name">{title}</p>
      <div class="next-actions">
        <a
          class="button ghost"
          href={recipeHref(next)}
          aria-label={fill(de.plan.actionFor, { aktion: de.plan.recipe, titel: title })}
          use:tip={de.tips.today.recipe}><Book />{de.plan.recipe}</a
        >
        <HoldButton
          class="primary"
          label={de.cook.now}
          icon={Pan}
          hint={de.plan.holdHint}
          tip={de.tips.today.cookNow}
          ariaLabel={fill(de.plan.actionFor, { aktion: de.cook.now, titel: title })}
          onTap={() => {
            navigate(cookPath(next));
          }}
          onHold={() => {
            holdCooked(next.id);
          }}
        />
      </div>
    </section>
  {/if}
  <section class="planned" aria-labelledby="planned-title">
    <h3 id="planned-title">{de.today.planTitle}</h3>
    {#if planned === undefined}
      <p class="none">{de.plan.noDevice}</p>
    {:else if planned.entries.length === 0}
      <p class="none">{de.today.planNone}</p>
    {:else}
      {@const others = planned.entries.filter((entry) => entry.id !== planned?.next?.id)}
      {#if others.length === 0}
        <p class="none">{de.today.planOnlyNext}</p>
      {:else}
        <ul>
          {#each others as entry (entry.id)}
            {@const title = entryTitle(entry, planned.recipes)}
            <li class="card" data-entry={entry.id}>
              <div class="main">
                <span class="meal">{mealName(planned?.meals ?? [], entry.mealId)}</span>
                <span class="name">{title}</span>
                <span class="persons"
                  >{#if entry.takeAway === true}{de.plan.takeAwayBadge} ·
                  {/if}{personsText(entry.persons)}</span
                >
              </div>
              {#if entry.recipeId !== undefined}
                <a
                  class="button icon-button"
                  href={recipeHref(entry)}
                  aria-label={fill(de.plan.actionFor, { aktion: de.plan.recipe, titel: title })}
                  use:tip={de.tips.today.recipe}><Book /></a
                >
              {/if}
              {#if entry.cooked}
                <Badge tone="good" text={de.plan.cookedShort} />
              {:else if isReady(entry)}
                <Badge tone="good" text={de.plan.readyBadge} />
                <button
                  type="button"
                  class="icon-button"
                  aria-label={fill(de.plan.actionFor, { aktion: de.plan.eaten, titel: title })}
                  use:tip={de.tips.plan.eaten}
                  onclick={() => void eaten(entry)}><Check /></button
                >
              {:else if entry.recipeId !== undefined}
                <HoldButton
                  label={de.cook.now}
                  icon={Pan}
                  iconOnly
                  hint={de.plan.holdHint}
                  tip={de.tips.today.cookNow}
                  ariaLabel={fill(de.plan.actionFor, { aktion: de.cook.now, titel: title })}
                  onTap={() => {
                    navigate(cookPath(entry));
                  }}
                  onHold={() => {
                    holdCooked(entry.id);
                  }}
                />
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    {/if}
    <p class="info-action">
      <a class="button ghost" href="/plan" use:tip={de.tips.today.week}
        ><Calendar />{de.today.planAll}</a
      >
    </p>
  </section>
  {#if expiring !== undefined}
    <section class="expiring info" aria-labelledby="expiring-title">
      <h3 id="expiring-title">{de.today.expiringTitle}</h3>
      {#if expiring.items.length === 0}
        <p class="none">{de.today.expiringNone}</p>
      {:else}
        <ul>
          {#each expiring.items as item (item.id)}
            <li>
              <a class="card" href={`/vorrat/${item.id}/bearbeiten`}>
                <span class="name">{item.name}</span>
                <span class={`pill ${expiryState(item.bestBefore, day, expiring.soonDays)}`}>
                  {expiryLabel(item, day, expiring.soonDays)}
                </span>
              </a>
            </li>
          {/each}
        </ul>
      {/if}
      <p class="info-action">
        <a class="button ghost" href="/vorrat" use:tip={de.tips.today.pantry}
          ><Jar />{de.today.expiringAll}</a
        >
      </p>
    </section>
  {/if}
  {#if keep !== undefined}
    <section class="keep info" aria-labelledby="keep-title">
      <h3 id="keep-title">{de.today.keepTitle}</h3>
      {#if keep.rows.length === 0}
        <p class="none">{de.today.keepNone}</p>
      {:else}
        <ul>
          {#each keep.rows as row (row.foodId)}
            {@const onList = keep.keys?.has(row.key) === true}
            <li class="card" data-food={row.foodId}>
              <div class="main">
                <span class="name">{row.name}</span>
                <span class="persons">{row.text}</span>
              </div>
              {#if onList}
                <span class="muted">{de.today.keepOnList}</span>
              {:else}
                <button
                  type="button"
                  class="ghost"
                  disabled={keep.list === undefined}
                  use:tip={de.tips.today.keepAdd}
                  aria-label={`${row.name}: ${de.today.keepAdd}`}
                  onclick={() => void addKeep(row)}><Cart />{de.today.keepAdd}</button
                >
              {/if}
            </li>
          {/each}
        </ul>
        {#if keep.list === undefined}<p class="none">{de.today.keepNoList}</p>{/if}
      {/if}
    </section>
  {/if}
  {#if shoppingOpen !== undefined}
    <section class="shopping info" aria-labelledby="shopping-today-title">
      <h3 id="shopping-today-title">{de.today.shoppingTitle}</h3>
      <p>{fill(de.today.shoppingOpen, { n: shoppingOpen })}</p>
      <p class="info-action">
        <a class="button ghost" href="/einkauf" use:tip={de.tips.today.shopping}
          ><Cart />{de.today.shoppingAll}</a
        >
      </p>
    </section>
  {/if}
  <section class="stats info" aria-labelledby="stats-today-title">
    <h3 id="stats-today-title">{de.nav.stats}</h3>
    <p>{de.today.statsText}</p>
    <p class="info-action">
      <a class="button ghost" href="/auswertung" use:tip={de.tips.today.stats}
        ><Chart />{de.today.statsAll}</a
      >
    </p>
  </section>
  <SyncPanel
    {device}
    {onPull}
    onSend={async () => (await sendWaitingBaskets(device, store, onPull)).failure === undefined}
  />
</section>

{#if cooking !== undefined}
  <CookedDialog
    source={{ kind: 'entry', entryId: cooking }}
    {store}
    {notify}
    {onPull}
    onDone={async () => {
      cooking = undefined;
      await loadPlan();
    }}
    onCancel={() => {
      cooking = undefined;
    }}
  />
{/if}

<style>
  .title {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    margin-top: var(--space-4);
  }
  h2 {
    margin: 0;
    min-width: 0;
  }
  /* Small sync symbol top right: no surface, no border, muted (P33). */
  .sync-all {
    margin-left: auto;
    flex: none;
    background: transparent;
    border: 0;
    color: var(--muted);
  }
  .sync-all :global(.icon) {
    width: 22px;
    height: 22px;
  }
  .sync-all.running :global(.icon) {
    animation: spin 1s linear infinite;
  }
  @media (prefers-reduced-motion: reduce) {
    .sync-all.running :global(.icon) {
      animation: none;
    }
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  .greeting {
    all: unset;
    cursor: pointer;
    min-height: 44px;
    display: inline-flex;
    align-items: center;
    font: inherit;
    color: inherit;
  }
  .greeting:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  .hint {
    padding: var(--space-3) var(--space-4);
    border-left: 4px solid var(--primary);
  }
  .hint p {
    margin: 0 0 0.5rem;
  }
  .planned h3 {
    margin: 0 0 0.5rem;
    font-size: 1.05rem;
  }
  .planned ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .planned li {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    padding: var(--space-1) var(--space-2) var(--space-1) 0;
  }
  .planned .main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.25rem 0.75rem;
    min-height: 3.5rem;
    padding: var(--space-2) var(--space-4);
    color: var(--text);
    overflow-wrap: anywhere;
  }
  .message:empty {
    display: none;
  }
  .message {
    font-weight: 600;
  }
  .next {
    padding: var(--space-3) var(--space-4);
    border-left: 4px solid var(--primary);
  }
  .next h3 {
    margin: 0;
    font-size: 1.05rem;
  }
  .next p {
    margin: 0.25rem 0;
  }
  .next .when {
    color: var(--muted);
    font-size: 0.9rem;
  }
  .next .name {
    font-weight: 600;
    font-size: 1.1rem;
  }
  .next-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-2);
    margin-top: var(--space-2);
  }
  .quick h3 {
    margin: 0 0 0.5rem;
    font-size: 1.05rem;
  }
  .quick ul {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .quick a {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-1);
    min-height: 4.5rem;
    height: 100%;
    padding: var(--space-2);
    color: var(--text);
    text-align: center;
    text-decoration: none;
    font-weight: 600;
  }
  .planned .meal,
  .planned .persons {
    color: var(--muted);
    font-size: 0.9rem;
  }
  .planned .name {
    font-weight: 600;
  }
  /* Info field like „Als Nächstes“, but without its white card (P33). */
  .info {
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--border);
    border-left: 4px solid var(--primary);
    border-radius: var(--radius-l);
    background: transparent;
  }
  .info h3 {
    margin: 0 0 0.5rem;
    font-size: 1.05rem;
  }
  .info p:not(.info-action) {
    margin: 0.25rem 0;
  }
  .info-action {
    margin: var(--space-2) 0 0;
  }
  .info-action :global(.button) {
    margin-left: calc(-1 * var(--space-2));
  }
  .expiring ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .expiring li a {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.75rem;
    min-height: 44px;
    padding: var(--space-2) var(--space-4);
    color: var(--text);
    text-decoration: none;
  }
  .expiring .name {
    font-weight: 600;
  }
  .keep ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .keep li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-2);
    padding: var(--space-1) var(--space-4);
  }
  .keep .main {
    flex: 1 1 10rem;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.25rem 0.75rem;
    min-height: 2.75rem;
    padding: var(--space-2) 0;
    overflow-wrap: anywhere;
  }
  .keep .name {
    font-weight: 600;
  }
  .keep .persons,
  .keep .muted {
    color: var(--muted);
    font-size: 0.9rem;
  }
  .none {
    color: var(--muted);
  }
  .pill {
    padding: 0 0.5rem;
    border-radius: 999px;
    font-size: 0.85rem;
    font-weight: 600;
  }
  .pill.expired {
    background: var(--accent);
    color: var(--on-accent);
  }
  .pill.soon {
    background: var(--soon);
    color: var(--on-soon);
  }
</style>
