// Test for the end tone of the cook timers (J3).
import { expect, it } from 'vitest';
import { beep } from './beep.ts';

it('plays three tones of 880 Hz of 150 ms', () => {
  const played: { hz: number; start: number; stop: number }[] = [];
  beep({
    currentTime: 10,
    destination: {},
    createOscillator: () => {
      const tone = { hz: 0, start: 0, stop: 0 };
      played.push(tone);
      return {
        frequency: {
          set value(v: number) {
            tone.hz = v;
          },
        },
        connect: () => undefined,
        start: (when: number) => (tone.start = when),
        stop: (when: number) => (tone.stop = when),
      };
    },
  });
  expect(played.map((t) => t.hz)).toEqual([880, 880, 880]);
  expect(played.map((t) => t.start)).toEqual([10, 10.25, 10.5]);
  expect(played.map((t) => Math.round((t.stop - t.start) * 1000))).toEqual([150, 150, 150]);
});
