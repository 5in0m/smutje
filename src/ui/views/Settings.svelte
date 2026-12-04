<!-- Page "Einstellungen": cards to the sub-pages (own account, household, people, foods, accounts, connections and AI for admin, keys, data) and logout; the links stay without connection (ARCHITECTURE.md §8, ADR-032). -->
<script lang="ts">
  import type { MeResponse } from '../../domain/contract/auth.ts';
  import { buildAbout } from '../about.ts';
  import LogoutButton from '../components/LogoutButton.svelte';
  import { de } from '../i18n/de.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { DeviceState } from '../offline/device.ts';

  let {
    me,
    device,
    store,
    onLogout,
  }: { me: MeResponse; device: DeviceState; store: LocalStore; onLogout: () => void } = $props();

  const info = buildAbout();

  const pages: { href: string; title: string; hint?: string }[] = $derived(
    [
      { href: '/einstellungen/mein-konto', title: de.settings.me },
      {
        href: '/einstellungen/haushalt',
        title: de.settings.household,
        hint: de.settings.householdHint,
      },
      { href: '/einstellungen/ki', title: de.settings.ai, hint: de.ai.intro, adminOnly: true },
      { href: '/einstellungen/personen', title: de.settings.people, hint: de.people.intro },
      { href: '/einstellungen/konten', title: de.settings.accounts, adminOnly: true },
      { href: '/einstellungen/anbindungen', title: de.connections.title, adminOnly: true },
      { href: '/lebensmittel', title: de.settings.foods, hint: de.settings.foodsHint },
      {
        href: '/haushaltsartikel',
        title: de.settings.householdArticles,
        hint: de.settings.householdArticlesHint,
      },
      { href: '/produkte', title: de.settings.products, hint: de.settings.productsHint },
      { href: '/einstellungen/schluessel', title: de.settings.keys, hint: de.settings.keysHint },
      { href: '/einstellungen/daten', title: de.settings.data, hint: de.settings.dataHint },
    ].filter((page) => page.adminOnly !== true || me.account.role === 'admin'),
  );
</script>

<section aria-labelledby="settings-title">
  <h2 id="settings-title">{de.settings.title}</h2>
  <ul>
    {#each pages as page (page.href)}
      <li>
        <a href={page.href}>
          <span class="title">{page.title}</span>
          {#if page.hint !== undefined}<span class="hint">{page.hint}</span>{/if}
        </a>
      </li>
    {/each}
  </ul>
  <div class="account">
    <LogoutButton label={de.settings.logout} {device} {store} {onLogout} />
  </div>
  <p class="about">
    {info.version}{#if info.sourceUrl !== undefined}
      · <a href={info.sourceUrl} target="_blank" rel="noopener noreferrer">{de.settings.source}</a
      >{/if}
  </p>
</section>

<style>
  ul {
    margin: 1rem 0 1.5rem;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  a {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    min-height: 44px;
    padding: 0.75rem 1rem;
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
    text-decoration: none;
  }
  .title {
    font-weight: 600;
    color: var(--primary);
  }
  .hint {
    color: var(--muted);
    font-size: 0.95rem;
  }
  .about {
    color: var(--muted);
    font-size: 0.875rem;
    margin-top: 1.5rem;
  }
  .account {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
  }
</style>
