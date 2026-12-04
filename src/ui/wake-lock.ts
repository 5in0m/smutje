// Keeps the screen on while cooking with the Screen Wake Lock API; the browser drops it when the page is hidden (P23).

export interface WakeLockNavigator {
  wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> };
}

/** Keeps the screen on while cooking; asks again when the page comes back; silent without support (P23). */
export function keepAwake(
  nav: WakeLockNavigator,
  doc: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>,
): () => void {
  const wakeLock = nav.wakeLock;
  if (wakeLock === undefined) return () => undefined;
  let sentinel: { release(): Promise<void> } | undefined;
  let stopped = false;
  const request = (): void => {
    wakeLock.request('screen').then(
      (next) => {
        if (stopped) void next.release().catch(() => undefined);
        else sentinel = next;
      },
      // Refused (low battery, not visible): the screen may go off, cooking goes on.
      () => undefined,
    );
  };
  const onVisible = (): void => {
    if (doc.visibilityState === 'visible') request();
  };
  doc.addEventListener('visibilitychange', onVisible);
  request();
  return () => {
    stopped = true;
    doc.removeEventListener('visibilitychange', onVisible);
    void sentinel?.release().catch(() => undefined);
    sentinel = undefined;
  };
}
