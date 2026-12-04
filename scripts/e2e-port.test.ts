// Tests that the browser test port depends on the folder and stays in range (ADR-001).
import { describe, expect, it, vi } from 'vitest';
import { e2ePort, portOfPath } from './e2e-port.ts';

describe('e2ePort', () => {
  it('gives the same port for the same folder', () => {
    expect(e2ePort('/work/app-step-1', undefined)).toBe(e2ePort('/work/app-step-1', undefined));
  });

  it('stays within 4200..4999', () => {
    for (let step = 0; step < 200; step++) {
      const port = e2ePort(`/work/app-step-${String(step)}`, undefined);
      expect(port).toBeGreaterThanOrEqual(4200);
      expect(port).toBeLessThan(5000);
    }
  });

  it('separates sibling folders', () => {
    const ports = new Set(
      ['1', '2', '3', '4', '5', '6'].map((nr) => e2ePort(`/work/app-step-${nr}`, undefined)),
    );
    expect(ports.size).toBeGreaterThanOrEqual(5);
  });

  it('matches the formula in harness.conf and scripts/port.sh', () => {
    expect(portOfPath('/tmp/projekt')).toBe(4353);
  });

  it('can be overridden by the environment', () => {
    expect(e2ePort('/work/app', '4999')).toBe(4999);
    expect(e2ePort('/work/app', 'abc')).toBe(e2ePort('/work/app', undefined));
  });

  it('ignores APP_E2E_PORT unless it is passed in', () => {
    vi.stubEnv('APP_E2E_PORT', '4999');
    try {
      expect(e2ePort('/tmp/projekt', undefined)).toBe(4353);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
