// Every recipe as one file in the exchange format, for every account; persons and accounts are not in it (ADR-010, ADR-032).
import { readAllRecipes } from '../../app/recipes.ts';
import { toExchange } from '../../domain/model/exchange.ts';
import type { DocumentStore } from '../../domain/ports.ts';
import type { Route } from '../http/router.ts';

/** The exchange format takes at most this many recipes (`recipeExchangeSchema`). */
export const MAX_EXPORT_RECIPES = 5000;

export function exportRoutes(options: { documents: DocumentStore; today: () => string }): Route[] {
  const { documents: store, today } = options;
  return [
    {
      method: 'GET',
      pattern: '/api/export/recipes',
      handler: (request) => {
        if (request.session === undefined) {
          return { status: 401, body: { error: 'unauthorized' } };
        }
        const recipes = readAllRecipes(store).recipes.map(({ recipe }) => recipe);
        if (recipes.length > MAX_EXPORT_RECIPES) {
          return { status: 422, body: { findings: [{ code: 'too-many' }] } };
        }
        return {
          status: 200,
          body: toExchange(recipes),
          headers: {
            'Content-Disposition': `attachment; filename="smutje-rezepte-${today()}.json"`,
          },
        };
      },
    },
  ];
}
