<!-- „Jetzt kochen“: a quiet page without menu; steps on top, ingredients below to tick, the check before cooking, „Gekocht“ at the bottom; ticks stay on the device, the screen stays on; times in the steps start timers that survive a reload (P23, ADR-045, J3). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import LoadFailed from '../components/LoadFailed.svelte';
  import ChevronLeft from '../icons/ChevronLeft.svelte';
  import Pan from '../icons/Pan.svelte';
  import Check from '../icons/Check.svelte';
  import Plus from '../icons/Plus.svelte';
  import Minus from '../icons/Minus.svelte';
  import { onMount, tick } from 'svelte';
  import { missingForCooking, planConsumption } from '../../domain/model/cooking.ts';
  import { mealAt } from '../../domain/model/meal-time.ts';
  import type {
    PantryItem,
    PlanEntry,
    Product,
    Recipe,
    Settings,
    Food,
  } from '../../domain/model/schema.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import { formatAmount, formatIngredientLine } from '../../domain/ingredients/format-line.ts';
  import { today } from '../clock.ts';
  import CookedDialog from '../components/CookedDialog.svelte';
  import { noteOf } from '../recipe-notes.ts';
  import { sessionKey, sessionOf, toggled, withoutSession, withSession } from '../cook-session.ts';
  import {
    clockTime,
    forPersonsText,
    indexedGroups,
    missingText,
    uncheckedNames,
  } from '../cook-view.ts';
  import type { CookedSource, CookMode } from '../cooked-form.ts';
  import { de, fill } from '../i18n/de.ts';
  import Close from '../icons/Close.svelte';
  import type { CookSession, LocalStore } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import { readPantrySnapshot } from '../offline/pantry-local.ts';
  import { planEntryOf } from '../offline/plan-area.ts';
  import { readPlanSnapshot } from '../offline/plan-local.ts';
  import { recipeOf } from '../offline/recipes-area.ts';
  import { readRecipeSnapshot } from '../offline/recipes-local.ts';
  import type { PullResult } from '../offline/sync.ts';
  import {
    clampPersons,
    displayedIngredients,
    MAX_PERSONS,
    MIN_PERSONS,
    MULTIPLES,
    stepMultiple,
  } from '../recipe-display.ts';
  import { keepAwake } from '../wake-lock.ts';
  import { beep, type BeepContext } from '../beep.ts';
  import {
    formatRemaining,
    remaining,
    splitStep,
    withTimer,
    type Duration,
  } from '../cook-timers.ts';

  let {
    source,
    persons: askedPersons,
    multiple: askedMultiple,
    store,
    offline,
    notify,
    onPull,
    navigate,
  }: {
    source: { kind: 'entry'; id: string } | { kind: 'recipe'; id: string };
    /** From the address of a recipe (`?personen=`, `?vielfaches=`). */
    persons?: number | undefined;
    multiple?: number | undefined;
    store: LocalStore;
    offline: boolean;
    notify: Notify;
    onPull: (area: SyncArea) => Promise<PullResult>;
    navigate: (path: string) => void;
  } = $props();

  const key = $derived(sessionKey(source));
  let status = $state<'loading' | 'ready' | 'not-on-device' | 'no-entry' | 'cooked' | 'prepared'>(
    'loading',
  );
  let recipe = $state<Recipe | undefined>(undefined);
  let settings = $state<Settings | undefined>(undefined);
  let foods: Food[] = [];
  let pantry: PantryItem[] = [];
  let products: Product[] = [];
  let entry = $state<PlanEntry | undefined>(undefined);
  let session = $state<CookSession | undefined>(undefined);
  let persons = $state(2);
  let multiple = $state(1);
  let missing = $state<string[]>([]);
  let checkDialog = $state<HTMLDialogElement | undefined>(undefined);
  let finishing = $state<{
    source: CookedSource;
    only: number[];
    notChecked: string[];
    mode: CookMode;
  }>();
  let announcement = $state('');

  const ingredients = $derived(
    recipe && settings ? displayedIngredients(recipe, settings.scaling, persons, multiple) : [],
  );
  const groups = $derived(indexedGroups(ingredients));
  const checked = $derived(new Set(session?.checked ?? []));
  const count = $derived(ingredients.length);
  const ticked = $derived(ingredients.filter((_, index) => checked.has(index)).length);
  const fixed = $derived(recipe?.basis.kind === 'fixed');

  onMount(() => {
    void load();
    const awake = keepAwake(navigator, document);
    const clock = setInterval(tickTimers, 1000);
    return () => {
      awake();
      clearInterval(clock);
    };
  });

  let now = $state(new Date());
  /** Timers whose end was already told, by label and end; one tone each. */
  let told: string[] = [];
  /** Made on the first tap on a time: Safari plays sound only after a touch. */
  let audio: (BeepContext & { resume(): Promise<void> }) | undefined;
  const timers = $derived(session?.timers ?? []);

  function timerId(timer: { label: string; endsAt: string }): string {
    return `${timer.label}|${timer.endsAt}`;
  }

  function tickTimers(): void {
    now = new Date();
    for (const timer of session?.timers ?? []) {
      if (remaining(timer, now) > 0 || told.includes(timerId(timer))) continue;
      told.push(timerId(timer));
      if (audio !== undefined) beep(audio);
      if ('vibrate' in navigator) navigator.vibrate([200, 100, 200]);
      void announce(fill(de.cook.timerDone, { label: timer.label }));
    }
  }

  async function startTimer(duration: Duration): Promise<void> {
    if (typeof AudioContext !== 'undefined') {
      audio ??= new AudioContext();
      void audio.resume().catch(() => undefined);
    }
    const current = session ?? { key, checked: [], startedAt: new Date().toISOString() };
    const at = new Date();
    now = at;
    await save({
      ...current,
      timers: withTimer(current.timers, duration.text, duration.seconds, at),
    });
  }

  async function stopTimer(index: number): Promise<void> {
    if (session === undefined) return;
    const { timers: all, ...rest } = session;
    const left = (all ?? []).filter((_, at) => at !== index);
    await save(left.length === 0 ? rest : { ...rest, timers: left });
  }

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

  async function loadOnce(): Promise<void> {
    const [recipes, plan, stock, meta] = await Promise.all([
      readRecipeSnapshot(store),
      source.kind === 'entry' ? readPlanSnapshot(store) : Promise.resolve(undefined),
      readPantrySnapshot(store),
      store.readMeta(),
    ]);
    let recipeId = source.id;
    if (source.kind === 'entry') {
      const found = plan === undefined ? undefined : planEntryOf(plan, source.id)?.entry;
      if (found?.recipeId === undefined) {
        status = 'no-entry';
        return;
      }
      entry = found;
      recipeId = found.recipeId;
    }
    const found = recipes === undefined ? undefined : recipeOf(recipes, recipeId);
    if (recipes === undefined || found === undefined) {
      status = 'not-on-device';
      return;
    }
    recipe = found.recipe;
    settings = recipes.settings;
    foods = recipes.foods;
    pantry = stock?.items.map((item) => item.item) ?? [];
    products = stock?.products.map((entry) => entry.product) ?? [];
    session = sessionOf(meta.cooking, key);
    // A timer that ended while the page was closed shows „0:00“ without a tone.
    for (const timer of session?.timers ?? []) {
      if (remaining(timer, new Date()) === 0) told.push(timerId(timer));
    }
    if (entry !== undefined) {
      persons = entry.persons;
      multiple = entry.multiple ?? 1;
    } else {
      persons = clampPersons(session?.persons ?? askedPersons ?? settings.householdPersons);
      multiple = session?.multiple ?? askedMultiple ?? 1;
    }
    if (entry?.cooked === true) {
      status = 'cooked';
      return;
    }
    if (entry?.prepared !== undefined) {
      status = 'prepared';
      return;
    }
    status = 'ready';
    if (session === undefined) await check();
  }

  /** First opening: a warning when the pantry on the device lacks something; else the session starts quietly. */
  async function check(): Promise<void> {
    if (recipe === undefined || settings === undefined) return;
    const result = planConsumption({
      entry: { persons: clampPersons(persons), ...(fixed ? { multiple } : {}) },
      recipe,
      pantry,
      foods,
      products,
      settings,
    });
    missing = missingForCooking(result).map(missingText);
    if (missing.length === 0) {
      await start();
      return;
    }
    await tick();
    checkDialog?.showModal();
  }

  async function start(): Promise<void> {
    checkDialog?.close();
    await save({
      key,
      checked: [],
      ...(source.kind === 'recipe' ? scale() : {}),
      startedAt: new Date().toISOString(),
    });
  }

  function scale(): { persons?: number; multiple?: number } {
    return fixed ? { multiple } : { persons };
  }

  /** Writes the session at once; a plain copy, since IndexedDB cannot clone a `$state` proxy. */
  async function save(next: CookSession): Promise<void> {
    const plain = $state.snapshot(next);
    session = plain;
    const meta = await store.readMeta();
    await store.writeMeta({ cooking: withSession(meta.cooking, plain) });
  }

  async function announce(text: string): Promise<void> {
    announcement = '';
    await tick();
    announcement = text;
  }

  async function toggle(index: number, name: string): Promise<void> {
    const current = session ?? { key, checked: [], startedAt: new Date().toISOString() };
    const next = toggled(current, index);
    await save(next);
    const on = next.checked.includes(index);
    await announce(
      on
        ? fill(de.cook.announceChecked, { name, k: next.checked.length, n: count })
        : fill(de.cook.announceUnchecked, { name }),
    );
  }

  async function changePersons(next: number): Promise<void> {
    persons = clampPersons(next);
    if (session !== undefined) await save({ ...session, persons });
  }

  async function changeMultiple(direction: 1 | -1): Promise<void> {
    multiple = stepMultiple(multiple, direction);
    if (session !== undefined) await save({ ...session, multiple });
  }

  function leave(): void {
    if (window.history.length > 1) window.history.back();
    else navigate('/');
  }

  function finish(mode: CookMode): void {
    if (recipe === undefined || settings === undefined) return;
    const only = session?.checked ?? [];
    const cookedSource: CookedSource =
      entry !== undefined
        ? { kind: 'entry', entryId: entry.id }
        : {
            kind: 'recipe',
            recipeId: recipe.id,
            persons: clampPersons(persons),
            ...(fixed ? { multiple } : {}),
            date: today(),
            mealId: mealAt(settings.meals, clockTime(new Date())),
          };
    finishing = {
      source: cookedSource,
      only: [...only],
      notChecked: uncheckedNames(recipe.ingredients, only),
      mode,
    };
  }

  async function cooked(): Promise<void> {
    finishing = undefined;
    const meta = await store.readMeta();
    await store.writeMeta({ cooking: withoutSession(meta.cooking, key) });
    leave();
  }
</script>

<div class="cook">
  {#if loadFailed}
    <LoadFailed onRetry={() => void load()} />
  {:else if status === 'loading'}
    <p>{de.recipes.loading}</p>
  {:else if status === 'not-on-device'}
    <p role="alert">{de.cook.notOnDevice}</p>
    <p><a href="/rezepte">{de.cook.back}</a></p>
  {:else if status === 'no-entry'}
    <p role="alert">{de.plan.notFound}</p>
    <p><a href="/plan">{de.today.planAll}</a></p>
  {:else if recipe && settings}
    <header>
      <h1>{recipe.title}</h1>
      <button
        use:tip={de.tips.cook.close}
        type="button"
        class="ghost close"
        aria-label={de.cook.close}
        onclick={leave}
      >
        <Close />
      </button>
    </header>

    {#if (status === 'cooked' || status === 'prepared') && entry !== undefined}
      <p role="status">{status === 'cooked' ? de.cook.already : de.cook.alreadyPrepared}</p>
      <p><a href={`/plan?tag=${entry.date}`}>{de.today.planAll}</a></p>
    {:else}
      {#if timers.length > 0}
        <section class="timers" aria-label={de.cook.timers}>
          {#each timers as timer, index (timerId(timer))}
            {@const left = remaining(timer, now)}
            <div class="timer" class:over={left === 0}>
              <p role="timer">{timer.label}: {formatRemaining(left)}</p>
              <button
                use:tip={left === 0 ? de.tips.cook.timerOk : de.tips.cook.timerStop}
                type="button"
                class="secondary"
                onclick={() => stopTimer(index)}
              >
                {left === 0 ? de.cook.timerOk : de.cook.timerStop}
              </button>
            </div>
          {/each}
        </section>
      {/if}

      <div class="scale">
        {#if entry !== undefined}
          <span>
            {fixed
              ? fill(de.recipes.times, { factor: formatAmount(multiple) })
              : forPersonsText(persons)}
          </span>
        {:else if fixed}
          <button
            use:tip={de.tips.cook.fewerMultiple}
            class="secondary icon-button"
            type="button"
            aria-label={de.recipes.fewer}
            disabled={multiple <= MULTIPLES[0]}
            onclick={() => changeMultiple(-1)}><Minus /></button
          >
          <span class="amount" aria-live="polite">
            {fill(de.recipes.times, { factor: formatAmount(multiple) })}
          </span>
          <button
            use:tip={de.tips.cook.moreMultiple}
            class="secondary icon-button"
            type="button"
            aria-label={de.recipes.more}
            disabled={multiple >= (MULTIPLES.at(-1) ?? 4)}
            onclick={() => changeMultiple(1)}><Plus /></button
          >
        {:else}
          <button
            use:tip={de.tips.cook.fewerPersons}
            class="secondary icon-button"
            type="button"
            aria-label={de.recipes.fewer}
            disabled={persons <= MIN_PERSONS}
            onclick={() => changePersons(persons - 1)}><Minus /></button
          >
          <span class="amount" aria-live="polite">{forPersonsText(persons)}</span>
          <button
            use:tip={de.tips.cook.morePersons}
            class="secondary icon-button"
            type="button"
            aria-label={de.recipes.more}
            disabled={persons >= MAX_PERSONS}
            onclick={() => changePersons(persons + 1)}><Plus /></button
          >
        {/if}
      </div>

      {#if recipe.steps.length > 0}
        <section aria-labelledby="cook-steps">
          <h2 id="cook-steps">{de.cook.steps}</h2>
          <ol class="steps">
            {#each recipe.steps as step, index (index)}
              <li>
                {#each splitStep(step) as part, at (at)}
                  {#if typeof part === 'string'}{part}{:else}<button
                      use:tip={de.tips.cook.timer}
                      type="button"
                      class="link"
                      onclick={() => startTimer(part)}>{part.text}</button
                    >{/if}
                {/each}
                {#if noteOf(recipe.stepNotes, index) !== undefined}
                  <p class="step-note"><em>{noteOf(recipe.stepNotes, index)}</em></p>
                {/if}
              </li>
            {/each}
          </ol>
        </section>
      {/if}

      {#if recipe.kitchenNotes}
        <section aria-labelledby="cook-kitchen">
          <h2 id="cook-kitchen">{de.notes.kitchen}</h2>
          <p class="step-note">{recipe.kitchenNotes}</p>
        </section>
      {/if}

      <section aria-labelledby="cook-ingredients">
        <h2 id="cook-ingredients">{de.cook.ingredients}</h2>
        {#each groups as group, number (number)}
          {#if group.name}<h3>{group.name}</h3>{/if}
          <ul class="ingredients">
            {#each group.items as { index, ingredient } (index)}
              {@const on = checked.has(index)}
              <li class:on>
                <button
                  use:tip={de.tips.cook.tick}
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onclick={() => toggle(index, ingredient.name)}
                >
                  <span class="box" aria-hidden="true">{on ? '✓' : ''}</span>
                  <span class="text">{formatIngredientLine(ingredient)}</span>
                </button>
              </li>
            {/each}
          </ul>
        {/each}
      </section>

      <div class="bar">
        <button
          use:tip={de.tips.cook.finish}
          type="button"
          class="primary"
          onclick={() => {
            finish('eaten');
          }}
          ><Check />
          {fill(de.cook.finish, { k: ticked, n: count })}
        </button>
        <button
          use:tip={de.tips.cook.prepare}
          type="button"
          class="secondary"
          onclick={() => {
            finish('prepared');
          }}
          ><Pan />
          {fill(de.cook.prepare, { k: ticked, n: count })}
        </button>
      </div>
    {/if}
  {/if}
  <p class="sr-only" aria-live="polite">{announcement}</p>
</div>

<dialog
  bind:this={checkDialog}
  aria-labelledby="cook-check-title"
  oncancel={(e) => {
    e.preventDefault();
    leave();
  }}
>
  <h2 id="cook-check-title">{de.cook.checkTitle}</h2>
  <ul class="missing">
    {#each missing as line (line)}<li>{line}</li>{/each}
  </ul>
  <p>{de.cook.checkHint}</p>
  <div class="button-row">
    <button use:tip={de.tips.cook.anyway} type="button" class="primary" onclick={start}
      ><Pan />{de.cook.anyway}</button
    >
    <button use:tip={de.tips.cook.back} type="button" class="secondary" onclick={leave}
      ><ChevronLeft />{de.cook.back}</button
    >
  </div>
</dialog>

{#if finishing}
  <CookedDialog
    source={finishing.source}
    only={finishing.only}
    notChecked={finishing.notChecked}
    mode={finishing.mode}
    {settings}
    {offline}
    {store}
    {notify}
    {onPull}
    onDone={cooked}
    onCancel={() => {
      finishing = undefined;
    }}
  />
{/if}

<style>
  .cook {
    max-width: 46rem;
    margin: 0 auto;
    padding: calc(env(safe-area-inset-top) + var(--space-3)) var(--space-4)
      calc(6rem + env(safe-area-inset-bottom));
  }
  header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-2);
  }
  h1 {
    margin: 0;
    font-size: 1.5rem;
  }
  .close {
    flex: none;
    min-width: 2.75rem;
    min-height: 2.75rem;
    padding: 0;
  }
  .scale {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: var(--space-2) 0;
  }
  .scale .amount {
    min-width: 8rem;
    text-align: center;
    font-weight: 600;
  }
  .scale button {
    font-size: 1.3rem;
    padding: 0;
  }
  h2 {
    margin: var(--space-5) 0 var(--space-2);
    font-size: 1.2rem;
  }
  h3 {
    margin: var(--space-4) 0 var(--space-1);
    font-size: 1rem;
  }
  .steps {
    padding-left: 1.5rem;
    font-size: 1.125rem;
    line-height: 1.6;
  }
  .timers {
    position: sticky;
    top: 0;
    z-index: 1;
    padding: var(--space-2) 0;
    background: var(--bg);
    border-bottom: 1px solid var(--border);
  }
  .timer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }
  .timer p {
    margin: 0;
    font-size: 1.25rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .timer.over p {
    color: var(--accent);
  }
  .link {
    display: inline;
    min-height: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--accent);
    font: inherit;
    text-decoration: underline;
  }
  .step-note {
    margin: var(--space-1) 0 0;
    color: var(--muted);
    white-space: pre-line;
  }
  .steps li + li {
    margin-top: var(--space-4);
  }
  .ingredients {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .ingredients li + li {
    border-top: 1px solid var(--border);
  }
  .ingredients button {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    width: 100%;
    min-height: 3.5rem;
    padding: var(--space-2) var(--space-1);
    border: 0;
    background: transparent;
    color: var(--text);
    font-size: 1.125rem;
    font-weight: 400;
    text-align: left;
    justify-content: flex-start;
  }
  .box {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.5rem;
    height: 1.5rem;
    border: 2px solid var(--text);
    border-radius: 0.25rem;
    font-weight: 700;
    line-height: 1;
  }
  .on .box {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--on-accent);
  }
  .on .text {
    color: var(--muted);
    text-decoration: line-through;
  }
  .bar {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4) calc(var(--space-3) + env(safe-area-inset-bottom));
    background: var(--bg);
    border-top: 1px solid var(--border);
  }
  .bar button {
    flex: 1 1 12rem;
    max-width: 15rem;
  }
  dialog {
    width: min(28rem, calc(100vw - 2rem));
  }
  .missing {
    padding-left: 1.25rem;
  }
</style>
