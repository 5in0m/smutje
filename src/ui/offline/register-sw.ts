// Registers the service worker and says when a new version waits; it takes over only after the tap on "Jetzt laden" (ADR-017).
// Only in the build: the dev server (`pnpm dev`) has no service worker.

/** The parts of the browser objects this file uses, so that tests can make them up. */
export interface WorkerLike {
  readonly state: string;
  postMessage(message: unknown): void;
  addEventListener(type: 'statechange', listener: () => void): void;
}
export interface RegistrationLike {
  readonly waiting: WorkerLike | null;
  readonly installing: WorkerLike | null;
  addEventListener(type: 'updatefound', listener: () => void): void;
}
export interface ContainerLike {
  readonly controller: unknown;
  addEventListener(type: 'controllerchange', listener: () => void): void;
}

export interface UpdateWatch {
  /** Sends the waiting worker the word to take over; the page reloads once it has. */
  activateUpdate(): void;
}

/** Calls `onReady` when a new version waits next to the running one; reloads only after `activateUpdate`. */
export function watchUpdates(deps: {
  container: ContainerLike;
  registration: RegistrationLike;
  onReady: () => void;
  reload: () => void;
}): UpdateWatch {
  const { container, registration } = deps;
  let tapped = false;
  // A page that started without a controller sees the first installation, not an update; this
  // holds for the whole session, because WebKit may install the first version twice (step O2).
  const controlledAtStart = container.controller !== null;

  if (registration.waiting !== null && controlledAtStart) deps.onReady();
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed' && controlledAtStart) deps.onReady();
    });
  });
  container.addEventListener('controllerchange', () => {
    if (tapped) deps.reload();
  });

  return {
    activateUpdate() {
      tapped = true;
      registration.waiting?.postMessage({ type: 'activate-update' });
    },
  };
}

/** Asks for a new version only while a worker runs the page and none is installing; else WebKit may install the same one again. */
export function canCheckForUpdate(
  container: ContainerLike,
  registration: RegistrationLike,
): boolean {
  return container.controller !== null && registration.installing === null;
}

/** Registers /sw.js in the build and checks for a new version at start and when the network returns. */
export async function registerServiceWorker(onReady: () => void): Promise<UpdateWatch | undefined> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return undefined;
  let registration: ServiceWorkerRegistration;
  try {
    registration = await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
      updateViaCache: 'none',
    });
  } catch {
    return undefined;
  }
  const update = (): void => {
    if (!canCheckForUpdate(navigator.serviceWorker, registration)) return;
    registration.update().catch(() => undefined);
  };
  update();
  window.addEventListener('online', update);
  return watchUpdates({
    container: navigator.serviceWorker,
    registration,
    onReady,
    reload: () => {
      window.location.reload();
    },
  });
}
