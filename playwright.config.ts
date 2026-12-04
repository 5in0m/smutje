// Browser test configuration: browser matrix against the real Node server, port from the folder path, few workers (ADR-001, ADR-003).
// The project `setup` creates the test account first; every browser project depends on it (ADR-004).
// The projects `offline-*` run the tests without network last (ADR-017).
import { defineConfig, devices } from '@playwright/test';
import { e2ePort } from './scripts/e2e-port.ts';

const port = e2ePort(import.meta.dirname, process.env.APP_E2E_PORT);
const origin = `http://127.0.0.1:${String(port)}`;

const matrix = [
  { name: 'chrome', use: { ...devices['Desktop Chrome'] } },
  { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
  { name: 'safari', use: { ...devices['Desktop Safari'] } },
  { name: 'tablet', use: { ...devices['iPad (gen 7)'] } },
  { name: 'phone-safari', use: { ...devices['iPhone 13'] } },
  { name: 'phone-chrome', use: { ...devices['Pixel 7'] } },
];

// `APP_E2E_BROWSERS=chrome,phone-safari pnpm test:e2e` runs part of the matrix while working on a step.
const wanted = process.env.APP_E2E_BROWSERS?.split(',').map((name) => name.trim());
const chosen = wanted ? matrix.filter((project) => wanted.includes(project.name)) : matrix;
// Runs always, even when APP_E2E_BROWSERS filters the matrix.
const setup = {
  name: 'setup',
  testMatch: /setup\.setup\.ts/,
  use: { ...devices['Desktop Chrome'] },
};
const OFFLINE_SPEC = /(offline|settings-reset)\.spec\.ts/;
// The tests without network count recipes (and „Vorrat auf null“ empties the pantry) and news on the shared server. They run after all other
// projects and one after the other, so that no other test writes meanwhile (ADR-017).
// Playwright supports service workers only in Chromium, hence only the two Chrome projects.
const offlineProjects = chosen
  .filter((project) => project.name === 'chrome' || project.name === 'phone-chrome')
  .map((project, index, all) => ({
    ...project,
    name: `offline-${project.name}`,
    testMatch: OFFLINE_SPEC,
    dependencies: [
      ...chosen.map((other) => other.name),
      ...all.slice(0, index).map((before) => `offline-${before.name}`),
    ],
  }));
const projects = [
  setup,
  ...chosen.map((project) => ({ ...project, testIgnore: OFFLINE_SPEC, dependencies: ['setup'] })),
  ...offlineProjects,
];

export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: true,
  retries: 0,
  fullyParallel: true,
  workers: Number(process.env.APP_E2E_WORKERS ?? 2),
  reporter: 'list',
  use: {
    baseURL: origin,
    contextOptions: { reducedMotion: 'reduce' },
  },
  projects,
  webServer: {
    command: `pnpm build && node scripts/e2e-server.ts ${String(port)}`,
    url: `${origin}/api/health`,
    reuseExistingServer: false,
  },
});
