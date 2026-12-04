<!-- Page "Rezept hinzufügen": link, photos, text or file, then a preview with new foods and "Nie zuordnen"; one tap saves everything for review (ARCHITECTURE.md §9, ADR-031). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Check from '../icons/Check.svelte';
  import { untrack } from 'svelte';
  import type { z } from 'zod';
  import { aiStatusResponse } from '../../domain/contract/ai.ts';
  import { foodListResponse } from '../../domain/contract/foods.ts';
  import { commitResponse, MAX_PHOTOS, previewResponse } from '../../domain/contract/import.ts';
  import { invalidResponse } from '../../domain/contract/recipes.ts';
  import { recipeFoods } from '../../domain/foods/household.ts';
  import { normalizeName } from '../../domain/foods/normalize.ts';
  import type { SyncArea } from '../../domain/offline/news.ts';
  import { formatEur, formatMicro, reasonText } from '../ai-settings.ts';
  import { getJson, sendBytes, sendJson, type ApiResult } from '../api/client.ts';
  import ImportPreview from '../components/ImportPreview.svelte';
  import { de, fill } from '../i18n/de.ts';
  import { shrinkPhoto } from '../import-photo.ts';
  import {
    commitBody,
    errorTexts,
    failureNotice,
    initialChoices,
    missingFoodPaths,
    noteCorrection,
    sameTextPaths,
    saveCount,
    savedRecipeId,
    withFood,
    withNewFood,
    type Choice,
    type Correction,
    type ImportKind,
    type Preview,
    type PreviewItem,
  } from '../import-preview.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import { readRecipeSnapshot } from '../offline/recipes-local.ts';
  import type { PullResult } from '../offline/sync.ts';
  import { track } from '../track.ts';

  type Status = z.infer<typeof aiStatusResponse>;

  let {
    notify,
    navigate,
    store,
    offline,
    reloadKey,
    onPull,
  }: {
    notify: Notify;
    navigate: (path: string) => void;
    store: LocalStore;
    offline: boolean;
    /** Changes after "Rückgängig", e.g. of a food created here. */
    reloadKey: number;
    onPull: (area: SyncArea) => Promise<PullResult>;
  } = $props();

  const TABS: readonly ImportKind[] = ['link', 'photo', 'text', 'file'];
  const MAX_TEXT = 100_000;

  let tab = $state<ImportKind>('link');
  let url = $state('');
  let text = $state('');
  let photos = $state<FileList | undefined>(undefined);
  let file = $state<FileList | undefined>(undefined);
  let busy = $state(false);
  let errors = $state<string[]>([]);
  let notice = $state<string | undefined>(undefined);
  let status = $state<Status | undefined>(undefined);
  let foods = $state<{ id: string; name: string }[]>([]);
  /** The kind of the source the shown preview came from. */
  let shownKind = $state<ImportKind>('link');
  let items = $state<PreviewItem[]>([]);
  let choices = $state<Choice[]>([]);
  let corrections = $state<Correction[]>([]);
  /** Normalized texts set to "Nie zuordnen" in this preview. */
  let ignored = $state<string[]>([]);

  const aiReady = $derived(status?.enabled === true);

  const count = $derived(saveCount(items, choices));
  const tooManyPhotos = $derived((photos?.length ?? 0) > MAX_PHOTOS);
  const ready = $derived.by(() => {
    if (tab === 'link') return url.trim() !== '';
    if (tab === 'text') return text.trim() !== '';
    if (tab === 'photo') return (photos?.length ?? 0) > 0 && !tooManyPhotos;
    return (file?.length ?? 0) > 0;
  });

  async function loadSide(): Promise<void> {
    const [statusResult, foodResult] = await Promise.all([
      getJson('/api/ai/status', aiStatusResponse),
      getJson('/api/foods', foodListResponse),
    ]);
    if (statusResult.ok) status = statusResult.value;
    if (foodResult.ok) {
      foods = recipeFoods(foodResult.value.foods.map(({ food }) => food))
        .map((food) => ({ id: food.id, name: food.name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'de'));
    }
  }

  $effect(() => {
    if (!offline) untrack(() => void loadSide());
  });

  /** After "Rückgängig" a food created here may be gone: its ingredients lose the match. */
  let seenReload = -1;
  $effect(() => {
    track(reloadKey);
    untrack(() => void afterReload());
  });

  async function afterReload(): Promise<void> {
    const first = seenReload === -1;
    seenReload = reloadKey;
    if (first || offline) return;
    await loadSide();
    const ids = new Set(foods.map((food) => food.id));
    for (const { index, path } of missingFoodPaths(items, ids)) changeFood(index, path, null);
  }

  /** The texts for a failed request: findings of a 422, too large, or no connection. */
  function failure(result: Extract<ApiResult<unknown>, { ok: false }>, kind: ImportKind): string[] {
    if (result.status === 413) return [de.import.errors['too-large']];
    if (result.status === 0) return [de.errors.network];
    const invalid = invalidResponse.safeParse(result.body);
    return invalid.success ? errorTexts(invalid.data.findings, kind) : [de.findings.other];
  }

  async function readPhotos(): Promise<{ mime: 'image/jpeg'; base64: string }[] | undefined> {
    const images: { mime: 'image/jpeg'; base64: string }[] = [];
    for (const photo of photos ?? []) {
      const image = await shrinkPhoto(photo);
      if (image === undefined) return undefined;
      images.push(image);
    }
    return images;
  }

  async function fetchPreview(kind: ImportKind): Promise<ApiResult<{ preview: Preview }> | string> {
    if (kind === 'link') {
      return sendJson('POST', '/api/import/preview', { kind, url: url.trim() }, previewResponse);
    }
    if (kind === 'text') {
      return sendJson('POST', '/api/import/preview', { kind, text }, previewResponse);
    }
    if (kind === 'photo') {
      const images = await readPhotos();
      if (images === undefined) return de.import.errors['bad-image'];
      return sendJson('POST', '/api/import/photos', { images }, previewResponse);
    }
    const chosen = file?.[0];
    if (chosen === undefined) return de.import.errors['bad-file'];
    const path = `/api/import/file?name=${encodeURIComponent(chosen.name)}`;
    return sendBytes(path, chosen, previewResponse);
  }

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!ready || busy) return;
    const kind = tab;
    busy = true;
    errors = [];
    notice = undefined;
    items = [];
    choices = [];
    corrections = [];
    ignored = [];
    const result = await fetchPreview(kind);
    busy = false;
    if (typeof result === 'string') {
      errors = [result];
      return;
    }
    if (!result.ok) {
      errors = failure(result, kind);
      return;
    }
    const { preview } = result.value;
    shownKind = kind;
    errors = errorTexts(preview.findings, kind);
    notice = failureNotice(preview, kind);
    items = preview.items;
    choices = initialChoices(preview.items);
    if (preview.ai.used || preview.ai.failed !== undefined) void loadSide();
  }

  function changeFood(index: number, path: string, foodId: string | null): void {
    const item = items[index];
    if (item === undefined) return;
    const name = item.matches.find((match) => match.path === path)?.name;
    items[index] = withFood($state.snapshot(item), path, foodId);
    if (name !== undefined) corrections = noteCorrection(corrections, name, foodId);
  }

  /** The new food is matched at once, so that a different spelling is remembered on saving. */
  function foodCreated(
    index: number,
    path: string,
    food: { id: string; name: string },
    tx: number,
  ): void {
    foods = withNewFood(foods, food);
    changeFood(index, path, food.id);
    notify(fill(de.foods.created, { name: food.name }), tx, 'area');
  }

  /** Chosen on purpose, so no correction; the same text elsewhere in the preview follows. */
  function foodIgnored(index: number, path: string): void {
    const name = items[index]?.matches.find((match) => match.path === path)?.name;
    if (name === undefined) return;
    ignored = [...ignored, normalizeName(name)];
    for (const same of sameTextPaths(items, name)) changeFood(same.index, same.path, null);
  }

  async function save(): Promise<void> {
    if (count === 0 || busy) return;
    busy = true;
    errors = [];
    const before = await readRecipeSnapshot(store);
    const beforeIds = new Set(before?.recipes.map((entry) => entry.recipe.id) ?? []);
    const body = commitBody($state.snapshot(items), choices, corrections);
    const result = await sendJson('POST', '/api/import/commit', body, commitResponse);
    if (!result.ok) {
      busy = false;
      errors = [result.status === 409 ? de.editor.conflict : de.errors.network];
      return;
    }
    const saved = result.value.created + result.value.replaced;
    notify(fill(de.import.saved, { count: saved }), result.value.tx, 'area');
    // Many recipes may have changed: the device takes the whole snapshot again (ADR-017).
    await onPull('recipes');
    busy = false;
    const single = items.length === 1 ? items[0] : undefined;
    if (single !== undefined) {
      const after = await readRecipeSnapshot(store);
      const id =
        single.existing !== undefined && choices[0]?.replace === true
          ? single.existing.id
          : savedRecipeId(
              beforeIds,
              after?.recipes.map(({ recipe }) => ({ id: recipe.id, title: recipe.title })) ?? [],
              single.draft.title,
            );
      if (id !== undefined) {
        navigate(`/rezepte/${encodeURIComponent(id)}`);
        return;
      }
    }
    navigate('/rezepte/zu-pruefen');
  }
</script>

<section aria-labelledby="import-title" class="page">
  <h2 id="import-title">{de.import.title}</h2>

  {#if offline}
    <p class="message" role="status">{de.import.offline}</p>
  {:else if status !== undefined}
    <p class="ai" role="status">
      {status.enabled
        ? fill(de.import.aiStatus, {
            spent: formatMicro(status.spentMicroUsd),
            budget: formatEur(status.budgetEur),
          })
        : fill(de.import.aiOff, { reason: reasonText(status.reason ?? 'off') })}
    </p>
  {/if}

  <div class="segmented tabs" role="tablist" aria-label={de.import.title}>
    {#each TABS as name (name)}
      <button
        use:tip={de.tips.recipes.importTab}
        type="button"
        role="tab"
        id={`tab-${name}`}
        aria-selected={tab === name}
        aria-controls="import-panel"
        onclick={() => (tab = name)}>{de.import.tabs[name]}</button
      >
    {/each}
  </div>

  <div id="import-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
    <form onsubmit={submit}>
      {#if tab === 'link'}
        <label>
          {de.import.linkLabel}
          <input type="url" bind:value={url} inputmode="url" autocomplete="off" maxlength="4000" />
        </label>
      {:else if tab === 'photo'}
        <label>
          {de.import.photoLabel}
          <input type="file" accept="image/jpeg,image/png" multiple bind:files={photos} />
        </label>
        <p class="hint">{de.import.photoHint}</p>
        {#if status !== undefined && status.enabled && !status.images}
          <p class="hint">{de.ai.reasons['no-images']}</p>
        {/if}
        {#if tooManyPhotos}<p class="message" role="alert">{de.import.photoTooMany}</p>{/if}
      {:else if tab === 'text'}
        <label>
          {de.import.textLabel}
          <textarea bind:value={text} rows="10" maxlength={MAX_TEXT}></textarea>
        </label>
      {:else}
        <label>
          {de.import.fileLabel}
          <input type="file" accept=".melarecipe,.melarecipes,.md,.json" bind:files={file} />
        </label>
      {/if}
      <div class="button-row actions">
        <button
          use:tip={de.tips.recipes.importPreview}
          type="submit"
          class="primary"
          disabled={busy || offline || !ready}
        >
          {de.import.submit}
        </button>
        {#if busy}<span class="working" role="status">{de.import.working}</span>{/if}
      </div>
    </form>
  </div>

  {#each errors as error (error)}<p class="message" role="alert">{error}</p>{/each}
  {#if notice}<p class="notice" role="status">{notice}</p>{/if}

  {#if items.length > 0}
    <div class="preview" data-kind={shownKind}>
      <ImportPreview
        {items}
        bind:choices
        {foods}
        {aiReady}
        {offline}
        {ignored}
        onFood={changeFood}
        onCreated={foodCreated}
        onIgnored={foodIgnored}
      />
      <div class="button-row actions">
        <button
          use:tip={de.tips.recipes.importSave}
          type="button"
          class="primary"
          onclick={save}
          disabled={busy || offline || count === 0}
          ><Check />
          {fill(de.import.save, { count })}
        </button>
      </div>
    </div>
  {/if}
</section>

<style>
  .ai,
  .hint {
    color: var(--muted);
    font-size: 0.9rem;
  }
  .tabs {
    margin: 1rem 0;
  }
  form {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  textarea {
    width: 100%;
    box-sizing: border-box;
  }
  .actions {
    margin-top: 0.5rem;
  }
  .working {
    color: var(--muted);
  }
  .message {
    font-weight: 600;
  }
  .notice {
    padding: 0.5rem 1rem;
    border-radius: var(--radius);
    border: 2px solid var(--accent);
    background: var(--surface);
  }
  .preview {
    margin-top: 1.5rem;
    padding-top: 1rem;
    border-top: 1px solid var(--border);
  }
</style>
