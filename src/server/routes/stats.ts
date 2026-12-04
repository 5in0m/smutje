// The evaluation over HTTP: purchases of a time range for the charts on the device; needs a session (ADR-007, ADR-035).
import { listPurchases } from '../../app/purchases.ts';
import { localDateSchema } from '../../domain/model/schema.ts';
import type { DocumentStore } from '../../domain/ports.ts';
import type { Route } from '../http/router.ts';

const unauthorized = { status: 401, body: { error: 'unauthorized' } };

export function statsRoutes(options: { documents: DocumentStore }): Route[] {
  const { documents: store } = options;
  return [
    {
      method: 'GET',
      pattern: '/api/stats/purchases',
      handler: (request) => {
        if (request.session === undefined) return unauthorized;
        const from = localDateSchema.safeParse(request.query.get('from'));
        const to = localDateSchema.safeParse(request.query.get('to'));
        if (!from.success || !to.success || from.data > to.data) {
          return { status: 400, body: { error: 'range' } };
        }
        return { status: 200, body: listPurchases(store, { from: from.data, to: to.data }) };
      },
    },
  ];
}
