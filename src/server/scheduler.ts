// Runs background jobs one after another on a one-minute tick: due jobs in turn, never two at once, a manual run at most once a minute; a failure is logged with job and code only, never with content or address (T5, P13).
export interface Job {
  name: string;
  intervalMs: number;
  firstDelayMs: number;
  run: () => Promise<void>;
}

/** A manual run is refused for this long after the job last started. */
export const RUN_NOW_GAP_MS = 60_000;

/** A short code for the log: the `code` of a Node error, else the class name; never the message. */
export function errorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(code)) return code;
    const name = (error as { name?: unknown }).name;
    if (typeof name === 'string' && /^[A-Za-z]{1,40}$/.test(name)) return name;
  }
  return 'unknown';
}

export function createScheduler(opts: { nowMs: () => number; log: (line: string) => void }): {
  add(job: Job): void;
  tick(): Promise<void>;
  runNow(name: string): Promise<'ok' | 'busy' | 'too-soon'>;
} {
  const jobs: { job: Job; dueAt: number; lastStart?: number }[] = [];
  let running: string | undefined;

  async function runOne(entry: (typeof jobs)[number]): Promise<void> {
    running = entry.job.name;
    const started = opts.nowMs();
    entry.lastStart = started;
    entry.dueAt = started + entry.job.intervalMs;
    try {
      await entry.job.run();
    } catch (error) {
      opts.log(`job ${entry.job.name} failed ${errorCode(error)}`);
    } finally {
      running = undefined;
    }
  }

  return {
    add(job) {
      jobs.push({ job, dueAt: opts.nowMs() + job.firstDelayMs });
    },
    async tick() {
      if (running !== undefined) return;
      for (const entry of jobs) {
        if (opts.nowMs() >= entry.dueAt) await runOne(entry);
      }
    },
    async runNow(name) {
      const entry = jobs.find((j) => j.job.name === name);
      if (entry === undefined) throw new Error(`unknown job ${name}`);
      if (running !== undefined) return 'busy';
      if (entry.lastStart !== undefined && opts.nowMs() - entry.lastStart < RUN_NOW_GAP_MS) {
        return 'too-soon';
      }
      await runOne(entry);
      return 'ok';
    },
  };
}
