<!-- Root of the interface: starts from the device when it knows the account, otherwise asks the server; locks after 14 days without contact; the consent of OAuth only with the server (ADR-004, ADR-017, ADR-052). -->
<script lang="ts">
  import { tip } from './tip.ts';
  import Sync from './icons/Sync.svelte';
  import { meResponseSchema, setupStatusSchema, type MeResponse } from '../domain/contract/auth.ts';
  import { DEVICE_DATA_DAYS, deviceDataLocked } from '../domain/offline/expiry.ts';
  import type { SyncArea } from '../domain/offline/news.ts';
  import { getJson } from './api/client.ts';
  import UpdateBanner from './components/UpdateBanner.svelte';
  import { de, fill } from './i18n/de.ts';
  import { createIdbStore } from './local/idb-store.ts';
  import { createMemoryStore } from './local/memory-store.ts';
  import { emptyDeviceState, loadDevice, noteContact, pullInto } from './offline/device.ts';
  import { registerServiceWorker, type UpdateWatch } from './offline/register-sw.ts';
  import { BUILT_AREAS, POLL_INTERVAL_MS, type PullResult } from './offline/sync.ts';
  import { pageTitle } from './title.ts';
  import { isOAuthPath } from './oauth-view.ts';
  import Login from './views/Login.svelte';
  import OAuthConsent from './views/OAuthConsent.svelte';
  import Setup from './views/Setup.svelte';
  import Shell from './Shell.svelte';

  /** How long the quiet check of the session at start may take. */
  const ME_TIMEOUT_MS = 5_000;

  type View =
    | { name: 'loading' }
    | { name: 'offline' }
    | { name: 'setup' }
    | { name: 'login' }
    | { name: 'locked'; me: MeResponse }
    | { name: 'oauth' }
    | { name: 'oauth-offline' }
    | { name: 'today'; me: MeResponse };

  // Without IndexedDB (rare) the device keeps nothing beyond the open page.
  const store = typeof indexedDB === 'undefined' ? createMemoryStore() : createIdbStore();
  const nowIso = (): string => new Date().toISOString();

  let view = $state<View>({ name: 'loading' });
  let device = $state(emptyDeviceState());
  let online = $state(navigator.onLine);
  let updateWatch: UpdateWatch | undefined;
  let updateReady = $state(false);
  let lockedMessage = $state('');
  /** The consent page with its query, kept while the login is shown (ADR-052). */
  let oauthReturn: string | undefined;

  const offline = $derived(!online || !device.reachable);

  $effect(() => {
    document.title = pageTitle(view.name, de.title, de.login.title);
  });

  const getMe = () =>
    getJson('/api/me', meResponseSchema, (input, init) =>
      fetch(input, { ...init, signal: AbortSignal.timeout(ME_TIMEOUT_MS) }),
    );

  /** Every start: from the device if it knows the account, else the way of step 4. */
  async function start(): Promise<void> {
    if (isOAuthPath(location.pathname)) {
      await startOAuth();
      return;
    }
    const meta = await store.readMeta().catch(() => undefined);
    if (meta?.me === undefined) {
      device = emptyDeviceState();
      await startFromServer();
      return;
    }
    await loadDevice(device, store);
    const locked = deviceDataLocked(meta.lastContact ?? '', nowIso());
    view = locked ? { name: 'locked', me: meta.me } : { name: 'today', me: meta.me };
    void checkSession();
  }

  /** Quietly asks for the session: contact unlocks, 401 leads to the login, no answer means "Ohne Verbindung". */
  async function checkSession(): Promise<boolean> {
    const me = await getMe();
    if (me.ok) {
      await noteContact(device, store, nowIso());
      await store.writeMeta({ me: me.value });
      view = { name: 'today', me: me.value };
      return true;
    }
    if (me.status === 401) view = { name: 'login' };
    else device.reachable = false;
    return false;
  }

  /** The consent needs the session on the server; without it the login comes first, then the same address again. */
  async function startOAuth(): Promise<void> {
    const me = await getMe();
    if (me.ok) view = { name: 'oauth' };
    else if (me.status === 401) toLoginForOAuth();
    else view = { name: 'oauth-offline' };
  }

  function toLoginForOAuth(): void {
    oauthReturn = location.pathname + location.search;
    view = { name: 'login' };
  }

  async function startFromServer(): Promise<void> {
    const setup = await getJson('/api/setup', setupStatusSchema);
    if (!setup.ok) {
      view = { name: 'offline' };
      return;
    }
    if (setup.value.needed) {
      view = { name: 'setup' };
      return;
    }
    await afterLogin();
  }

  /** After setup or login: remembers the account, asks to keep the data, fetches all areas once on an empty device. */
  async function afterLogin(): Promise<void> {
    if (oauthReturn !== undefined) {
      // Back to the consent; the device fetches its data at the next normal start.
      history.replaceState(null, '', oauthReturn);
      oauthReturn = undefined;
      view = { name: 'oauth' };
      return;
    }
    const me = await getJson('/api/me', meResponseSchema);
    if (!me.ok) {
      view = me.status === 401 ? { name: 'login' } : { name: 'offline' };
      return;
    }
    const meta = await store.readMeta();
    if (meta.me !== undefined && meta.me.account.id !== me.value.account.id) {
      await store.clearAccount();
    }
    await store.writeMeta({ me: me.value, lastContact: nowIso() });
    if ('storage' in navigator) navigator.storage.persist().catch(() => undefined);
    await loadDevice(device, store);
    device.reachable = true;
    view = { name: 'today', me: me.value };
    // The login is the tap that fetches the data of an empty device (ADR-017).
    if (BUILT_AREAS.every((area) => device.areas[area] === undefined)) {
      for (const area of BUILT_AREAS) if (!(await pull(area)).ok) break;
    }
  }

  async function pull(area: SyncArea): Promise<PullResult> {
    const result = await pullInto(device, area, {
      get: (path, schema, signal) =>
        getJson(path, schema, (input, init) => fetch(input, { ...init, signal })),
      store,
      after: (ms, run) => {
        const timer = setTimeout(run, ms);
        return () => {
          clearTimeout(timer);
        };
      },
      now: nowIso,
    });
    if (!result.ok && result.reason === 'unauthorized') view = { name: 'login' };
    return result;
  }

  async function connect(): Promise<void> {
    lockedMessage = '';
    if (!(await checkSession()) && view.name === 'locked') lockedMessage = de.offline.offline;
  }

  // The lock also comes while the app stays open.
  $effect(() => {
    if (view.name !== 'today') return;
    const timer = setInterval(() => {
      if (view.name === 'today' && deviceDataLocked(device.lastContact ?? '', nowIso())) {
        view = { name: 'locked', me: view.me };
      }
    }, POLL_INTERVAL_MS);
    return () => {
      clearInterval(timer);
    };
  });

  $effect(() => {
    const update = (): void => {
      online = navigator.onLine;
    };
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  });

  void registerServiceWorker(() => (updateReady = true)).then((watch) => {
    updateWatch = watch;
  });
  void start();
</script>

{#if updateReady}
  <UpdateBanner onUpdate={() => updateWatch?.activateUpdate()} />
{/if}
{#if view.name === 'today'}
  <Shell me={view.me} {device} {store} {offline} onPull={pull} onLogout={start} />
{:else}
  <main>
    <h1>{de.title}</h1>
    {#if view.name === 'setup'}
      <Setup onDone={afterLogin} />
    {:else if view.name === 'login'}
      <Login onDone={afterLogin} />
    {:else if view.name === 'locked'}
      <section class="locked" aria-labelledby="locked-title">
        <p id="locked-title" class="message">
          {fill(de.offline.locked, { days: DEVICE_DATA_DAYS })}
        </p>
        {#if device.pending > 0}
          <p>{fill(de.offline.pendingKept, { count: device.pending })}</p>
        {/if}
        <button use:tip={de.tips.me.connect} type="button" class="primary" onclick={connect}
          ><Sync />{de.offline.connect}</button
        >
        {#if lockedMessage}<p class="message" role="alert">{lockedMessage}</p>{/if}
      </section>
    {:else if view.name === 'oauth'}
      <OAuthConsent onUnauthorized={toLoginForOAuth} />
    {:else if view.name === 'oauth-offline'}
      <p class="message" role="alert">{de.oauth.offline}</p>
    {:else if view.name === 'offline'}
      <p class="message" role="alert">{de.errors.network}</p>
    {/if}
  </main>
{/if}

<style>
  main {
    max-width: 30rem;
    margin: 0 auto;
    padding: var(--space-4);
  }
  main :global(form) {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  main :global(label) {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }
  main :global(.message) {
    font-weight: 600;
  }
</style>
