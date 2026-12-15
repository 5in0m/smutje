// Addresses of the interface over the History API; catches clicks on own links and asks the open form before leaving (ARCHITECTURE.md §8, ADR-070).
import { hasLeaveGuard, mayLeave, setLeaveGuard } from './leave-guard.ts';

export type Route =
  | { name: 'today' }
  | { name: 'plan'; day?: string; view?: 'month'; month?: string }
  | { name: 'plan-chat' }
  | { name: 'plan-occasions' }
  | { name: 'plan-changes' }
  | { name: 'recipes' }
  | { name: 'recipes-review' }
  | { name: 'recipe-new' }
  | { name: 'recipe-import' }
  | { name: 'recipe'; id: string; persons?: number; multiple?: number }
  | { name: 'recipe-edit'; id: string }
  | { name: 'pantry' }
  | { name: 'pantry-new' }
  | { name: 'pantry-stock-in' }
  | { name: 'pantry-stocktake' }
  | { name: 'pantry-edit'; id: string }
  | { name: 'products' }
  | { name: 'shopping'; write?: true }
  | { name: 'shopping-basket' }
  | { name: 'stores' }
  | { name: 'store-new' }
  | { name: 'store-edit'; id: string }
  | { name: 'stats' }
  | { name: 'product-new' }
  | { name: 'product'; id: string }
  | { name: 'product-edit'; id: string }
  | { name: 'foods' }
  | { name: 'food-new' }
  | { name: 'food'; id: string }
  | { name: 'food-edit'; id: string }
  | { name: 'household' }
  | { name: 'household-new' }
  | { name: 'household-item'; id: string }
  | { name: 'household-edit'; id: string }
  | { name: 'settings' }
  | { name: 'settings-household' }
  | { name: 'settings-data' }
  | { name: 'settings-keys' }
  | { name: 'settings-connections' }
  | { name: 'settings-accounts' }
  | { name: 'settings-me' }
  | { name: 'settings-people' }
  | { name: 'ai-settings' }
  | { name: 'me' }
  | { name: 'cook-entry'; id: string }
  | { name: 'cook-recipe'; id: string; persons?: number; multiple?: number };

const today: Route = { name: 'today' };

function decode(segment: string): string | undefined {
  try {
    const value = decodeURIComponent(segment);
    return value === '' || value.includes('/') ? undefined : value;
  } catch {
    return undefined;
  }
}

function matchPantry(second: string | undefined, third: string | undefined, length: number): Route {
  if (length > 3) return today;
  if (second === undefined) return { name: 'pantry' };
  if (second === 'neu' && third === undefined) return { name: 'pantry-new' };
  if (second === 'einlagern' && third === undefined) return { name: 'pantry-stock-in' };
  if (second === 'erfassen' && third === undefined) return { name: 'pantry-stocktake' };
  const id = decode(second);
  return id !== undefined && third === 'bearbeiten' ? { name: 'pantry-edit', id } : today;
}

function matchProducts(
  second: string | undefined,
  third: string | undefined,
  length: number,
): Route {
  if (length > 3) return today;
  if (second === undefined) return { name: 'products' };
  if (second === 'neu' && third === undefined) return { name: 'product-new' };
  const id = decode(second);
  if (id === undefined) return today;
  if (third === undefined) return { name: 'product', id };
  return third === 'bearbeiten' ? { name: 'product-edit', id } : today;
}

function matchStores(second: string | undefined, third: string | undefined, length: number): Route {
  if (length > 3) return today;
  if (second === undefined) return { name: 'stores' };
  if (second === 'neu' && third === undefined) return { name: 'store-new' };
  const id = decode(second);
  return id !== undefined && third === 'bearbeiten' ? { name: 'store-edit', id } : today;
}

function matchFoods(second: string | undefined, third: string | undefined, length: number): Route {
  if (second === undefined) return { name: 'foods' };
  if (second === 'neu' && length === 2) return { name: 'food-new' };
  const id = decode(second);
  if (id === undefined) return today;
  if (length === 2) return { name: 'food', id };
  return length === 3 && third === 'bearbeiten' ? { name: 'food-edit', id } : today;
}

function matchHousehold(
  second: string | undefined,
  third: string | undefined,
  length: number,
): Route {
  if (second === undefined) return { name: 'household' };
  if (second === 'neu' && length === 2) return { name: 'household-new' };
  const id = decode(second);
  if (id === undefined) return today;
  if (length === 2) return { name: 'household-item', id };
  return length === 3 && third === 'bearbeiten' ? { name: 'household-edit', id } : today;
}

const SETTINGS_PAGES: Readonly<Record<string, Route>> = {
  haushalt: { name: 'settings-household' },
  ki: { name: 'ai-settings' },
  daten: { name: 'settings-data' },
  schluessel: { name: 'settings-keys' },
  anbindungen: { name: 'settings-connections' },
  konten: { name: 'settings-accounts' },
  'mein-konto': { name: 'settings-me' },
  personen: { name: 'settings-people' },
};

function matchSettings(second: string | undefined, length: number): Route {
  if (second === undefined) return { name: 'settings' };
  const page =
    length === 2 && Object.hasOwn(SETTINGS_PAGES, second) ? SETTINGS_PAGES[second] : undefined;
  return page ?? today;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * `/plan`, with `?tag=YYYY-MM-DD` for another week; `?ansicht=monat` (and `&monat=YYYY-MM`) for the
 * month (T1); what is no date is left out; `/plan/chat` is „Mit eigenem Chat planen“ (Z4);
 * `/plan/sondertermine` lists the special days (T3); `/plan/aenderungen` the changes from the calendar (T6).
 */
function matchPlan(parts: readonly string[], search: string): Route {
  if (parts.length === 2 && parts[1] === 'chat') return { name: 'plan-chat' };
  if (parts.length === 2 && parts[1] === 'sondertermine') return { name: 'plan-occasions' };
  if (parts.length === 2 && parts[1] === 'aenderungen') return { name: 'plan-changes' };
  if (parts.length > 1) return today;
  const query = new URLSearchParams(search);
  if (query.get('ansicht') === 'monat') {
    const month = query.get('monat');
    return month !== null && MONTH.test(month)
      ? { name: 'plan', view: 'month', month }
      : { name: 'plan', view: 'month' };
  }
  const day = query.get('tag');
  return day !== null && DAY.test(day) ? { name: 'plan', day } : { name: 'plan' };
}

const WHOLE = /^\d{1,3}$/;
const DECIMAL = /^\d{1,2}(\.\d{1,2})?$/;

/** `?personen=` (1–100) and `?vielfaches=` (0.25–20); a bad value is left out (P23). */
function scaleOf(search: string): { persons?: number; multiple?: number } {
  const query = new URLSearchParams(search);
  const persons = query.get('personen');
  const multiple = query.get('vielfaches');
  const personsValue = persons !== null && WHOLE.test(persons) ? Number(persons) : undefined;
  const multipleValue = multiple !== null && DECIMAL.test(multiple) ? Number(multiple) : undefined;
  return {
    ...(personsValue !== undefined && personsValue >= 1 && personsValue <= 100
      ? { persons: personsValue }
      : {}),
    ...(multipleValue !== undefined && multipleValue >= 0.25 && multipleValue <= 20
      ? { multiple: multipleValue }
      : {}),
  };
}

/** `/kochen/eintrag/<id>`, `/kochen/rezept/<id>` with the scale in the query. */
function matchCook(parts: readonly string[], search: string): Route {
  const [, kind, raw] = parts;
  const id = parts.length === 3 && raw !== undefined ? decode(raw) : undefined;
  if (id === undefined) return today;
  if (kind === 'eintrag') return { name: 'cook-entry', id };
  if (kind !== 'rezept') return today;
  return { name: 'cook-recipe', id, ...scaleOf(search) };
}

/** Unknown addresses lead to Heute; only the plan, the cook mode, a recipe and the shopping list read the query (U3). */
export function matchRoute(pathname: string, search = ''): Route {
  const parts = pathname.split('/').filter((part) => part !== '');
  const [first, second, third] = parts;
  if (parts.length === 0) return today;
  if (first === 'plan') return matchPlan(parts, search);
  if (first === 'kochen') return matchCook(parts, search);
  if (first === 'vorrat') return matchPantry(second, third, parts.length);
  if (first === 'produkte') return matchProducts(second, third, parts.length);
  if (first === 'laeden') return matchStores(second, third, parts.length);
  if (first === 'einkauf') {
    if (parts.length === 1) {
      return new URLSearchParams(search).has('aufschreiben')
        ? { name: 'shopping', write: true }
        : { name: 'shopping' };
    }
    return parts.length === 2 && second === 'korb' ? { name: 'shopping-basket' } : today;
  }
  if (first === 'auswertung') return parts.length === 1 ? { name: 'stats' } : today;
  if (first === 'ich') return parts.length === 1 ? { name: 'me' } : today;
  if (first === 'einstellungen') return matchSettings(second, parts.length);
  if (first === 'lebensmittel') return matchFoods(second, third, parts.length);
  if (first === 'haushaltsartikel') return matchHousehold(second, third, parts.length);
  if (first !== 'rezepte' || parts.length > 3) return today;
  if (second === undefined) return { name: 'recipes' };
  if (third === undefined) {
    if (second === 'neu') return { name: 'recipe-new' };
    if (second === 'hinzufuegen') return { name: 'recipe-import' };
    if (second === 'zu-pruefen') return { name: 'recipes-review' };
  }
  const id = decode(second);
  if (id === undefined) return today;
  if (third === undefined) return { name: 'recipe', id, ...scaleOf(search) };
  return third === 'bearbeiten' ? { name: 'recipe-edit', id } : today;
}

export function routePath(route: Route): string {
  switch (route.name) {
    case 'today':
      return '/';
    case 'plan':
      if (route.view === 'month') {
        return route.month === undefined
          ? '/plan?ansicht=monat'
          : `/plan?ansicht=monat&monat=${route.month}`;
      }
      return route.day === undefined ? '/plan' : `/plan?tag=${route.day}`;
    case 'plan-chat':
      return '/plan/chat';
    case 'plan-occasions':
      return '/plan/sondertermine';
    case 'plan-changes':
      return '/plan/aenderungen';
    case 'recipes':
      return '/rezepte';
    case 'recipes-review':
      return '/rezepte/zu-pruefen';
    case 'recipe-new':
      return '/rezepte/neu';
    case 'recipe-import':
      return '/rezepte/hinzufuegen';
    case 'recipe':
      return recipePath(route.id, route);
    case 'recipe-edit':
      return `/rezepte/${encodeURIComponent(route.id)}/bearbeiten`;
    case 'pantry':
      return '/vorrat';
    case 'pantry-new':
      return '/vorrat/neu';
    case 'pantry-stock-in':
      return '/vorrat/einlagern';
    case 'pantry-stocktake':
      return '/vorrat/erfassen';
    case 'pantry-edit':
      return `/vorrat/${encodeURIComponent(route.id)}/bearbeiten`;
    case 'products':
      return '/produkte';
    case 'shopping':
      return route.write === true ? '/einkauf?aufschreiben' : '/einkauf';
    case 'shopping-basket':
      return '/einkauf/korb';
    case 'stores':
      return '/laeden';
    case 'store-new':
      return '/laeden/neu';
    case 'store-edit':
      return `/laeden/${encodeURIComponent(route.id)}/bearbeiten`;
    case 'stats':
      return '/auswertung';
    case 'product-new':
      return '/produkte/neu';
    case 'product':
      return `/produkte/${encodeURIComponent(route.id)}`;
    case 'product-edit':
      return `/produkte/${encodeURIComponent(route.id)}/bearbeiten`;
    case 'foods':
      return '/lebensmittel';
    case 'food-new':
      return '/lebensmittel/neu';
    case 'food':
      return `/lebensmittel/${encodeURIComponent(route.id)}`;
    case 'food-edit':
      return `/lebensmittel/${encodeURIComponent(route.id)}/bearbeiten`;
    case 'household':
      return '/haushaltsartikel';
    case 'household-new':
      return '/haushaltsartikel/neu';
    case 'household-item':
      return `/haushaltsartikel/${encodeURIComponent(route.id)}`;
    case 'household-edit':
      return `/haushaltsartikel/${encodeURIComponent(route.id)}/bearbeiten`;
    case 'settings':
      return '/einstellungen';
    case 'settings-household':
      return '/einstellungen/haushalt';
    case 'settings-data':
      return '/einstellungen/daten';
    case 'settings-keys':
      return '/einstellungen/schluessel';
    case 'settings-connections':
      return '/einstellungen/anbindungen';
    case 'settings-accounts':
      return '/einstellungen/konten';
    case 'settings-me':
      return '/einstellungen/mein-konto';
    case 'settings-people':
      return '/einstellungen/personen';
    case 'ai-settings':
      return '/einstellungen/ki';
    case 'me':
      return '/ich';
    case 'cook-entry':
      return `/kochen/eintrag/${encodeURIComponent(route.id)}`;
    case 'cook-recipe':
      return cookRecipePath(route.id, route);
  }
}

type Scale = { persons?: number; multiple?: number };

const withScale = (base: string, scale: Scale): string => {
  if (scale.multiple !== undefined) return `${base}?vielfaches=${String(scale.multiple)}`;
  return scale.persons === undefined ? base : `${base}?personen=${String(scale.persons)}`;
};

/** The cook mode of a recipe; persons or a multiple go into the query. */
export const cookRecipePath = (id: string, scale: Scale): string =>
  withScale(`/kochen/rezept/${encodeURIComponent(id)}`, scale);

/** A recipe shown for persons or a multiple, e.g. those of a plan entry (U3). */
export const recipePath = (id: string, scale: Scale): string =>
  withScale(`/rezepte/${encodeURIComponent(id)}`, scale);

/** What the navigator needs from the browser; a fake in tests. */
export type HistoryPort = {
  /** The address shown now: path and query. */
  here: () => string;
  push: (path: string) => void;
  scrollTop: () => void;
  show: () => void;
};

/**
 * Changes the page only when the open form lets go (ADR-070). After back/forward the address
 * has already changed; when the form keeps it, the last shown address is pushed back.
 */
export function createNavigator(
  port: HistoryPort,
  guard: { mayLeave: () => Promise<boolean>; release: () => void },
): { navigate: (path: string) => Promise<void>; popped: () => Promise<void> } {
  let shown = port.here();
  const show = (): void => {
    port.show();
    shown = port.here();
  };
  return {
    navigate: async (path) => {
      if (!(await guard.mayLeave())) return;
      guard.release();
      if (path !== port.here()) port.push(path);
      port.scrollTop();
      show();
    },
    popped: async () => {
      if (port.here() === shown) return;
      if (!(await guard.mayLeave())) {
        port.push(shown);
        return;
      }
      guard.release();
      show();
    },
  };
}

/** Follows `pushState` and back/forward; returns a function that stops listening. */
export function startRouter(onRoute: (route: Route) => void): {
  navigate: (path: string) => void;
  stop: () => void;
} {
  const here = (): string => window.location.pathname + window.location.search;
  const navigator = createNavigator(
    {
      here,
      push: (path) => {
        window.history.pushState(null, '', path);
      },
      scrollTop: () => {
        window.scrollTo(0, 0);
      },
      show: () => {
        onRoute(matchRoute(window.location.pathname, window.location.search));
      },
    },
    {
      mayLeave,
      release: () => {
        setLeaveGuard(undefined);
      },
    },
  );
  /** `path` may carry a query (`/plan?tag=…`). */
  const navigate = (path: string): void => {
    void navigator.navigate(path);
  };
  const onPop = (): void => {
    void navigator.popped();
  };
  /** The browser asks with its own words; the text cannot be changed. */
  const onUnload = (event: BeforeUnloadEvent): void => {
    if (hasLeaveGuard()) event.preventDefault();
  };
  const onClick = (event: MouseEvent): void => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!(target instanceof HTMLAnchorElement)) return;
    if (target.target !== '' || target.hasAttribute('download')) return;
    const url = new URL(target.href);
    if (url.origin !== window.location.origin) return;
    event.preventDefault();
    navigate(url.pathname + url.search);
  };
  window.addEventListener('popstate', onPop);
  window.addEventListener('beforeunload', onUnload);
  document.addEventListener('click', onClick);
  onRoute(matchRoute(window.location.pathname, window.location.search));
  return {
    navigate,
    stop: () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('beforeunload', onUnload);
      document.removeEventListener('click', onClick);
    },
  };
}
