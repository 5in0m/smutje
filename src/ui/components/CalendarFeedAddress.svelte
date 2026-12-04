<!-- After a calendar feed key is created: the address to subscribe to with „Kopieren“, the webcal link „Im Kalender öffnen“ and the hint (T2, ADR-023). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Copy from '../icons/Copy.svelte';
  import { feedAddress, webcalAddress } from '../calendar-export.ts';
  import { de } from '../i18n/de.ts';

  let { secret }: { secret: string } = $props();

  const address = $derived(feedAddress(location.origin, secret));
  let copied = $state(false);
  let field = $state<HTMLInputElement>();

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(address);
      copied = true;
    } catch {
      // Without clipboard the text is selected, so that it can be copied by hand.
      field?.select();
    }
  }
</script>

<h3><label for="feed-address">{de.calendar.feedAddress}</label></h3>
<input
  id="feed-address"
  bind:this={field}
  type="text"
  readonly
  value={address}
  autocomplete="off"
  spellcheck="false"
  aria-describedby="feed-hint"
/>
<p id="feed-hint">{de.calendar.feedHint}</p>
<div class="button-row">
  <button use:tip={de.tips.settings.copyFeed} type="button" class="primary" onclick={copy}
    ><Copy />{de.keys.copy}</button
  >
  <a use:tip={de.tips.settings.openFeed} class="button secondary" href={webcalAddress(address)}
    >{de.calendar.openInCalendar}</a
  >
  {#if copied}<p class="ok" role="status">{de.keys.copied}</p>{/if}
</div>

<style>
  h3 {
    margin: 0;
    font-size: 1.05rem;
  }
  h3 label {
    display: block;
  }
  #feed-address {
    font-family: ui-monospace, monospace;
  }
  #feed-hint {
    margin: 0;
    font-weight: 600;
  }
  .ok {
    margin: 0;
    font-weight: 600;
    color: var(--primary);
  }
</style>
