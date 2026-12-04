// Tests the scheduler with a clock as parameter: first delay, one job at a time, manual runs at most once a minute, failures logged without their message (T5).
import { describe, expect, it } from 'vitest';
import { createScheduler, type Job } from './scheduler.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

function setup() {
  let now = 0;
  const lines: string[] = [];
  const scheduler = createScheduler({ nowMs: () => now, log: (line) => lines.push(line) });
  return {
    scheduler,
    lines,
    at: (ms: number) => {
      now = ms;
    },
  };
}

/** A job that waits until `release` is called. */
function held(name: string, runs: string[]): { job: Job; release: () => void } {
  let release = (): void => undefined;
  const job: Job = {
    name,
    intervalMs: DAY,
    firstDelayMs: 0,
    run: () =>
      new Promise<void>((resolve) => {
        runs.push(name);
        release = resolve;
      }),
  };
  return {
    job,
    release: () => {
      release();
    },
  };
}

describe('createScheduler', () => {
  it('runs a daily job 5 minutes after the start, not after 4, then a day later', async () => {
    const { scheduler, at } = setup();
    let runs = 0;
    scheduler.add({
      name: 'occasion-feed',
      intervalMs: DAY,
      firstDelayMs: 5 * MINUTE,
      run: () => {
        runs += 1;
        return Promise.resolve();
      },
    });
    at(4 * MINUTE);
    await scheduler.tick();
    expect(runs).toBe(0);
    at(5 * MINUTE);
    await scheduler.tick();
    expect(runs).toBe(1);
    at(6 * MINUTE);
    await scheduler.tick();
    expect(runs).toBe(1);
    at(5 * MINUTE + DAY);
    await scheduler.tick();
    expect(runs).toBe(2);
  });

  it('lets a second job wait while the first runs', async () => {
    const { scheduler } = setup();
    const runs: string[] = [];
    const first = held('a', runs);
    const second = held('b', runs);
    scheduler.add(first.job);
    scheduler.add(second.job);
    const tick = scheduler.tick();
    await Promise.resolve();
    expect(runs).toEqual(['a']);
    await scheduler.tick(); // a tick while one runs does nothing
    expect(await scheduler.runNow('b')).toBe('busy');
    expect(runs).toEqual(['a']);
    first.release();
    await new Promise((resolve) => setImmediate(resolve));
    expect(runs).toEqual(['a', 'b']);
    second.release();
    await tick;
  });

  it('refuses a second manual run within a minute', async () => {
    const { scheduler, at } = setup();
    scheduler.add({ name: 'x', intervalMs: DAY, firstDelayMs: DAY, run: () => Promise.resolve() });
    expect(await scheduler.runNow('x')).toBe('ok');
    at(30_000);
    expect(await scheduler.runNow('x')).toBe('too-soon');
    at(MINUTE);
    expect(await scheduler.runNow('x')).toBe('ok');
  });

  it('logs a failure with job and code, never the message', async () => {
    const { scheduler, lines } = setup();
    scheduler.add({
      name: 'occasion-feed',
      intervalMs: DAY,
      firstDelayMs: 0,
      run: () =>
        Promise.reject(
          Object.assign(new Error('https://kalender.example.invalid/geheim nicht erreichbar'), {
            code: 'ECONNRESET',
          }),
        ),
    });
    await scheduler.tick();
    expect(lines).toEqual(['job occasion-feed failed ECONNRESET']);
    expect(lines.join()).not.toContain('geheim');
  });
});
