// Which face a device shows (Zentrale or Backschaft), the entries of each menu and the highlighted entry (ADR-044).
import { de } from './i18n/de.ts';
import type { ViewChoice } from './local/store.ts';
import type { Route } from './router.ts';

export type ViewMode = 'zentrale' | 'backschaft';

/** Wide enough for the Zentrale: a turned phone stays Backschaft, an iPad is Zentrale both ways. */
export const WIDE_QUERY = '(min-width: 700px) and (min-height: 560px)';

export function viewModeOf(choice: ViewChoice | undefined, wide: boolean): ViewMode {
  if (choice === 'zentrale' || choice === 'backschaft') return choice;
  return wide ? 'zentrale' : 'backschaft';
}

export type NavName =
  | 'today'
  | 'plan'
  | 'recipes'
  | 'foods'
  | 'household'
  | 'products'
  | 'pantry'
  | 'shopping'
  | 'stores'
  | 'stats'
  | 'settings'
  | 'me';

export interface NavItem {
  route: NavName;
  href: string;
  label: string;
  icon: string;
}

const ITEMS: Readonly<Record<NavName, NavItem>> = {
  today: { route: 'today', href: '/', label: de.nav.today, icon: 'today' },
  plan: { route: 'plan', href: '/plan', label: de.nav.plan, icon: 'calendar' },
  recipes: { route: 'recipes', href: '/rezepte', label: de.nav.recipes, icon: 'book' },
  foods: { route: 'foods', href: '/lebensmittel', label: de.nav.foods, icon: 'leaf' },
  household: {
    route: 'household',
    href: '/haushaltsartikel',
    label: de.nav.household,
    icon: 'spray',
  },
  products: { route: 'products', href: '/produkte', label: de.nav.products, icon: 'tag' },
  pantry: { route: 'pantry', href: '/vorrat', label: de.nav.pantry, icon: 'jar' },
  shopping: { route: 'shopping', href: '/einkauf', label: de.nav.shopping, icon: 'cart' },
  stores: { route: 'stores', href: '/laeden', label: de.nav.stores, icon: 'store' },
  stats: { route: 'stats', href: '/auswertung', label: de.nav.stats, icon: 'chart' },
  settings: { route: 'settings', href: '/einstellungen', label: de.nav.settings, icon: 'gear' },
  me: { route: 'me', href: '/ich', label: de.nav.me, icon: 'person' },
};

const BACKSCHAFT: readonly NavName[] = ['today', 'shopping', 'recipes', 'pantry', 'me'];
const ZENTRALE: readonly NavName[] = [
  'today',
  'plan',
  'recipes',
  'foods',
  'household',
  'products',
  'pantry',
  'shopping',
  'stores',
  'stats',
  'settings',
];

export function navItems(mode: ViewMode): { main: NavItem[]; bottom: NavItem[] } {
  return mode === 'backschaft'
    ? { main: BACKSCHAFT.map((name) => ITEMS[name]), bottom: [] }
    : { main: ZENTRALE.map((name) => ITEMS[name]), bottom: [ITEMS.me] };
}

/** The area a page belongs to in the Zentrale. */
function areaOf(name: string): NavName {
  if (name === 'today' || name === 'plan' || name === 'me') return name;
  if (name === 'plan-chat' || name === 'plan-occasions' || name === 'plan-changes') return 'plan';
  if (name === 'settings-me') return 'me';
  if (name.startsWith('recipe')) return 'recipes';
  if (name.startsWith('pantry')) return 'pantry';
  if (name.startsWith('product')) return 'products';
  if (name.startsWith('shopping')) return 'shopping';
  if (name.startsWith('store')) return 'stores';
  if (name.startsWith('food')) return 'foods';
  if (name.startsWith('household')) return 'household';
  if (name === 'stats') return 'stats';
  return 'settings';
}

/** Which entry is highlighted; in the Backschaft pages without own entry go to their way in. */
export function activeItem(route: Route, mode: ViewMode): NavName {
  const area = areaOf(route.name);
  if (mode === 'zentrale') return area;
  if (area === 'plan') return 'today';
  if (area === 'foods' || area === 'household' || area === 'products') return 'pantry';
  if (area === 'settings' || area === 'stores' || area === 'stats') return 'me';
  return area;
}
