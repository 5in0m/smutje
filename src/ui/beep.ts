// Three short tones for the end of a cook timer, made by an oscillator: no file, no network (J3).

/** The slice of `AudioContext` that `beep` needs; a test passes a stand-in. */
export interface BeepContext {
  readonly currentTime: number;
  readonly destination: unknown;
  createOscillator(): {
    frequency: { value: number };
    connect(destination: unknown): void;
    start(when: number): void;
    stop(when: number): void;
  };
}

/** Three tones of 880 Hz, 150 ms each, 250 ms apart. */
export function beep(ctx: BeepContext): void {
  for (let n = 0; n < 3; n++) {
    const oscillator = ctx.createOscillator();
    oscillator.frequency.value = 880;
    oscillator.connect(ctx.destination);
    const at = ctx.currentTime + n * 0.25;
    oscillator.start(at);
    oscillator.stop(at + 0.15);
  }
}
