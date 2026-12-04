// When the data kept on a device is locked: no contact with the server for 14 days (ADR-017).
export const DEVICE_DATA_DAYS = 14;

const DAY_MS = 24 * 60 * 60 * 1000;

/** True when the device had no contact with the server for DEVICE_DATA_DAYS days or more. */
export function deviceDataLocked(lastContactIso: string, nowIso: string): boolean {
  const last = Date.parse(lastContactIso);
  const now = Date.parse(nowIso);
  if (Number.isNaN(last) || Number.isNaN(now)) return true;
  return now - last >= DEVICE_DATA_DAYS * DAY_MS;
}
