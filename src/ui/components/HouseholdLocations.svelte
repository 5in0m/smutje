<!-- Card in the pantry under "Haushalt": offers the places "Bad" and "Haushaltsschrank" when both are missing; the admin adds them with one tap through the household settings (P29, D2, ADR-049, ADR-050). -->
<script lang="ts">
  import { conflictResponse } from '../../domain/contract/recipes.ts';
  import { householdResponse, updateHouseholdResponse } from '../../domain/contract/settings.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import { de } from '../i18n/de.ts';
  import Plus from '../icons/Plus.svelte';
  import type { Notify } from '../notice.ts';
  import type { DeviceState } from '../offline/device.ts';
  import { HOUSEHOLD_LOCATIONS, lacksHouseholdLocations } from '../pantry-form.ts';
  import { markSettingsNews, MAX_LOCATIONS } from '../settings-household.ts';
  import { tip } from '../tip.ts';

  let {
    admin,
    offline,
    device,
    notify,
    onAdded,
  }: {
    /** Only the admin may change the settings. */
    admin: boolean;
    offline: boolean;
    device: DeviceState;
    notify: Notify;
    onAdded: () => Promise<void>;
  } = $props();

  let busy = $state(false);
  let failed = $state(false);

  /** Reads the settings fresh and appends both places, only if both are still missing. */
  async function add(): Promise<void> {
    if (busy || offline) return;
    busy = true;
    failed = false;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const current = await getJson('/api/settings/household', householdResponse);
      if (!current.ok) break;
      const { settings, version } = current.value;
      if (
        !lacksHouseholdLocations(settings.locations) ||
        settings.locations.length + HOUSEHOLD_LOCATIONS.length > MAX_LOCATIONS
      ) {
        break;
      }
      const next = { ...settings, locations: [...settings.locations, ...HOUSEHOLD_LOCATIONS] };
      const saved = await sendJson(
        'PUT',
        '/api/settings/household',
        { settings: next, version },
        updateHouseholdResponse,
      );
      if (saved.ok) {
        markSettingsNews(device.news, 'household');
        busy = false;
        notify(de.household.locationsAdded, null);
        await onAdded();
        return;
      }
      if (saved.status !== 409 || !conflictResponse.safeParse(saved.body).success) break;
    }
    busy = false;
    failed = true;
  }
</script>

<section class="card" aria-label={de.household.locationsAdd}>
  <p>{de.household.locationsHint}</p>
  {#if admin}
    <button
      class="primary"
      type="button"
      disabled={busy || offline}
      use:tip={de.tips.pantry.locationsAdd}
      onclick={() => void add()}
    >
      <Plus />{de.household.locationsAdd}
    </button>
    {#if failed}<p class="error" role="alert">{de.errors.network}</p>{/if}
  {:else}
    <p class="muted">{de.household.locationsAdmin}</p>
  {/if}
</section>

<style>
  .card p {
    margin: 0 0 0.5rem;
  }
  .card p:last-child {
    margin-bottom: 0;
  }
  .error {
    color: var(--danger);
    font-weight: 600;
  }
  .muted {
    color: var(--muted);
  }
</style>
