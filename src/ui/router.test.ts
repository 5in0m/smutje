// Tests the addresses of the interface (ARCHITECTURE.md §8).
import { expect, it } from 'vitest';
import { createNavigator, matchRoute, routePath, type Route } from './router.ts';

/** A browser history in memory; `back` changes the address like the browser before `popstate`. */
function fakeHistory(start: string, answer: boolean) {
  const entries = [start];
  const log = { shown: 0, released: 0, asked: 0 };
  const port = {
    here: () => entries[entries.length - 1] ?? '',
    push: (path: string) => {
      entries.push(path);
    },
    scrollTop: () => undefined,
    show: () => {
      log.shown += 1;
    },
  };
  const guard = {
    mayLeave: () => {
      log.asked += 1;
      return Promise.resolve(answer);
    },
    release: () => {
      log.released += 1;
    },
  };
  return { entries, log, nav: createNavigator(port, guard) };
}

it('stays where it is when the open form keeps its changes', async () => {
  const { entries, log, nav } = fakeHistory('/rezepte/1/bearbeiten', false);
  await nav.navigate('/plan');
  expect(entries).toEqual(['/rezepte/1/bearbeiten']);
  expect(log).toEqual({ shown: 0, released: 0, asked: 1 });
});

it('leaves and removes the guard when the form lets go', async () => {
  const { entries, log, nav } = fakeHistory('/rezepte/1/bearbeiten', true);
  await nav.navigate('/plan');
  expect(entries).toEqual(['/rezepte/1/bearbeiten', '/plan']);
  expect(log).toEqual({ shown: 1, released: 1, asked: 1 });
});

it('puts the address back after back/forward when the form keeps its changes', async () => {
  const { entries, log, nav } = fakeHistory('/rezepte/1/bearbeiten', false);
  entries.splice(0, 1, '/rezepte/1');
  await nav.popped();
  expect(entries).toEqual(['/rezepte/1', '/rezepte/1/bearbeiten']);
  expect(log).toEqual({ shown: 0, released: 0, asked: 1 });
});

it('does not ask when the address did not change', async () => {
  const { log, nav } = fakeHistory('/plan', false);
  await nav.popped();
  expect(log.asked).toBe(0);
});

it('shows the page after back/forward when the form lets go', async () => {
  const { entries, log, nav } = fakeHistory('/rezepte/1/bearbeiten', true);
  entries.splice(0, 1, '/rezepte/1');
  await nav.popped();
  expect(entries).toEqual(['/rezepte/1']);
  expect(log).toEqual({ shown: 1, released: 1, asked: 1 });
});

const id = '00000000-0000-4000-8000-000000000001';

it.each<[string, Route]>([
  ['/', { name: 'today' }],
  ['/rezepte', { name: 'recipes' }],
  ['/rezepte/', { name: 'recipes' }],
  ['/rezepte/neu', { name: 'recipe-new' }],
  ['/rezepte/hinzufuegen', { name: 'recipe-import' }],
  ['/rezepte/zu-pruefen', { name: 'recipes-review' }],
  ['/rezepte/hinzufuegen/mehr', { name: 'today' }],
  [`/rezepte/${id}`, { name: 'recipe', id }],
  [`/rezepte/${id}/bearbeiten`, { name: 'recipe-edit', id }],
  ['/gibt-es-nicht', { name: 'today' }],
  [`/rezepte/${id}/anders`, { name: 'today' }],
  ['/rezepte/%E0%A4%A', { name: 'today' }],
  ['/vorrat', { name: 'pantry' }],
  ['/vorrat/', { name: 'pantry' }],
  ['/vorrat/neu', { name: 'pantry-new' }],
  ['/vorrat/einlagern', { name: 'pantry-stock-in' }],
  ['/vorrat/einlagern/mehr', { name: 'today' }],
  ['/vorrat/erfassen', { name: 'pantry-stocktake' }],
  ['/lebensmittel/neu', { name: 'food-new' }],
  ['/haushaltsartikel', { name: 'household' }],
  ['/haushaltsartikel/neu', { name: 'household-new' }],
  ['/haushaltsartikel/zahnpasta', { name: 'household-item', id: 'zahnpasta' }],
  ['/haushaltsartikel/zahnpasta/bearbeiten', { name: 'household-edit', id: 'zahnpasta' }],
  [`/vorrat/${id}/bearbeiten`, { name: 'pantry-edit', id }],
  [`/vorrat/${id}`, { name: 'today' }],
  [`/vorrat/${id}/bearbeiten/mehr`, { name: 'today' }],
  ['/vorrat/%E0%A4%A/bearbeiten', { name: 'today' }],
  ['/produkte', { name: 'products' }],
  ['/produkte/neu', { name: 'product-new' }],
  [`/produkte/${id}`, { name: 'product', id }],
  [`/produkte/${id}/bearbeiten`, { name: 'product-edit', id }],
  [`/produkte/${id}/bearbeiten/mehr`, { name: 'today' }],
  ['/laeden', { name: 'stores' }],
  ['/laeden/neu', { name: 'store-new' }],
  [`/laeden/${id}/bearbeiten`, { name: 'store-edit', id }],
  [`/laeden/${id}`, { name: 'today' }],
  ['/einkauf', { name: 'shopping' }],
  ['/einkauf/mehr', { name: 'today' }],
  ['/einkauf/korb', { name: 'shopping-basket' }],
  ['/einkauf/korb/mehr', { name: 'today' }],
  ['/auswertung', { name: 'stats' }],
  ['/auswertung/mehr', { name: 'today' }],
  ['/ich', { name: 'me' }],
  ['/ich/', { name: 'me' }],
  ['/ich/mehr', { name: 'today' }],
  ['/lebensmittel', { name: 'foods' }],
  ['/lebensmittel/', { name: 'foods' }],
  ['/lebensmittel/spargel', { name: 'food', id: 'spargel' }],
  ['/lebensmittel/spargel/bearbeiten', { name: 'food-edit', id: 'spargel' }],
  ['/lebensmittel/spargel/mehr', { name: 'today' }],
  ['/lebensmittel/%E0%A4%A', { name: 'today' }],
  ['/einstellungen/ki', { name: 'ai-settings' }],
  ['/einstellungen/anbindungen', { name: 'settings-connections' }],
  ['/einstellungen/ki/', { name: 'ai-settings' }],
  ['/einstellungen', { name: 'settings' }],
  ['/einstellungen/', { name: 'settings' }],
  ['/einstellungen/haushalt', { name: 'settings-household' }],
  ['/einstellungen/daten', { name: 'settings-data' }],
  ['/einstellungen/daten/mehr', { name: 'today' }],
  ['/einstellungen/schluessel', { name: 'settings-keys' }],
  ['/einstellungen/konten', { name: 'settings-accounts' }],
  ['/einstellungen/mein-konto', { name: 'settings-me' }],
  ['/einstellungen/personen', { name: 'settings-people' }],
  ['/einstellungen/personen/mehr', { name: 'today' }],
  ['/einstellungen/toString', { name: 'today' }],
  ['/einstellungen/ki/mehr', { name: 'today' }],
  ['/plan', { name: 'plan' }],
  ['/plan/chat', { name: 'plan-chat' }],
  ['/plan/sondertermine', { name: 'plan-occasions' }],
  ['/plan/aenderungen', { name: 'plan-changes' }],
  ['/plan/chat/mehr', { name: 'today' }],
  ['/plan/mehr', { name: 'today' }],
])('%s', (path, route) => {
  expect(matchRoute(path)).toEqual(route);
});

it.each<[string, Route]>([
  ['?tag=2026-11-20', { name: 'plan', day: '2026-11-20' }],
  ['?tag=morgen', { name: 'plan' }],
  ['?anders=1', { name: 'plan' }],
  ['?ansicht=monat', { name: 'plan', view: 'month' }],
  ['?ansicht=monat&monat=2026-12', { name: 'plan', view: 'month', month: '2026-12' }],
  ['?ansicht=monat&monat=2026-13', { name: 'plan', view: 'month' }],
  ['?ansicht=woche&tag=2026-11-20', { name: 'plan', day: '2026-11-20' }],
])('/plan%s', (search, route) => {
  expect(matchRoute('/plan', search)).toEqual(route);
});

it.each<[string, string, Route]>([
  [`/kochen/eintrag/${id}`, '', { name: 'cook-entry', id }],
  [`/kochen/eintrag/${id}`, '?personen=3', { name: 'cook-entry', id }],
  [`/kochen/rezept/${id}`, '', { name: 'cook-recipe', id }],
  [`/kochen/rezept/${id}`, '?personen=4', { name: 'cook-recipe', id, persons: 4 }],
  [`/kochen/rezept/${id}`, '?vielfaches=1.5', { name: 'cook-recipe', id, multiple: 1.5 }],
  [`/kochen/rezept/${id}`, '?personen=0', { name: 'cook-recipe', id }],
  [`/kochen/rezept/${id}`, '?personen=vier', { name: 'cook-recipe', id }],
  [`/kochen/rezept/${id}`, '?vielfaches=50', { name: 'cook-recipe', id }],
  ['/kochen', '', { name: 'today' }],
  [`/kochen/anders/${id}`, '', { name: 'today' }],
  [`/kochen/rezept/${id}/mehr`, '', { name: 'today' }],
  [`/rezepte/${id}`, '?personen=4', { name: 'recipe', id, persons: 4 }],
  [`/rezepte/${id}`, '?vielfaches=0.5', { name: 'recipe', id, multiple: 0.5 }],
  [`/rezepte/${id}`, '?personen=999', { name: 'recipe', id }],
  ['/einkauf', '?aufschreiben', { name: 'shopping', write: true }],
  ['/einkauf', '?anders', { name: 'shopping' }],
])('%s%s', (path, search, route) => {
  expect(matchRoute(path, search)).toEqual(route);
});

it('writes the cook mode and a recipe with persons or a multiple, and the list to write on', () => {
  for (const route of [
    { name: 'cook-recipe', id, persons: 3 },
    { name: 'cook-recipe', id, multiple: 0.5 },
    { name: 'cook-recipe', id },
    { name: 'cook-entry', id },
    { name: 'recipe', id, persons: 4 },
    { name: 'recipe', id, multiple: 1.5 },
    { name: 'shopping', write: true },
    { name: 'shopping' },
  ] satisfies Route[]) {
    const [path = '', search = ''] = routePath(route).split('?');
    expect(matchRoute(path, search === '' ? '' : `?${search}`)).toEqual(route);
  }
});

it('writes the address of every route so that it reads back the same', () => {
  const routes: Route[] = [
    { name: 'today' },
    { name: 'recipes' },
    { name: 'recipe-new' },
    { name: 'recipe-import' },
    { name: 'recipes-review' },
    { name: 'recipe', id },
    { name: 'recipe-edit', id },
    { name: 'pantry' },
    { name: 'pantry-new' },
    { name: 'pantry-stock-in' },
    { name: 'pantry-edit', id },
    { name: 'products' },
    { name: 'product-new' },
    { name: 'product', id },
    { name: 'product-edit', id },
    { name: 'stores' },
    { name: 'store-new' },
    { name: 'store-edit', id },
    { name: 'foods' },
    { name: 'food-new' },
    { name: 'shopping-basket' },
    { name: 'food', id: 'spargel' },
    { name: 'food-edit', id: 'spargel' },
    { name: 'household' },
    { name: 'household-new' },
    { name: 'household-item', id },
    { name: 'household-edit', id },
    { name: 'ai-settings' },
    { name: 'settings' },
    { name: 'settings-household' },
    { name: 'settings-data' },
    { name: 'settings-keys' },
    { name: 'settings-connections' },
    { name: 'settings-accounts' },
    { name: 'settings-me' },
    { name: 'settings-people' },
    { name: 'me' },
  ];
  for (const route of routes) expect(matchRoute(routePath(route))).toEqual(route);
  const [path = '', search = ''] = routePath({ name: 'plan', day: '2026-11-20' }).split('?');
  expect(matchRoute(path, `?${search}`)).toEqual({ name: 'plan', day: '2026-11-20' });
  expect(matchRoute(routePath({ name: 'plan' }))).toEqual({ name: 'plan' });
  const month: Route = { name: 'plan', view: 'month', month: '2026-12' };
  const [monthPath = '', monthSearch = ''] = routePath(month).split('?');
  expect(matchRoute(monthPath, `?${monthSearch}`)).toEqual(month);
});
