<!-- Frame after login: menu, addresses, quiet check for news, undo note, the one tip layer (ADR-050); picks the view for the address (ARCHITECTURE.md §8, ADR-017). -->
<script lang="ts">
  import type { MeResponse } from '../domain/contract/auth.ts';
  import { changesResponse } from '../domain/contract/recipes.ts';
  import type { SyncArea } from '../domain/offline/news.ts';
  import { getJson } from './api/client.ts';
  import ConfirmDialog from './components/ConfirmDialog.svelte';
  import NavBar from './components/NavBar.svelte';
  import TipLayer from './components/TipLayer.svelte';
  import UndoToast from './components/UndoToast.svelte';
  import Pencil from './icons/Pencil.svelte';
  import Undo from './icons/Undo.svelte';
  import { de, fill } from './i18n/de.ts';
  import type { LocalStore } from './local/store.ts';
  import type { Notice, NoticeLink, Refresh } from './notice.ts';
  import { noteContact, noteOwnTx, syncedSince, type DeviceState } from './offline/device.ts';
  import { getRecipeFromServer, refreshRecipe } from './offline/recipes-local.ts';
  import { startPolling, type PullResult } from './offline/sync.ts';
  import { track } from './track.ts';
  import { NO_FILTER, sameFilter, type ListFilter } from './recipe-list.ts';
  import { setLeavePrompt } from './leave-guard.ts';
  import { startRouter, type Route } from './router.ts';
  import { setTipsEnabled } from './tip.ts';
  import { splitOf, SPLIT_QUERY, type SplitList } from './split-view.ts';
  import { createTypingEnd, opensKeyboard, scrollToTop } from './typing.ts';
  import { viewModeOf, WIDE_QUERY, type ViewMode } from './view-mode.ts';
  import type { ViewChoice } from './local/store.ts';
  import Accounts from './views/Accounts.svelte';
  import AiSettings from './views/AiSettings.svelte';
  import SettingsConnections from './views/SettingsConnections.svelte';
  import CookMode from './views/CookMode.svelte';
  import ApiKeys from './views/ApiKeys.svelte';
  import FoodEditor from './views/FoodEditor.svelte';
  import FoodList from './views/FoodList.svelte';
  import FoodView from './views/FoodView.svelte';
  import HouseholdEditor from './views/HouseholdEditor.svelte';
  import HouseholdList from './views/HouseholdList.svelte';
  import HouseholdView from './views/HouseholdView.svelte';
  import Me from './views/Me.svelte';
  import MyAccount from './views/MyAccount.svelte';
  import PantryEditor from './views/PantryEditor.svelte';
  import StockIn from './views/StockIn.svelte';
  import Stocktake from './views/Stocktake.svelte';
  import Basket from './views/Basket.svelte';
  import PantryList from './views/PantryList.svelte';
  import PlanChat from './views/PlanChat.svelte';
  import Occasions from './views/Occasions.svelte';
  import CalendarChanges from './views/CalendarChanges.svelte';
  import PlanMonth from './views/PlanMonth.svelte';
  import PlanWeek from './views/PlanWeek.svelte';
  import ProductEditor from './views/ProductEditor.svelte';
  import ProductView from './views/ProductView.svelte';
  import ProductList from './views/ProductList.svelte';
  import People from './views/People.svelte';
  import RecipeEditor from './views/RecipeEditor.svelte';
  import RecipeImport from './views/RecipeImport.svelte';
  import RecipeList from './views/RecipeList.svelte';
  import RecipeView from './views/RecipeView.svelte';
  import Settings from './views/Settings.svelte';
  import SettingsData from './views/SettingsData.svelte';
  import SettingsHousehold from './views/SettingsHousehold.svelte';
  import ShoppingList from './views/ShoppingList.svelte';
  import StatsView from './views/StatsView.svelte';
  import StoreEditor from './views/StoreEditor.svelte';
  import StoreList from './views/StoreList.svelte';
  import Today from './views/Today.svelte';

  let {
    me,
    device,
    store,
    offline,
    onPull,
    onLogout,
  }: {
    me: MeResponse;
    device: DeviceState;
    store: LocalStore;
    offline: boolean;
    onPull: (area: SyncArea) => Promise<PullResult>;
    onLogout: () => void;
  } = $props();

  let route = $state<Route>({ name: 'today' });
  /** Grows after an undo: the shown data is outdated. Changes elsewhere only show as news (ADR-017). */
  let reloadKey = $state(0);
  let notice = $state<Notice | undefined>(undefined);
  let navigateTo: (path: string) => void = () => undefined;
  /** The face of this device: chosen under „Ich“, else by width and height (ADR-044). */
  let viewChoice = $state<ViewChoice | undefined>(undefined);
  let wide = $state(window.matchMedia(WIDE_QUERY).matches);
  const mode: ViewMode = $derived(viewModeOf(viewChoice, wide));
  /** Wide enough for list and detail side by side (U4). */
  let splitWide = $state(window.matchMedia(SPLIT_QUERY).matches);
  const split = $derived(splitOf(route, mode, splitWide));
  const CHOOSE: Readonly<Record<SplitList, string>> = {
    recipes: de.split.recipe,
    foods: de.split.food,
    products: de.split.product,
    household: de.split.household,
  };
  /** The id shown on the right, marked in the list. */
  const selectedId = $derived(
    split?.detail !== undefined && 'id' in split.detail ? split.detail.id : undefined,
  );
  /** Kept while a recipe is open on the right; only the list addresses set it. */
  let recipeFilter = $state<ListFilter>(NO_FILTER);
  $effect.pre(() => {
    // Only a real change: assigning an object always counts as one and would rebuild the list (`#key`).
    const wanted =
      route.name === 'recipes'
        ? NO_FILTER
        : route.name === 'recipes-review'
          ? { ...NO_FILTER, review: true }
          : undefined;
    if (wanted !== undefined && !sameFilter(recipeFilter, wanted)) {
      recipeFilter = wanted;
    }
  });
  /** Grows with each own write, so the list on the left reads the device again (ADR-017). */
  let ownWrites = $state(0);
  let detailColumn = $state<HTMLDivElement | null>(null);
  /** A new page on the right starts at its top; the list keeps its place. */
  $effect(() => {
    track(split?.detail);
    if (detailColumn !== null) detailColumn.scrollTop = 0;
  });

  $effect(() => {
    document.documentElement.dataset.mode = mode;
  });

  /** On a phone a tapped text field moves up and the menu steps aside while typing (step U14). */
  $effect(() => {
    if (mode !== 'backschaft' || !window.matchMedia('(pointer: coarse)').matches) return;
    const root = document.documentElement;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    /** Tapping a button blurs the field first; the page must not move before the tap arrives. */
    const typingEnd = createTypingEnd(
      (ms, run) => {
        const timer = setTimeout(run, ms);
        return () => {
          clearTimeout(timer);
        };
      },
      () => {
        const active = document.activeElement;
        return active instanceof HTMLElement && opensKeyboard(active);
      },
      () => {
        delete root.dataset.typing;
      },
    );
    const onFocusIn = (event: FocusEvent): void => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || !opensKeyboard(target)) return;
      if (target.closest("[role='dialog'], dialog, [data-no-lift]") !== null) return;
      typingEnd.focusIn();
      root.dataset.typing = '';
      requestAnimationFrame(() => {
        window.scrollBy({
          top: scrollToTop(target.getBoundingClientRect().top, window.innerHeight),
          behavior: reduced ? 'auto' : 'smooth',
        });
      });
    };
    const onFocusOut = (): void => {
      typingEnd.focusOut();
    };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      typingEnd.stop();
      delete root.dataset.typing;
    };
  });

  $effect(() => {
    const query = window.matchMedia(WIDE_QUERY);
    const splitQuery = window.matchMedia(SPLIT_QUERY);
    const listener = (): void => {
      wide = query.matches;
      splitWide = splitQuery.matches;
    };
    query.addEventListener('change', listener);
    splitQuery.addEventListener('change', listener);
    void store
      .readMeta()
      .then((meta) => {
        viewChoice = meta.viewMode;
        setTipsEnabled(meta.tips !== false);
      })
      .catch(() => undefined);
    return () => {
      query.removeEventListener('change', listener);
      splitQuery.removeEventListener('change', listener);
    };
  });

  /** Shows the chosen face at once and keeps it on this device. */
  async function setViewChoice(choice: ViewChoice): Promise<void> {
    viewChoice = choice;
    await store.writeMeta({ viewMode: choice });
  }

  /** The recipe in the editor was changed on another device since the device's copy. */
  const changedElsewhere = $derived(
    route.name === 'recipe-edit' && device.news?.recipes.ids.includes(route.id) === true,
  );

  const navigate = (path: string): void => {
    navigateTo(path);
  };

  /** The one question before unsaved changes are lost (ADR-070). */
  let leaveDialog = $state<{ ask: () => Promise<boolean> }>();
  $effect(() => {
    const dialog = leaveDialog;
    if (dialog === undefined) return;
    setLeavePrompt(() => dialog.ask());
    return () => {
      setLeavePrompt(undefined);
    };
  });

  $effect(() => {
    const router = startRouter((next) => {
      route = next;
    });
    navigateTo = router.navigate;
    return router.stop;
  });

  $effect(() =>
    startPolling({
      fetchChanges: async (since, signal) => {
        const result = await getJson(
          `/api/changes?since=${String(since)}`,
          changesResponse,
          (input, init) => fetch(input, { ...init, signal }),
        );
        return result.ok ? result.value : undefined;
      },
      readSince: () => Promise.resolve(syncedSince(device)),
      readOwnTx: () => Promise.resolve(device.ownTx),
      every: (ms, run) => {
        const timer = setInterval(run, ms);
        return () => {
          clearInterval(timer);
        };
      },
      after: (ms, run) => {
        const timer = setTimeout(run, ms);
        return () => {
          clearTimeout(timer);
        };
      },
      onVisible: (run) => {
        const listener = (): void => {
          if (document.visibilityState === 'visible') run();
        };
        document.addEventListener('visibilitychange', listener);
        return () => {
          document.removeEventListener('visibilitychange', listener);
        };
      },
      onOnline: (run) => {
        window.addEventListener('online', run);
        return () => {
          window.removeEventListener('online', run);
        };
      },
      isVisible: () => document.visibilityState === 'visible',
      isOnline: () => navigator.onLine,
      now: () => new Date().toISOString(),
      onContact: (now) => {
        void noteContact(device, store, now);
      },
      onNews: (news, complete) => {
        device.news = news;
        device.complete = complete;
      },
      onUnreachable: () => {
        device.reachable = false;
      },
    }),
  );

  function ownTx(tx: number): void {
    void noteOwnTx(device, store, tx);
  }

  /** After an undo or redo the copy on the device takes what the server now says (ADR-017). */
  async function afterUndo(tx: number): Promise<void> {
    ownTx(tx);
    const refresh = notice?.refresh;
    if (refresh === 'area') await onPull('recipes');
    else if (refresh === 'pantry') await onPull('pantry');
    else if (refresh === 'plan') await onPull('plan');
    else if (refresh === 'shopping') await onPull('shopping');
    else if (
      refresh === 'shopping-pantry' ||
      refresh === 'plan-pantry' ||
      refresh === 'recipes-pantry'
    ) {
      await onPull(
        refresh === 'shopping-pantry' ? 'shopping' : refresh === 'plan-pantry' ? 'plan' : 'recipes',
      );
      await onPull('pantry');
    } else if (refresh !== undefined) {
      await refreshRecipe(device, store, refresh.recipe, getRecipeFromServer);
    }
    reloadKey += 1;
  }

  let noticeKey = 0;
  function notify(message: string, tx: number | null, refresh?: Refresh, link?: NoticeLink): void {
    if (tx !== null) {
      ownTx(tx);
      ownWrites += 1;
    }
    noticeKey += 1;
    notice = {
      key: noticeKey,
      message,
      tx,
      ...(refresh === undefined ? {} : { refresh }),
      ...(link === undefined ? {} : { link }),
    };
  }
</script>

{#snippet page(r: Route)}
  {#if r.name === 'today'}
    <Today {me} {device} {store} {reloadKey} {offline} {notify} {navigate} {onPull} />
  {:else if r.name === 'plan' && r.view === 'month'}
    <PlanMonth
      month={r.month}
      {reloadKey}
      {device}
      {store}
      {offline}
      {notify}
      {navigate}
      {onPull}
    />
  {:else if r.name === 'plan'}
    <PlanWeek day={r.day} {reloadKey} {device} {store} {offline} {notify} {navigate} {onPull} />
  {:else if r.name === 'plan-chat'}
    <PlanChat {reloadKey} {device} {store} {offline} {notify} {onPull} />
  {:else if r.name === 'plan-occasions'}
    <Occasions {reloadKey} {device} {store} {offline} {notify} {navigate} {onPull} />
  {:else if r.name === 'plan-changes'}
    <CalendarChanges {reloadKey} {offline} {notify} />
  {:else if r.name === 'pantry'}
    <PantryList
      {reloadKey}
      {device}
      {store}
      {offline}
      {notify}
      {onPull}
      admin={me.account.role === 'admin'}
    />
  {:else if r.name === 'pantry-new'}
    <PantryEditor id={undefined} {notify} {navigate} {device} {store} {offline} {onPull} />
  {:else if r.name === 'pantry-stock-in'}
    <StockIn {notify} {navigate} {store} {device} {offline} {onPull} />
  {:else if r.name === 'pantry-stocktake'}
    <Stocktake {notify} {store} {offline} />
  {:else if r.name === 'pantry-edit'}
    {#key r.id}
      <PantryEditor id={r.id} {notify} {navigate} {device} {store} {offline} {onPull} />
    {/key}
  {:else if r.name === 'me'}
    <Me
      {device}
      {store}
      {offline}
      {reloadKey}
      {notify}
      {onLogout}
      {mode}
      {viewChoice}
      {setViewChoice}
    />
  {:else if r.name === 'stats'}
    <StatsView {offline} />
  {:else if r.name === 'shopping'}
    <ShoppingList
      write={r.write === true}
      {reloadKey}
      {device}
      {store}
      {offline}
      {notify}
      {onPull}
    />
  {:else if r.name === 'shopping-basket'}
    <Basket {notify} {store} {device} {offline} {onPull} />
  {:else if r.name === 'products'}
    <ProductList {reloadKey} {device} {store} {offline} {onPull} />
  {:else if r.name === 'product-new'}
    <ProductEditor id={undefined} {notify} {navigate} {store} {offline} {onPull} />
  {:else if r.name === 'product'}
    {#key r.id}
      <ProductView id={r.id} {store} {offline} />
    {/key}
  {:else if r.name === 'product-edit'}
    {#key r.id}
      <ProductEditor id={r.id} {notify} {navigate} {store} {offline} {onPull} />
    {/key}
  {:else if r.name === 'stores'}
    <StoreList {reloadKey} {offline} />
  {:else if r.name === 'store-new'}
    <StoreEditor id={undefined} {notify} {navigate} {store} {offline} {onPull} />
  {:else if r.name === 'store-edit'}
    {#key r.id}
      <StoreEditor id={r.id} {notify} {navigate} {store} {offline} {onPull} />
    {/key}
  {:else if r.name === 'foods'}
    <FoodList
      {reloadKey}
      {device}
      {store}
      {offline}
      {notify}
      {onPull}
      admin={me.account.role === 'admin'}
    />
  {:else if r.name === 'food-new'}
    <FoodEditor id={undefined} {notify} {navigate} {device} {store} {offline} {onPull} />
  {:else if r.name === 'food'}
    {#key `${r.id}-${String(reloadKey)}`}
      <FoodView id={r.id} {store} />
    {/key}
  {:else if r.name === 'food-edit'}
    {#key `${r.id}-${String(reloadKey)}`}
      <FoodEditor id={r.id} {notify} {navigate} {device} {store} {offline} {onPull} />
    {/key}
  {:else if r.name === 'household'}
    <HouseholdList {reloadKey} {device} {store} {offline} {onPull} />
  {:else if r.name === 'household-new'}
    <HouseholdEditor id={undefined} {notify} {navigate} {device} {store} {offline} {onPull} />
  {:else if r.name === 'household-item'}
    {#key `${r.id}-${String(reloadKey)}`}
      <HouseholdView id={r.id} {store} />
    {/key}
  {:else if r.name === 'household-edit'}
    {#key `${r.id}-${String(reloadKey)}`}
      <HouseholdEditor id={r.id} {notify} {navigate} {device} {store} {offline} {onPull} />
    {/key}
  {:else if r.name === 'settings'}
    <Settings {me} {device} {store} {onLogout} />
  {:else if r.name === 'settings-household'}
    <SettingsHousehold {me} {device} {store} {offline} {notify} />
  {:else if r.name === 'settings-data'}
    <SettingsData />
  {:else if r.name === 'settings-keys'}
    <ApiKeys {me} {offline} />
  {:else if r.name === 'settings-accounts'}
    <Accounts {offline} />
  {:else if r.name === 'settings-me'}
    <MyAccount {me} {store} {offline} {reloadKey} {notify} {onLogout} />
  {:else if r.name === 'settings-people'}
    <People {offline} {reloadKey} {notify} {store} />
  {:else if r.name === 'ai-settings'}
    <AiSettings {me} {offline} />
  {:else if r.name === 'settings-connections'}
    <SettingsConnections {me} {offline} />
  {:else if r.name === 'recipes' || r.name === 'recipes-review'}
    {#key r.name}
      <RecipeList
        initialFilter={{ ...NO_FILTER, review: r.name === 'recipes-review' }}
        {reloadKey}
        {notify}
        {device}
        {store}
        {offline}
        {onPull}
      />
    {/key}
  {:else if r.name === 'recipe-import'}
    <RecipeImport {notify} {navigate} {store} {offline} {reloadKey} {onPull} />
  {:else if r.name === 'recipe'}
    {#key r.id}
      <RecipeView
        id={r.id}
        initialPersons={r.persons}
        initialMultiple={r.multiple}
        {reloadKey}
        {notify}
        {navigate}
        {device}
        {store}
        {offline}
        {onPull}
      />
    {/key}
  {:else if r.name === 'recipe-new'}
    <RecipeEditor
      id={undefined}
      changedElsewhere={false}
      {notify}
      {navigate}
      {device}
      {store}
      {offline}
    />
  {:else}
    {#key r.id}
      <RecipeEditor id={r.id} {changedElsewhere} {notify} {navigate} {device} {store} {offline} />
    {/key}
  {/if}
{/snippet}

{#if route.name === 'cook-entry' || route.name === 'cook-recipe'}
  {#key `${route.name}-${route.id}`}
    <CookMode
      source={{ kind: route.name === 'cook-entry' ? 'entry' : 'recipe', id: route.id }}
      persons={route.name === 'cook-recipe' ? route.persons : undefined}
      multiple={route.name === 'cook-recipe' ? route.multiple : undefined}
      {store}
      {offline}
      {notify}
      {onPull}
      {navigate}
    />
  {/key}
{:else}
  <NavBar {route} {mode} {offline} />
  <div class="content" class:split={split !== undefined} class:full={route.name === 'plan'}>
    <header><h1>{de.title}</h1></header>
    {#if split === undefined}
      <main>
        {@render page(route)}
      </main>
    {:else}
      <main class="split">
        <div class="list-column">
          {#if split.list === 'recipes'}
            {#key recipeFilter}
              <RecipeList
                initialFilter={recipeFilter}
                reloadKey={reloadKey + ownWrites}
                selected={selectedId}
                {notify}
                {device}
                {store}
                {offline}
                {onPull}
              />
            {/key}
          {:else if split.list === 'foods'}
            <FoodList
              reloadKey={reloadKey + ownWrites}
              selected={selectedId}
              {device}
              {store}
              {offline}
              {notify}
              {onPull}
              admin={me.account.role === 'admin'}
            />
          {:else if split.list === 'products'}
            <ProductList
              reloadKey={reloadKey + ownWrites}
              selected={selectedId}
              {device}
              {store}
              {offline}
              {onPull}
            />
          {:else}
            <HouseholdList {reloadKey} {device} {store} {offline} {onPull} selected={selectedId} />
          {/if}
        </div>
        <div class="detail-column" bind:this={detailColumn}>
          {#if split.detail === undefined}
            <p class="choose">{fill(de.split.choose, { was: CHOOSE[split.list] })}</p>
          {:else}
            {@render page(split.detail)}
          {/if}
        </div>
      </main>
    {/if}
  </div>
{/if}
<UndoToast {notice} onUndone={afterUndo} />
<ConfirmDialog
  bind:this={leaveDialog}
  text={de.leave.title}
  confirm={de.leave.discard}
  confirmTip={de.tips.leave.discard}
  cancel={de.leave.keep}
  cancelTip={de.tips.leave.keep}
  danger
  confirmIcon={Undo}
  cancelIcon={Pencil}
/>
<TipLayer />

<style>
  .content {
    padding: 0 1rem calc(var(--nav-height) + env(safe-area-inset-bottom) + 5rem);
  }
  header,
  main {
    max-width: 46rem;
    margin: 0 auto;
  }
  /* Room so that fields at the page end can move up while typing (step U14). */
  :global(html[data-typing]) main {
    padding-bottom: 60vh;
  }
  header {
    padding-top: calc(env(safe-area-inset-top) + 0.5rem);
  }
  h1 {
    margin: 0;
    font-size: 1.1rem;
    color: var(--primary);
  }
  :global(html[data-mode='zentrale']) .content {
    margin-left: var(--nav-width);
    padding: 1rem 2rem 6rem;
  }
  :global(html[data-mode='zentrale']) header,
  :global(html[data-mode='zentrale']) main {
    max-width: 60rem;
  }
  /* List and detail side by side, each with its own scrolling (U4). */
  :global(html[data-mode='zentrale']) .content.split {
    display: flex;
    flex-direction: column;
    height: 100dvh;
    padding-bottom: 1rem;
  }
  :global(html[data-mode='zentrale']) .content.split header,
  :global(html[data-mode='zentrale']) .content.split main {
    width: 100%;
    max-width: 72rem;
  }
  :global(html[data-mode='zentrale']) .content.full header,
  :global(html[data-mode='zentrale']) .content.full main {
    max-width: none;
  }
  main.split {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(20rem, 28rem) 1fr;
    gap: var(--space-5);
  }
  .list-column,
  .detail-column {
    min-height: 0;
    overflow: auto;
    /* Room for focus rings, which the scrolling edge would cut. */
    padding: 0.25rem;
  }
  .choose {
    color: var(--muted);
  }
</style>
