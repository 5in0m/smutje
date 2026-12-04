// Tests the lock of device data after 14 days without contact (ADR-017).
import { describe, expect, it } from 'vitest';
import { deviceDataLocked } from './expiry.ts';

const contact = '2026-11-01T10:00:00.000Z';

describe('deviceDataLocked', () => {
  it.each([
    ['one millisecond before 14 days', '2026-11-15T09:59:59.999Z', false],
    ['exactly 14 days', '2026-11-15T10:00:00.000Z', true],
    ['contact in the future (wrong clock)', '2026-10-31T10:00:00.000Z', false],
  ])('%s', (_name, now, locked) => {
    expect(deviceDataLocked(contact, now)).toBe(locked);
  });

  it('treats an unreadable contact as locked', () => {
    expect(deviceDataLocked('kaputt', '2026-11-02T10:00:00.000Z')).toBe(true);
  });
});
