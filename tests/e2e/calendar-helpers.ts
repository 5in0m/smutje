// Test helper of the server for the changes from the calendar: records a waiting change straight in the data of the test server, like `addMember` uses the server command; never Google (T6, ADR-040).
import { randomUUID } from 'node:crypto';
import { recordChanges } from '../../src/app/calendar-changes.ts';
import type { EventShape } from '../../src/domain/calendar/sync.ts';
import { openAppData } from '../../src/server/data.ts';
import { parseDataKey } from '../../src/storage/crypto/data-cipher.ts';

/** A plan entry was moved in the calendar „Smutje“ at Google. */
export function recordCalendarMove(entryId: string, before: EventShape, after: EventShape): void {
  const key = parseDataKey('A'.repeat(43));
  if (key === undefined) throw new Error('bad test key');
  const data = openAppData({ dataDir: '.data-e2e', dataKey: key }, { hasherCost: 1024 });
  try {
    const result = recordChanges(
      data.documents,
      { by: 'e2e', now: new Date().toISOString(), newId: randomUUID },
      'google',
      [{ key: `meal-${entryId}`, kind: 'move', remoteId: `r-${entryId}`, before, after }],
    );
    if (!result.ok) throw new Error('change not recorded');
  } finally {
    data.db.close();
  }
}
