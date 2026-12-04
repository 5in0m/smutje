// Tests for the time finder and the countdown of the cook mode (J3).
import { describe, expect, it } from 'vitest';
import {
  findDurations,
  formatRemaining,
  remaining,
  splitStep,
  withTimer,
  MAX_TIMERS,
} from './cook-timers.ts';

const seconds = (step: string) => findDurations(step).map((d) => d.seconds);

describe('findDurations', () => {
  it('finds minutes with their text', () => {
    const [found] = findDurations('10 Minuten köcheln lassen.');
    expect(found).toEqual({ start: 0, end: 10, seconds: 600, text: '10 Minuten' });
  });
  it('takes the upper bound of a range', () => {
    expect(seconds('5–7 Min. backen')).toEqual([420]);
    expect(seconds('5 bis 7 Minuten backen')).toEqual([420]);
    expect(seconds('5-7 Min backen')).toEqual([420]);
  });
  it('knows hours, seconds, halves and decimals', () => {
    expect(seconds('1 Std. ruhen')).toEqual([3600]);
    expect(seconds('1 ½ Stunden schmoren')).toEqual([5400]);
    expect(seconds('½ Stunde')).toEqual([1800]);
    expect(seconds('1,5 Std.')).toEqual([5400]);
    expect(seconds('30 Sek. anbraten')).toEqual([30]);
    expect(seconds('45 Sekunden')).toEqual([45]);
  });
  it('finds nothing in temperatures, plain numbers or other words', () => {
    expect(seconds('bei 180 Grad backen')).toEqual([]);
    expect(seconds('2 Minutenreis kochen')).toEqual([]);
    expect(seconds('3 Mineralwasser dazu')).toEqual([]);
    expect(seconds('0 Min.')).toEqual([]);
  });
  it('finds several, at most five', () => {
    expect(seconds('2 Min. rühren, dann 3 Min. ruhen, dann 1 Std. warten')).toEqual([
      120, 180, 3600,
    ]);
    const many = Array.from({ length: 8 }, () => '1 Min.').join(' ');
    expect(findDurations(many)).toHaveLength(MAX_TIMERS);
  });
});

describe('splitStep', () => {
  it('puts the step together again', () => {
    const step = 'Erst 2 Min. rühren, dann 10 Minuten köcheln.';
    const parts = splitStep(step);
    expect(parts.map((p) => (typeof p === 'string' ? p : p.text)).join('')).toBe(step);
    expect(parts.filter((p) => typeof p !== 'string')).toHaveLength(2);
  });
  it('keeps a step without times whole', () => {
    expect(splitStep('Butter schmelzen.')).toEqual(['Butter schmelzen.']);
  });
});

describe('remaining and formatRemaining', () => {
  const timer = { label: '10 Minuten', endsAt: '2026-12-02T12:10:00.000Z' };
  it('counts down from a fixed clock and never goes below 0', () => {
    expect(remaining(timer, new Date('2026-12-02T12:00:00.000Z'))).toBe(600);
    expect(remaining(timer, new Date('2026-12-02T12:00:00.500Z'))).toBe(600);
    expect(remaining(timer, new Date('2026-12-02T12:09:59.000Z'))).toBe(1);
    expect(remaining(timer, new Date('2026-12-02T12:10:00.000Z'))).toBe(0);
    expect(remaining(timer, new Date('2026-12-02T13:00:00.000Z'))).toBe(0);
  });
  it('formats', () => {
    expect(formatRemaining(598)).toBe('9:58');
    expect(formatRemaining(0)).toBe('0:00');
    expect(formatRemaining(3723)).toBe('1:02:03');
    expect(formatRemaining(-4)).toBe('0:00');
  });
});

describe('withTimer', () => {
  const now = new Date('2026-12-02T12:00:00.000Z');
  it('adds a timer ending after the seconds', () => {
    expect(withTimer(undefined, '1 Min.', 60, now)).toEqual([
      { label: '1 Min.', endsAt: '2026-12-02T12:01:00.000Z' },
    ]);
  });
  it('keeps at most five, the oldest falls away', () => {
    let timers = withTimer(undefined, 'a', 1, now);
    for (const label of ['b', 'c', 'd', 'e', 'f']) timers = withTimer(timers, label, 1, now);
    expect(timers.map((t) => t.label)).toEqual(['b', 'c', 'd', 'e', 'f']);
  });
});
