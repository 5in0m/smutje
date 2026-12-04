<!-- The photo of a pantry item in the editor: take (shrunk in the browser, stored on the server), show only online, remove, and „Was ist das?“ with a list of suggestions to take over (ADR-038). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Check from '../icons/Check.svelte';
  import Sparkle from '../icons/Sparkle.svelte';
  import Trash from '../icons/Trash.svelte';
  import type { PantryTextItem } from '../../domain/contract/pantry.ts';
  import { createPhotoResponse, photoSuggestResponse } from '../../domain/contract/photos.ts';
  import { sendJson } from '../api/client.ts';
  import { de } from '../i18n/de.ts';
  import { photoErrorText, shrinkPantryPhoto } from '../pantry-photo.ts';
  import { unitLabel } from '../pantry-form.ts';

  let {
    photoId,
    offline,
    aiReady,
    onChange,
    onApply,
  }: {
    /** Empty: no photo. */
    photoId: string;
    offline: boolean;
    /** AI set up and able to read images. */
    aiReady: boolean;
    onChange: (photoId: string) => void;
    onApply: (item: PantryTextItem) => void;
  } = $props();

  let busy = $state(false);
  let working = $state(false);
  let message = $state<string | undefined>(undefined);
  let suggestions = $state<PantryTextItem[] | undefined>(undefined);

  async function picked(event: Event & { currentTarget: HTMLInputElement }): Promise<void> {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (file === undefined) return;
    busy = true;
    message = undefined;
    suggestions = undefined;
    const base64 = await shrinkPantryPhoto(file);
    const result =
      base64 === undefined
        ? undefined
        : await sendJson('POST', '/api/photos', { base64 }, createPhotoResponse);
    busy = false;
    if (result?.ok === true) onChange(result.value.id);
    else
      message =
        result === undefined ? de.findings.other : photoErrorText(result.status, result.body);
  }

  async function suggest(): Promise<void> {
    working = true;
    message = undefined;
    const path = `/api/photos/${encodeURIComponent(photoId)}/suggest`;
    const result = await sendJson('POST', path, {}, photoSuggestResponse);
    working = false;
    if (!result.ok) {
      message = de.errors.network;
      return;
    }
    suggestions = result.value.items;
    if (result.value.items.length === 0) message = de.photo.none;
  }

  const amountText = (item: PantryTextItem): string =>
    item.amount === undefined
      ? ''
      : ` · ${String(item.amount).replace('.', ',')}${item.unit === undefined ? '' : ` ${unitLabel(item.unit)}`}`;
</script>

<div class="photo">
  {#if photoId !== ''}
    {#if offline}
      <p class="placeholder">{de.photo.offline}</p>
    {:else}
      <img src={`/api/photos/${encodeURIComponent(photoId)}`} alt={de.photo.take} />
    {/if}
  {/if}

  <div class="button-row">
    <label class="button take" class:disabled={offline || busy}>
      {de.photo.take}
      <input
        type="file"
        name="photo"
        accept="image/jpeg,image/png"
        capture="environment"
        disabled={offline || busy}
        onchange={(event) => void picked(event)}
      />
    </label>
    {#if photoId !== ''}
      <button
        use:tip={de.tips.common.removePhoto}
        class="secondary"
        type="button"
        disabled={offline || busy}
        onclick={() => {
          suggestions = undefined;
          onChange('');
        }}><Trash />{de.photo.remove}</button
      >
      {#if aiReady && !offline}
        <button
          use:tip={de.tips.pantry.photoSuggest}
          class="secondary"
          type="button"
          disabled={working}
          onclick={() => void suggest()}
          ><Sparkle />
          {de.photo.suggest}
        </button>
      {/if}
    {/if}
  </div>

  {#if working}<p role="status">{de.photo.working}</p>{/if}
  {#if message}<p class="message" role="alert">{message}</p>{/if}

  {#if suggestions !== undefined && suggestions.length > 0}
    <ul class="suggestions">
      {#each suggestions as item, index (index)}
        <li>
          <span>{item.name}{amountText(item)}</span>
          <button
            use:tip={de.tips.pantry.photoApply}
            class="secondary"
            type="button"
            onclick={() => {
              suggestions = undefined;
              onApply(item);
            }}><Check />{de.photo.apply}</button
          >
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .photo {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  img {
    max-width: 12rem;
    max-height: 12rem;
    object-fit: contain;
    border-radius: 0.5rem;
    align-self: flex-start;
  }
  .take {
    position: relative;
    overflow: hidden;
  }
  .take input {
    position: absolute;
    inset: 0;
    width: 100%;
    min-height: 0;
    opacity: 0;
    cursor: pointer;
  }
  .take.disabled {
    opacity: 0.5;
  }
  .placeholder {
    color: var(--muted);
  }
  .message {
    color: var(--danger);
    font-weight: 600;
  }
  .suggestions {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .suggestions li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }
</style>
