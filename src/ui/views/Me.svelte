<!-- Page „Ich“: who uses this device, their preferences, the account, the face of this device (colour mode, bottom bar, step U29), tips on buttons, the settings and logout; person, face and tips stay on the device only (ADR-044, ADR-050). -->
<script lang="ts">
  import { untrack } from 'svelte';
  import { listPeopleResponse, type PersonView } from '../../domain/contract/accounts.ts';
  import { getJson } from '../api/client.ts';
  import LogoutButton from '../components/LogoutButton.svelte';
  import PersonPreferences from '../components/PersonPreferences.svelte';
  import {
    applyColorChoice,
    COLOR_CHOICES,
    readColorChoice,
    type ColorChoice,
  } from '../color-scheme.ts';
  import { applyNavStyle, NAV_STYLES, readNavStyle, type NavStyle } from '../nav-style.ts';
  import { de, fill } from '../i18n/de.ts';
  import LoadFailed from '../components/LoadFailed.svelte';
  import type { LocalStore, ViewChoice } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import type { DeviceState } from '../offline/device.ts';
  import { setTipsEnabled, tip } from '../tip.ts';
  import { track } from '../track.ts';
  import type { ViewMode } from '../view-mode.ts';

  let {
    device,
    store,
    offline,
    reloadKey,
    notify,
    onLogout,
    mode,
    viewChoice,
    setViewChoice,
  }: {
    device: DeviceState;
    store: LocalStore;
    offline: boolean;
    reloadKey: number;
    notify: Notify;
    onLogout: () => void;
    mode: ViewMode;
    viewChoice: ViewChoice | undefined;
    setViewChoice: (choice: ViewChoice) => Promise<void>;
  } = $props();

  let colorChoice = $state(readColorChoice());
  let navStyle = $state(readNavStyle());

  function chooseNavStyle(style: NavStyle): void {
    navStyle = style;
    applyNavStyle(style, true);
  }

  function chooseColor(choice: ColorChoice): void {
    colorChoice = choice;
    applyColorChoice(choice, true);
  }

  const CHOICES: readonly ViewChoice[] = ['auto', 'zentrale', 'backschaft'];

  /** `undefined` until the household's people are loaded; they need a connection. */
  let people = $state<PersonView[] | undefined>(undefined);
  let storedId = $state<string | undefined>(undefined);
  /** Tips on buttons on this device; missing = on (P29). */
  let tipsOn = $state(true);

  /** A stored person who is no longer in the household counts as nobody. */
  const personId = $derived(
    people === undefined || storedId === undefined
      ? undefined
      : people.find((person) => person.id === storedId)?.id,
  );

  /** Counts the reads; a failed read shows the hint at the top of the page instead of silence (X5). */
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
    const meta = await store.readMeta();
    const stored = meta.personId;
    storedId = stored === '' ? undefined : stored;
    tipsOn = meta.tips !== false;
    const result = await getJson('/api/people', listPeopleResponse);
    people = result.ok ? result.value.people : undefined;
  }

  $effect(() => {
    track(reloadKey);
    track(offline);
    untrack(() => void load());
  });

  async function chooseTips(event: Event & { currentTarget: HTMLInputElement }): Promise<void> {
    tipsOn = event.currentTarget.checked;
    setTipsEnabled(tipsOn);
    await store.writeMeta({ tips: tipsOn });
  }

  async function choosePerson(event: Event & { currentTarget: HTMLSelectElement }): Promise<void> {
    const value = event.currentTarget.value;
    storedId = value === '' ? undefined : value;
    await store.writeMeta({ personId: value });
  }
</script>

<section aria-labelledby="me-page-title" class="page">
  <h2 id="me-page-title">{de.me.title}</h2>
  {#if loadFailed}<LoadFailed onRetry={() => void load()} />{/if}

  <div class="card">
    {#if people === undefined}
      <h3>{de.me.whoAmI}</h3>
      <p class="message">{de.settings.offline}</p>
    {:else}
      <label>
        <h3>{de.me.whoAmI}</h3>
        <select value={personId ?? ''} onchange={choosePerson}>
          <option value="">{de.me.nobody}</option>
          {#each people as person (person.id)}
            <option value={person.id}>{person.name}</option>
          {/each}
        </select>
      </label>
    {/if}
  </div>

  <div class="card">
    <h3>{de.me.preferences}</h3>
    {#if personId === undefined}
      <p>{de.me.choosePerson}</p>
    {:else}
      {#key personId}
        <PersonPreferences {personId} {store} {offline} {notify} onClose={load} embedded />
      {/key}
    {/if}
  </div>

  <div class="card">
    <a class="row" href="/einstellungen/mein-konto">{de.me.account}</a>
  </div>

  <div class="card">
    <h3>{de.me.device}</h3>
    <p class="hint">{de.me.viewModeHint}</p>
    <div class="segmented" role="group" aria-label={de.me.device}>
      {#each CHOICES as choice (choice)}
        <button
          type="button"
          aria-pressed={(viewChoice ?? 'auto') === choice}
          use:tip={de.tips.me.viewMode}
          onclick={() => void setViewChoice(choice)}
        >
          {de.me.viewMode[choice]}
        </button>
      {/each}
    </div>
    <p aria-live="polite">{fill(de.me.viewModeNow, { ansicht: de.me.viewMode[mode] })}</p>
    <h4>{de.me.colorScheme}</h4>
    <div class="segmented" role="group" aria-label={de.me.colorScheme}>
      {#each COLOR_CHOICES as choice (choice)}
        <button
          type="button"
          aria-pressed={colorChoice === choice}
          use:tip={de.tips.me.colorScheme}
          onclick={() => {
            chooseColor(choice);
          }}
        >
          {de.me.colorChoice[choice]}
        </button>
      {/each}
    </div>
    <p class="hint">{de.me.colorSchemeHint}</p>
    <h4>{de.me.navStyle}</h4>
    <div class="segmented" role="group" aria-label={de.me.navStyle}>
      {#each NAV_STYLES as style (style)}
        <button
          type="button"
          aria-pressed={navStyle === style}
          use:tip={de.tips.me.navStyle}
          onclick={() => {
            chooseNavStyle(style);
          }}
        >
          {de.me.navStyleChoice[style]}
        </button>
      {/each}
    </div>
    <p class="hint">{de.me.navStyleHint}</p>
    <label class="choice">
      <input type="checkbox" checked={tipsOn} onchange={chooseTips} />
      {de.me.tips}
    </label>
    <p class="hint">{de.me.tipsHint}</p>
  </div>

  <div class="card">
    <a class="row" href="/einstellungen">{de.me.settings}</a>
  </div>

  <div>
    <LogoutButton label={de.settings.logout} {device} {store} {onLogout} />
  </div>
</section>

<style>
  h3 {
    margin: 0 0 var(--space-2);
    font-size: 1.05rem;
  }
  h4 {
    margin: var(--space-4) 0 var(--space-2);
    font-size: 1rem;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .hint {
    margin: 0 0 var(--space-3);
    color: var(--muted);
  }
  /* A whole card as link: at least 44 px high. */
  .row {
    display: flex;
    align-items: center;
    min-height: 44px;
    font-weight: 600;
  }
  p {
    margin: var(--space-2) 0 0;
  }
  /* Own size for the box, not the full width of a field (I5). */
  label.choice {
    flex-direction: row;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
    margin-top: var(--space-3);
  }
  label.choice input {
    width: 1.25rem;
    min-height: 1.25rem;
    margin: 0;
  }
</style>
