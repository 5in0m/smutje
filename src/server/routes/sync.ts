// The snapshots of recipes, pantry, plan and shopping list for devices; needs a session (ARCHITECTURE.md §5, ADR-013, ADR-017).
import { shoppingPeople } from '../../app/shopping.ts';
import {
  pantrySnapshot,
  planSnapshot,
  recipeSnapshot,
  shoppingSnapshot,
} from '../../app/snapshot.ts';
import type { AccountStore, DocumentStore } from '../../domain/ports.ts';
import type { Route } from '../http/router.ts';

export function syncRoutes(options: {
  documents: DocumentStore;
  accounts?: AccountStore;
  today?: () => string;
}): Route[] {
  const { documents: store, accounts } = options;
  // Only `server` reads the clock; the plan snapshot starts 14 days before today (UTC, see data.ts).
  const today = options.today ?? (() => new Date().toISOString().slice(0, 10));
  return [
    {
      method: 'GET',
      pattern: '/api/sync/recipes',
      handler: (request) =>
        request.session === undefined
          ? { status: 401, body: { error: 'unauthorized' } }
          : { status: 200, body: recipeSnapshot(store) },
    },
    {
      method: 'GET',
      pattern: '/api/sync/pantry',
      handler: (request) =>
        request.session === undefined
          ? { status: 401, body: { error: 'unauthorized' } }
          : { status: 200, body: pantrySnapshot(store, today()) },
    },
    {
      method: 'GET',
      pattern: '/api/sync/plan',
      handler: (request) =>
        request.session === undefined
          ? { status: 401, body: { error: 'unauthorized' } }
          : { status: 200, body: planSnapshot(store, today()) },
    },
    {
      method: 'GET',
      pattern: '/api/sync/shopping',
      handler: (request) =>
        request.session === undefined
          ? { status: 401, body: { error: 'unauthorized' } }
          : {
              status: 200,
              body: shoppingSnapshot(
                store,
                accounts === undefined ? [] : shoppingPeople(store, accounts),
                today(),
              ),
            },
    },
  ];
}
