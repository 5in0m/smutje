<!-- Section "Was KI-Assistenten lesen dürfen" on the page "Schlüssel": every account sees the switches, only admin changes them; each change is saved at once (ADR-036, ADR-032). -->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { AssistantArea } from '../../domain/assistant/tools.ts';
  import {
    householdResponse,
    updateHouseholdResponse,
    type HouseholdSettings,
  } from '../../domain/contract/settings.ts';
  import { areaSwitches, switchArea } from '../api-keys.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import { de } from '../i18n/de.ts';
  import LoadFailed from './LoadFailed.svelte';

  let { isAdmin, offline }: { isAdmin: boolean; offline: boolean } = $props();

  let settings = $state<HouseholdSettings | undefined>(undefined);
  let version = $state<number | null>(null);
  let busy = $state(false);
  let message = $state<{ text: string; ok: boolean } | undefined>(undefined);

  /** Set when the settings cannot be read; the hint then stands where the switches are (X5). */
  let loadFailed = $state(false);

  async function load(): Promise<void> {
    const result = await getJson('/api/settings/household', householdResponse);
    loadFailed = !result.ok;
    if (!result.ok) return;
    settings = result.value.settings;
    version = result.value.version;
  }

  $effect(() => {
    if (!offline) untrack(() => void load());
  });

  async function put(base: HouseholdSettings, area: AssistantArea, on: boolean) {
    const next = switchArea(base, area, on);
    const result = await sendJson(
      'PUT',
      '/api/settings/household',
      { settings: next, version },
      updateHouseholdResponse,
    );
    return { next, result };
  }

  async function change(area: AssistantArea, on: boolean): Promise<void> {
    if (settings === undefined) return;
    busy = true;
    message = undefined;
    let { next, result } = await put(settings, area, on);
    if (!result.ok && result.status === 409) {
      // The household was saved meanwhile; one switch does not depend on the rest, so take it onto the stored state once.
      await load();
      ({ next, result } = await put(settings, area, on));
    }
    if (result.ok) {
      settings = next;
      version = result.value.version;
      message = { text: de.keys.areasSaved, ok: true };
    } else {
      // Another device may have saved meanwhile; show what is stored now.
      await load();
      message = { text: de.errors.network, ok: false };
    }
    busy = false;
  }

  const disabled = $derived(!isAdmin || busy || offline);
</script>

{#if settings !== undefined}
  <section class="areas" aria-labelledby="keys-areas">
    <h3 id="keys-areas">{de.keys.areas}</h3>
    <p class="hint" id="keys-areas-hint">{de.keys.areasHint}</p>
    {#if !isAdmin}<p class="hint" role="note">{de.settings.adminOnly}</p>{/if}
    {#each areaSwitches(settings) as entry (entry.area)}
      <label class="choice">
        <input
          type="checkbox"
          name={`area-${entry.area}`}
          checked={entry.on}
          aria-describedby="keys-areas-hint"
          {disabled}
          onchange={(event) => void change(entry.area, event.currentTarget.checked)}
        />
        {entry.label}
      </label>
    {/each}
    {#if message !== undefined}
      <p class={message.ok ? 'ok' : 'error'} role={message.ok ? 'status' : 'alert'}>
        {message.text}
      </p>
    {/if}
  </section>
{:else if loadFailed}
  <LoadFailed onRetry={() => void load()} />
{/if}

<style>
  .areas {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    margin-top: 1.5rem;
  }
  h3 {
    margin: 0;
    font-size: 1.05rem;
  }
  .hint {
    margin: 0 0 0.25rem;
    color: var(--muted);
  }
  label.choice {
    display: flex;
    flex-direction: row;
    align-items: center;
    min-height: 44px;
  }
  label.choice input {
    width: 1.25rem;
    min-height: 1.25rem;
    margin: 0 0.5rem 0 0;
    flex: none;
  }
  .ok,
  .error {
    margin: 0;
    font-weight: 600;
  }
  .error {
    color: var(--danger);
  }
  .ok {
    color: var(--primary);
  }
</style>
