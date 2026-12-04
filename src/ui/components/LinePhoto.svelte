<!-- The photo of one basket line on the device: take (shrunk by the form), small preview drawn on a canvas (the CSP allows no data: or blob: images), remove; it waits in `pending` until the basket is sent (ADR-038). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Trash from '../icons/Trash.svelte';
  import { de } from '../i18n/de.ts';

  let {
    base64,
    onPick,
    onRemove,
  }: {
    /** The waiting photo of the line, if any. */
    base64: string | undefined;
    onPick: (file: File) => void;
    onRemove: () => void;
  } = $props();

  const SIZE = 64;
  let canvas = $state<HTMLCanvasElement | undefined>(undefined);

  /** Decodes the waiting photo and draws it, cut to a square. */
  async function draw(target: HTMLCanvasElement, data: string): Promise<void> {
    const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
    try {
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
      const side = Math.min(bitmap.width, bitmap.height);
      const x = (bitmap.width - side) / 2;
      const y = (bitmap.height - side) / 2;
      target.getContext('2d')?.drawImage(bitmap, x, y, side, side, 0, 0, SIZE, SIZE);
      bitmap.close();
    } catch {
      // An unreadable photo stays an empty square; the server checks it again.
    }
  }

  $effect(() => {
    if (canvas !== undefined && base64 !== undefined) void draw(canvas, base64);
  });
</script>

<div class="line-photo">
  {#if base64 !== undefined}
    <span class="preview" role="img" aria-label={de.photo.take}>
      <canvas bind:this={canvas} width={SIZE} height={SIZE} aria-hidden="true"></canvas>
    </span>
    <button use:tip={de.tips.common.removePhoto} class="secondary" type="button" onclick={onRemove}
      ><Trash />{de.photo.remove}</button
    >
  {:else}
    <label class="button take">
      {de.photo.take}
      <input
        type="file"
        name="line-photo"
        accept="image/jpeg,image/png"
        capture="environment"
        onchange={(event: Event & { currentTarget: HTMLInputElement }) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file !== undefined) onPick(file);
        }}
      />
    </label>
  {/if}
</div>

<style>
  .line-photo {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }
  .preview {
    display: flex;
  }
  canvas {
    width: 4rem;
    height: 4rem;
    object-fit: cover;
    border-radius: 0.5rem;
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
</style>
