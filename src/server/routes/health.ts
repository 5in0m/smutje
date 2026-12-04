// Health check for the container and the browser tests: GET /api/health (ARCHITECTURE.md §10).
import type { Route } from '../http/router.ts';

export const healthRoutes: readonly Route[] = [
  { method: 'GET', pattern: '/api/health', handler: () => ({ status: 200, body: { ok: true } }) },
];
