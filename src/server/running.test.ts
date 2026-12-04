// Tests the marker file that shows a running server (ADR-033).
import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { isServerRunning, RUNNING_FILE, startRunningMarker } from './running.ts';

const NOW_MS = Date.parse('2026-11-22T12:00:00.000Z');
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'smutje-running-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

it('counts a file written 179 s ago as running and 181 s ago as not', () => {
  const marker = startRunningMarker(dir);
  const file = path.join(dir, RUNNING_FILE);
  expect(Number.isNaN(Date.parse(readFileSync(file, 'utf8')))).toBe(false);
  utimesSync(file, (NOW_MS - 179_000) / 1000, (NOW_MS - 179_000) / 1000);
  expect(isServerRunning(dir, NOW_MS)).toBe(true);
  utimesSync(file, (NOW_MS - 181_000) / 1000, (NOW_MS - 181_000) / 1000);
  expect(isServerRunning(dir, NOW_MS)).toBe(false);
  marker.stop();
});

it('is not running without the file', () => {
  expect(isServerRunning(dir, NOW_MS)).toBe(false);
  expect(isServerRunning(path.join(dir, 'fehlt'), NOW_MS)).toBe(false);
});

it('stop() removes the file', () => {
  const marker = startRunningMarker(dir);
  expect(existsSync(path.join(dir, RUNNING_FILE))).toBe(true);
  marker.stop();
  expect(existsSync(path.join(dir, RUNNING_FILE))).toBe(false);
  marker.stop();
});
