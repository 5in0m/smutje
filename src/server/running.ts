// The file `smutje.running` in the data folder shows commands like rotate-key that the server is up, even from a second container (ADR-033).
import { rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const RUNNING_FILE = 'smutje.running';
export const RUNNING_FRESH_MS = 180_000;
const REFRESH_MS = 60_000;

/** Writes `<dataDir>/smutje.running` now and every 60 s (timer unref'd); stop() removes it. */
export function startRunningMarker(dataDir: string): { stop(): void } {
  const file = path.join(dataDir, RUNNING_FILE);
  const touch = () => {
    try {
      writeFileSync(file, new Date().toISOString());
    } catch (error) {
      console.error(error);
    }
  };
  touch();
  const timer = setInterval(touch, REFRESH_MS);
  timer.unref();
  return {
    stop() {
      clearInterval(timer);
      rmSync(file, { force: true });
    },
  };
}

/** True when the file exists and was written less than RUNNING_FRESH_MS before nowMs. */
export function isServerRunning(dataDir: string, nowMs: number): boolean {
  const stat = statSync(path.join(dataDir, RUNNING_FILE), { throwIfNoEntry: false });
  return stat !== undefined && nowMs - stat.mtimeMs < RUNNING_FRESH_MS;
}
