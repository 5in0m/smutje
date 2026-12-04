// Tests that the screen stays on while cooking, with a made-up `navigator.wakeLock` (P23).
import { describe, expect, it, vi } from 'vitest';
import { keepAwake } from './wake-lock.ts';

function fakeDocument(): {
  doc: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;
  show: (state: DocumentVisibilityState) => void;
  listeners: Set<() => void>;
} {
  const listeners = new Set<() => void>();
  const doc = {
    visibilityState: 'visible' as DocumentVisibilityState,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  };
  return {
    doc: doc as unknown as Pick<
      Document,
      'visibilityState' | 'addEventListener' | 'removeEventListener'
    >,
    show: (state) => {
      doc.visibilityState = state;
      for (const listener of listeners) listener();
    },
    listeners,
  };
}

function fakeWakeLock(): {
  nav: { wakeLock: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> } };
  request: ReturnType<typeof vi.fn>;
  release: ReturnType<typeof vi.fn>;
} {
  const release = vi.fn(() => Promise.resolve());
  const request = vi.fn(() => Promise.resolve({ release }));
  return { nav: { wakeLock: { request } }, request, release };
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('keepAwake', () => {
  it('asks once for the screen', async () => {
    const { nav, request } = fakeWakeLock();
    const { doc } = fakeDocument();
    keepAwake(nav, doc);
    await settle();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('screen');
  });

  it('asks again when the page becomes visible, not when it hides', async () => {
    const { nav, request } = fakeWakeLock();
    const { doc, show } = fakeDocument();
    keepAwake(nav, doc);
    show('hidden');
    show('visible');
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('releases and stops listening when done', async () => {
    const { nav, release } = fakeWakeLock();
    const { doc, listeners } = fakeDocument();
    const stop = keepAwake(nav, doc);
    await settle();
    stop();
    await settle();
    expect(release).toHaveBeenCalledTimes(1);
    expect(listeners.size).toBe(0);
  });

  it('releases a lock that arrives after the end', async () => {
    const { nav, release } = fakeWakeLock();
    const { doc } = fakeDocument();
    const stop = keepAwake(nav, doc);
    stop();
    await settle();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('does nothing without support and when refused', async () => {
    const { doc, listeners } = fakeDocument();
    expect(() => {
      keepAwake({}, doc)();
    }).not.toThrow();
    expect(listeners.size).toBe(0);
    const refused = { wakeLock: { request: () => Promise.reject(new Error('NotAllowedError')) } };
    const stop = keepAwake(refused, doc);
    await settle();
    stop();
  });
});
