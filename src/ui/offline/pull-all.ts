// "Alles abgleichen" in one place: send what waits, then pull every area in turn and stop at the first failure; texts for a failure (ADR-017, ADR-028, step U15).
import type { SyncArea } from '../../domain/offline/news.ts';
import { de, fill } from '../i18n/de.ts';
import type { PullResult } from './sync.ts';

export type PullFailure = Exclude<PullResult, { ok: true }>;
export type PullAllResult = { ok: true } | PullFailure | { ok: false; reason: 'send' };

export async function pullAll(
  areas: readonly SyncArea[],
  onPull: (area: SyncArea) => Promise<PullResult>,
  send?: () => Promise<boolean>,
): Promise<PullAllResult> {
  if (send !== undefined && !(await send())) return { ok: false, reason: 'send' };
  for (const area of areas) {
    const result = await onPull(area);
    if (!result.ok) return result;
  }
  return { ok: true };
}

const failures: Record<PullFailure['reason'], string> = {
  network: de.sync.failedNetwork,
  timeout: de.sync.failedTimeout,
  outdated: de.sync.failedOutdated,
  forbidden: de.sync.failedForbidden,
  server: de.sync.failedServer,
  unexpected: de.sync.failedUnexpected,
  // The app shows the login instead.
  unauthorized: '',
};

export function pullFailureText(result: PullFailure): string {
  return 'status' in result
    ? fill(failures[result.reason], { status: result.status })
    : failures[result.reason];
}
