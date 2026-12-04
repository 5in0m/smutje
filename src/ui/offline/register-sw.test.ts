// Tests when the note about a new version appears and that only the tap reloads the page (ADR-017).
import { describe, expect, it } from 'vitest';
import {
  canCheckForUpdate,
  watchUpdates,
  type ContainerLike,
  type RegistrationLike,
  type WorkerLike,
} from './register-sw.ts';

function fakeWorker(state: string) {
  const messages: unknown[] = [];
  const listeners: (() => void)[] = [];
  const worker = {
    state,
    postMessage: (message: unknown) => messages.push(message),
    addEventListener: (_type: 'statechange', listener: () => void) => listeners.push(listener),
  } satisfies WorkerLike;
  return {
    worker,
    messages,
    become(next: string) {
      worker.state = next;
      for (const listener of listeners) listener();
    },
  };
}

function setup(options: { controller: boolean; waiting?: WorkerLike }) {
  let updateFound: (() => void) | undefined;
  let controllerChange: (() => void) | undefined;
  const registration: {
    waiting: WorkerLike | null;
    installing: WorkerLike | null;
  } & RegistrationLike = {
    waiting: options.waiting ?? null,
    installing: null,
    addEventListener: (_type, listener) => (updateFound = listener),
  };
  const container: { controller: unknown } & ContainerLike = {
    controller: options.controller ? {} : null,
    addEventListener: (_type, listener) => (controllerChange = listener),
  };
  let ready = 0;
  let reloads = 0;
  const watch = watchUpdates({
    container,
    registration,
    onReady: () => (ready += 1),
    reload: () => (reloads += 1),
  });
  return {
    watch,
    registration,
    ready: () => ready,
    reloads: () => reloads,
    install(worker: WorkerLike) {
      registration.installing = worker;
      updateFound?.();
    },
    takeOver: () => {
      container.controller = {};
      controllerChange?.();
    },
  };
}

describe('watchUpdates', () => {
  it('shows the note when a new worker waits next to a running one', () => {
    expect(setup({ controller: true, waiting: fakeWorker('installed').worker }).ready()).toBe(1);
  });

  it('shows no note at the first installation, without a running worker', () => {
    const run = setup({ controller: false });
    const next = fakeWorker('installing');
    run.install(next.worker);
    next.become('installed');
    expect(run.ready()).toBe(0);
  });

  it('shows the note when a new worker finishes installing', () => {
    const run = setup({ controller: true });
    const next = fakeWorker('installing');
    run.install(next.worker);
    expect(run.ready()).toBe(0);
    next.become('installed');
    expect(run.ready()).toBe(1);
  });

  it('sends the waiting worker the word to take over on the tap', () => {
    const waiting = fakeWorker('installed');
    const run = setup({ controller: true, waiting: waiting.worker });
    expect(waiting.messages).toEqual([]);
    run.watch.activateUpdate();
    expect(waiting.messages).toEqual([{ type: 'activate-update' }]);
  });

  it('reloads on a new controller only after the tap', () => {
    const run = setup({ controller: true, waiting: fakeWorker('installed').worker });
    run.takeOver();
    expect(run.reloads()).toBe(0);
    run.watch.activateUpdate();
    run.takeOver();
    expect(run.reloads()).toBe(1);
  });

  it('shows no note for a worker that comes in a session that started without one', () => {
    // WebKit can install the first version twice; the second one waits once the first has taken over.
    const run = setup({ controller: false });
    const first = fakeWorker('installing');
    run.install(first.worker);
    first.become('installed');
    run.takeOver();
    const second = fakeWorker('installing');
    run.install(second.worker);
    run.registration.waiting = second.worker;
    second.become('installed');
    expect(run.ready()).toBe(0);
  });
});

describe('canCheckForUpdate', () => {
  const registration = (installing: WorkerLike | null): RegistrationLike => ({
    waiting: null,
    installing,
    addEventListener: () => undefined,
  });
  const container = (controller: unknown): ContainerLike => ({
    controller,
    addEventListener: () => undefined,
  });

  it('asks only when a worker runs the page and none is installing', () => {
    expect(canCheckForUpdate(container({}), registration(null))).toBe(true);
    expect(canCheckForUpdate(container(null), registration(null))).toBe(false);
    expect(canCheckForUpdate(container({}), registration(fakeWorker('installing').worker))).toBe(
      false,
    );
  });
});
