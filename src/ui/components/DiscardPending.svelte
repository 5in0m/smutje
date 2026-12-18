<!-- „Dieses Gerät“ in Haushalt: discards the unsent status events of the shopping list after a long press and a question; for every account, also without network (X14, ADR-017). -->
<script lang="ts">
  import { untrack } from 'svelte';
  import { de, fill } from '../i18n/de.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { DeviceState } from '../offline/device.ts';
  import { readRecipeSnapshot } from '../offline/recipes-local.ts';
  import { discardShoppingEvents, nameOfKey } from '../offline/shopping-discard.ts';
  import { pendingEventEntriesOf } from '../offline/shopping-local.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import HoldButton from './HoldButton.svelte';

  let { device, store }: { device: DeviceState; store: LocalStore } = $props();

  let names = $state<string[]>([]);
  let count = $state(0);
  let hint = $state(false);
  let done = $state('');
  let dialog = $state<{ ask: () => Promise<boolean> }>();

  async function load(): Promise<void> {
    const entries = pendingEventEntriesOf(await store.listPending());
    const foods = (await readRecipeSnapshot(store))?.foods ?? [];
    count = entries.length;
    names = [...new Set(entries.map((entry) => nameOfKey(entry.event.key, foods)))];
  }

  $effect(() => {
    untrack(() => void load());
  });

  async function discard(): Promise<void> {
    if (!(await dialog?.ask())) return;
    const n = await discardShoppingEvents(store);
    device.pending = (await store.listPending()).length;
    done = fill(de.discardPending.done, { n });
    hint = false;
    await load();
  }
</script>

{#if count > 0}
  <section class="discard" aria-labelledby="discard-title">
    <h3 id="discard-title">{de.discardPending.title}</h3>
    <p class="help">{de.discardPending.intro}</p>
    <div class="button-row">
      <HoldButton
        class="danger"
        label={fill(de.discardPending.button, { n: count })}
        hint={de.reset.holdHint}
        tip={de.tips.settings.discardPending}
        onTap={() => (hint = true)}
        onHold={() => void discard()}
      />
    </div>
    {#if hint}<p class="help" role="status">{de.reset.holdHint}</p>{/if}
  </section>
{/if}
{#if done}<p class="ok" role="status">{done}</p>{/if}
<ConfirmDialog
  bind:this={dialog}
  text={fill(de.discardPending.confirm, { names: names.join(', ') })}
  confirm={de.discardPending.yes}
  confirmTip={de.tips.settings.discardPendingConfirm}
  cancel={de.reset.cancel}
  cancelTip={de.tips.common.cancel}
  danger
/>

<style>
  .discard {
    margin-top: var(--space-4, 1.5rem);
  }
</style>
