<!-- Main menu: Backschaft at the bottom with five entries, dark green in the Backschaft (step U10) or plain on choice (step U29), Zentrale on the left with "Ich" at the lower end; only html[data-mode] decides, never the width; a tip on each entry (ADR-044, ADR-017, ADR-050, step U1). -->
<script lang="ts">
  import type { Component } from 'svelte';
  import { de } from '../i18n/de.ts';
  import Book from '../icons/Book.svelte';
  import Calendar from '../icons/Calendar.svelte';
  import Cart from '../icons/Cart.svelte';
  import Chart from '../icons/Chart.svelte';
  import Gear from '../icons/Gear.svelte';
  import Jar from '../icons/Jar.svelte';
  import Leaf from '../icons/Leaf.svelte';
  import Person from '../icons/Person.svelte';
  import Spray from '../icons/Spray.svelte';
  import Store from '../icons/Store.svelte';
  import Tag from '../icons/Tag.svelte';
  import Today from '../icons/Today.svelte';
  import type { Route } from '../router.ts';
  import { tip } from '../tip.ts';
  import { activeItem, navItems, type ViewMode } from '../view-mode.ts';

  let { route, mode, offline }: { route: Route; mode: ViewMode; offline: boolean } = $props();

  const ICONS: Readonly<Record<string, Component>> = {
    today: Today,
    calendar: Calendar,
    book: Book,
    leaf: Leaf,
    tag: Tag,
    jar: Jar,
    spray: Spray,
    cart: Cart,
    store: Store,
    chart: Chart,
    gear: Gear,
    person: Person,
  };

  const items = $derived(navItems(mode));
  const active = $derived(activeItem(route, mode));
</script>

{#snippet entry(item: ReturnType<typeof navItems>['main'][number])}
  {@const Icon = ICONS[item.icon] ?? Today}
  <li>
    <a
      href={item.href}
      aria-current={active === item.route ? 'page' : undefined}
      use:tip={de.tips.nav[item.route]}
    >
      <span class="mark"><Icon /></span>
      <span class="label">{item.label}</span>
    </a>
  </li>
{/snippet}

<nav aria-label={de.nav.label}>
  <ul class="main">
    {#each items.main as item (item.route)}
      {@render entry(item)}
    {/each}
  </ul>
  {#if items.bottom.length > 0}
    <ul class="bottom">
      {#each items.bottom as item (item.route)}
        {@render entry(item)}
      {/each}
    </ul>
  {/if}
  {#if offline}<p class="offline" role="status">{de.offline.offline}</p>{/if}
</nav>

<style>
  :global(html[data-typing][data-mode='backschaft']) nav {
    display: none;
  }
  nav {
    position: fixed;
    z-index: 10;
    left: 0;
    right: 0;
    bottom: 0;
    height: calc(var(--nav-height) + env(safe-area-inset-bottom));
    padding-bottom: env(safe-area-inset-bottom);
    background: var(--nav-bg);
    color: var(--nav-text);
    box-shadow: var(--shadow-2);
  }
  /* Plain bar: a fine edge against the page, as before step U10 (step U29). */
  :global(html[data-nav='plain']) nav {
    box-shadow:
      0 -1px 0 var(--surface-2),
      var(--shadow-2);
  }
  ul {
    display: flex;
    height: 100%;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    flex: 1;
    min-width: 0;
  }
  a {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    height: 100%;
    min-height: 44px;
    min-width: 44px;
    color: var(--nav-text);
    text-decoration: none;
    font-size: 0.75rem;
    font-weight: 600;
  }
  /* The pill behind the icon of the chosen entry. */
  .mark {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 3.5rem;
    height: 2rem;
    border-radius: 999px;
  }
  a[aria-current='page'] {
    color: var(--nav-text-active);
    font-weight: 700;
  }
  a[aria-current='page'] .mark {
    background: var(--nav-pill);
    color: var(--on-nav-pill);
  }
  a:focus-visible {
    outline-color: var(--nav-text-active);
    outline-offset: -4px;
  }
  /* In the Backschaft it sits on the upper edge of the bar, in the middle. */
  .offline {
    position: absolute;
    left: 50%;
    bottom: calc(100% - 0.6rem);
    transform: translateX(-50%);
    margin: 0;
    padding: 0.1rem 0.6rem;
    border-radius: 999px;
    background: var(--accent);
    color: var(--on-accent);
    font-size: 0.8rem;
    font-weight: 600;
    white-space: nowrap;
  }
  /* Zentrale: a column on the left, "Ich" at its lower end. */
  :global(html[data-mode='zentrale']) nav {
    top: 0;
    right: auto;
    display: flex;
    flex-direction: column;
    width: var(--nav-width);
    height: auto;
    padding: 1rem 0.75rem;
    overflow-y: auto;
    background: var(--surface);
    color: var(--muted);
    box-shadow: 1px 0 0 var(--surface-2);
  }
  :global(html[data-mode='zentrale']) ul {
    flex-direction: column;
    height: auto;
    gap: 0.25rem;
  }
  :global(html[data-mode='zentrale']) .bottom {
    margin-top: auto;
    padding-top: 1rem;
  }
  :global(html[data-mode='zentrale']) li {
    flex: none;
  }
  :global(html[data-mode='zentrale']) a {
    flex-direction: row;
    justify-content: flex-start;
    gap: var(--space-3);
    height: 48px;
    padding: 0 var(--space-3);
    border-radius: 999px;
    color: var(--muted);
    font-size: 1rem;
  }
  :global(html[data-mode='zentrale']) a:focus-visible {
    outline-color: var(--accent);
  }
  :global(html[data-mode='zentrale']) .mark {
    width: auto;
    height: auto;
  }
  :global(html[data-mode='zentrale']) a[aria-current='page'] {
    color: var(--text);
    font-weight: 600;
  }
  :global(html[data-mode='zentrale']) a[aria-current='page'],
  :global(html[data-mode='zentrale']) a[aria-current='page'] .mark {
    background: var(--surface-2);
  }
  :global(html[data-mode='zentrale']) a[aria-current='page'] .mark {
    color: var(--primary);
  }
  :global(html[data-mode='zentrale']) .offline {
    position: static;
    transform: none;
    align-self: flex-start;
    margin: 1rem 0.75rem 0;
  }
</style>
