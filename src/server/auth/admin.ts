// Only an admin signed in with the session cookie passes; an API key never does, whatever its account (ADR-032).
import type { ApiRequest, ApiResponse } from '../http/router.ts';

/** `undefined` to go on, otherwise the answer 403. */
export function requireAdmin(request: ApiRequest): ApiResponse | undefined {
  const { session } = request;
  if (session?.role === 'admin' && session.via === 'cookie') return undefined;
  return { status: 403, body: { error: 'forbidden' } };
}
