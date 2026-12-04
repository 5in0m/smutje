<!-- After a key „Erinnerungen: Einkaufsliste“ is created: the addresses to fetch the list and to report checked lines, each with „Kopieren“, and the hint to the handbook (T8, ADR-025). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Copy from '../icons/Copy.svelte';
  import { remindersAddresses } from '../api-keys.ts';
  import { de } from '../i18n/de.ts';

  const addresses = remindersAddresses(location.origin);
  const rows = [
    { id: 'reminders-list', label: de.keys.remindersList, value: addresses.list },
    { id: 'reminders-checked', label: de.keys.remindersChecked, value: addresses.checked },
  ];
  let copied = $state<string | undefined>(undefined);
  const fields: Record<string, HTMLInputElement | undefined> = $state({});

  async function copy(id: string, value: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      copied = id;
    } catch {
      // Without clipboard the text is selected, so that it can be copied by hand.
      fields[id]?.select();
    }
  }
</script>

{#each rows as row (row.id)}
  <h3><label for={row.id}>{row.label}</label></h3>
  <input
    id={row.id}
    bind:this={fields[row.id]}
    type="text"
    readonly
    value={row.value}
    autocomplete="off"
    spellcheck="false"
    aria-describedby="reminders-hint"
  />
  <div class="button-row">
    <button
      use:tip={de.tips.settings.copyAddress}
      type="button"
      class="secondary"
      onclick={() => copy(row.id, row.value)}><Copy />{de.keys.copy}</button
    >
    {#if copied === row.id}<p class="ok" role="status">{de.keys.copied}</p>{/if}
  </div>
{/each}
<p id="reminders-hint">{de.keys.remindersHint}</p>

<style>
  h3 {
    margin: 0;
    font-size: 1.05rem;
  }
  h3 label {
    display: block;
  }
  input {
    font-family: ui-monospace, monospace;
  }
  #reminders-hint {
    margin: 0;
    font-weight: 600;
  }
  .ok {
    margin: 0;
    font-weight: 600;
    color: var(--primary);
  }
</style>
