<!-- Model list of the page "KI": search, "only with images", chosen first, prices typed by hand for models without price (ADR-029). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Check from '../icons/Check.svelte';
  import type { AiModel } from '../../domain/ai/config.ts';
  import { filterModels, formatMicro, parseDollars, type ModelChoice } from '../ai-settings.ts';
  import { de, fill } from '../i18n/de.ts';

  let {
    models,
    modelId,
    disabled,
    onChoose,
  }: {
    models: readonly AiModel[];
    modelId: string;
    disabled: boolean;
    onChoose: (choice: ModelChoice) => void;
  } = $props();

  let query = $state('');
  let onlyImages = $state(true);
  /** Prices and images typed for models whose provider names no price. */
  let drafts = $state<Record<string, { input: string; output: string; images: boolean }>>({});
  let invalid = $state<string | undefined>(undefined);

  const shown = $derived(filterModels(models, query, onlyImages, modelId));
  const chosen = $derived(models.find((model) => model.id === modelId));

  $effect(() => {
    for (const model of models) {
      if (!model.priceKnown && drafts[model.id] === undefined) {
        drafts[model.id] = { input: '', output: '', images: model.images };
      }
    }
  });

  function choose(model: AiModel): void {
    invalid = undefined;
    if (model.priceKnown) {
      onChoose({ modelId: model.id });
      return;
    }
    const draft = drafts[model.id];
    if (draft === undefined) return;
    const input = parseDollars(draft.input);
    const output = parseDollars(draft.output);
    if (input === undefined || output === undefined) {
      invalid = model.id;
      return;
    }
    onChoose({
      modelId: model.id,
      inputMicroUsdPerMTok: input,
      outputMicroUsdPerMTok: output,
      images: draft.images,
    });
  }
</script>

<p class="current">
  <span class="tag">{de.ai.modelChosen}</span>
  <code>{modelId}</code>
</p>
{#if chosen !== undefined && !chosen.images}
  <p class="warn" role="note">{de.ai.modelNoImages}</p>
{/if}

{#if models.length > 0}
  <label>
    {de.ai.modelSearch}
    <input type="search" bind:value={query} name="model-search" autocomplete="off" />
  </label>
  <label class="choice">
    <input type="checkbox" bind:checked={onlyImages} name="only-images" />
    {de.ai.onlyImages}
  </label>
  <ul aria-label={de.ai.model}>
    {#each shown as model (model.id)}
      <li class:chosen={model.id === modelId}>
        <span class="name">{model.name}</span>
        <code>{model.id}</code>
        <span class="meta">
          {#if model.priceKnown}
            {fill(de.ai.modelPrice, {
              input: formatMicro(model.inputMicroUsdPerMTok),
              output: formatMicro(model.outputMicroUsdPerMTok),
            })}
          {:else}
            {de.ai.modelPriceUnknown}
          {/if}
          {#if model.images}<span class="tag">{de.ai.modelImages}</span>{/if}
        </span>
        {#if !model.priceKnown}
          {@const draft = drafts[model.id]}
          {#if draft !== undefined}
            <div class="prices">
              <label>
                {de.ai.priceInput}
                <input bind:value={draft.input} inputmode="decimal" autocomplete="off" />
              </label>
              <label>
                {de.ai.priceOutput}
                <input bind:value={draft.output} inputmode="decimal" autocomplete="off" />
              </label>
              <label class="choice">
                <input type="checkbox" bind:checked={draft.images} />
                {de.ai.modelImages}
              </label>
            </div>
          {/if}
          {#if invalid === model.id}<p class="error" role="alert">{de.findings.other}</p>{/if}
        {/if}
        {#if model.id === modelId && model.priceKnown}
          <span class="tag">{de.ai.modelChosen}</span>
        {:else}
          <button
            use:tip={de.tips.settings.modelChoose}
            class="secondary"
            type="button"
            {disabled}
            onclick={() => {
              choose(model);
            }}><Check />{de.ai.modelChoose}</button
          >
        {/if}
      </li>
    {/each}
  </ul>
{/if}

<style>
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  label.choice {
    flex-direction: row;
    align-items: center;
    min-height: 44px;
  }
  label.choice input {
    width: 1.25rem;
    min-height: 1.25rem;
    margin: 0 0.5rem 0 0;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  li {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.25rem;
    padding: 0.75rem 1rem;
    border-radius: var(--radius);
    background: var(--surface);
  }
  li.chosen {
    border-left: 4px solid var(--primary);
  }
  .name {
    font-weight: 600;
  }
  code {
    overflow-wrap: anywhere;
    font-size: 0.9rem;
    color: var(--muted);
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 0.75rem;
    font-size: 0.9rem;
  }
  .tag {
    padding: 0 0.5rem;
    border-radius: 999px;
    background: var(--border);
    font-size: 0.85rem;
    font-weight: 600;
  }
  .prices {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
    gap: 0.5rem 1rem;
    width: 100%;
  }
  .current {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }
  .warn,
  .error {
    color: var(--danger);
    font-weight: 600;
  }
</style>
