// Sends the unsent status events of the shopping list on a tap, in packets of 200; only confirmed events leave the device (ADR-013, ADR-017).
import type { DeviceEvent, EventRejection, EventResult } from '../../domain/contract/shopping.ts';
import type { SyncArea } from '../../domain/offline/news.ts';
import type { ApiResult } from '../api/client.ts';
import type { LocalStore } from '../local/store.ts';
import { pendingEventsOf } from './shopping-local.ts';
import type { PullResult } from './sync.ts';

/** The server takes at most this many events per request (`sendEventsRequest`). */
export const SEND_PACKET = 200;

/** Refusals that never resolve: the line or the list is gone, so the device drops the event (X14). */
const GONE: ReadonlySet<EventRejection | undefined> = new Set<EventRejection>([
  'unknown-list',
  'unknown-line',
]);

export interface SendDeps {
  store: LocalStore;
  post: (body: {
    events: DeviceEvent[];
  }) => Promise<ApiResult<{ results: EventResult[]; tx: number | null }>>;
  /** Accepted and duplicate events of one packet, with its transaction (`null`: nothing written). */
  onConfirmed: (events: DeviceEvent[], tx: number | null) => Promise<void>;
  pull: (area: SyncArea) => Promise<PullResult>;
}

export interface Rejected {
  eventId: string;
  reason: EventRejection | undefined;
}

export type SendResult =
  | { ok: true; sent: number; rejected: Rejected[]; dropped: DeviceEvent[] }
  | {
      ok: false;
      reason: 'network' | 'unauthorized' | 'outdated';
      sent: number;
      rejected: Rejected[];
      dropped: DeviceEvent[];
    };

/**
 * Sends every unsent event, oldest first, packet after packet. Confirmed events (`accepted`,
 * `duplicate`) leave `pending`; events whose line or list is gone (`unknown-line`, `unknown-list`)
 * leave it too and are reported as `dropped`; other rejected ones stay and are reported. A failed packet stops the
 * rest, which stays on the device. After any answer the device pulls `shopping` and `pantry`.
 */
export async function sendPending(deps: SendDeps): Promise<SendResult> {
  const pending = await deps.store.listPending();
  const events = pendingEventsOf(pending);
  let sent = 0;
  const rejected: Rejected[] = [];
  const dropped: DeviceEvent[] = [];
  let failure: Exclude<SendResult, { ok: true }>['reason'] | undefined;
  for (let start = 0; start < events.length; start += SEND_PACKET) {
    const packet = events.slice(start, start + SEND_PACKET);
    const answer = await deps.post({ events: packet });
    if (!answer.ok) {
      failure =
        answer.status === 401
          ? 'unauthorized'
          : answer.error === 'bad-response'
            ? 'outdated'
            : 'network';
      break;
    }
    const confirmed = new Set<string>();
    const gone = new Set<string>();
    for (const result of answer.value.results) {
      if (result.result !== 'rejected') confirmed.add(result.eventId);
      else if (GONE.has(result.reason)) gone.add(result.eventId);
      else rejected.push({ eventId: result.eventId, reason: result.reason });
    }
    const done = packet.filter((event) => confirmed.has(event.id));
    const lost = packet.filter((event) => gone.has(event.id));
    await deps.onConfirmed(done, answer.value.tx);
    await deps.store.removePending([...done, ...lost].map((event) => event.id));
    sent += done.length;
    dropped.push(...lost);
  }
  const answered = failure === undefined || sent > 0 || rejected.length > 0 || dropped.length > 0;
  if (answered && events.length > 0 && failure !== 'unauthorized') {
    if ((await deps.pull('shopping')).ok) await deps.pull('pantry');
  }
  return failure === undefined
    ? { ok: true, sent, rejected, dropped }
    : { ok: false, reason: failure, sent, rejected, dropped };
}
