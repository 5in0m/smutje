// Finds times in a cooking step („10 Min.“, „5–7 Minuten“, „1 ½ Stunden“) and counts a timer down; pure, the clock is a parameter (J3).

export interface Duration {
  start: number;
  end: number;
  seconds: number;
  text: string;
}

export interface Timer {
  label: string;
  /** ISO time at which the timer ends. */
  endsAt: string;
}

/** How many timers run at once. */
export const MAX_TIMERS = 5;

const NUMBER = String.raw`(?:\d+(?:[.,]\d+)?(?:\s?½)?|½)`;
const UNIT = String.raw`(?:Sekunden|Sekunde|Sek\.?|Minuten|Minute|Min\.?|Stunden|Stunde|Std\.?)(?![\p{L}])`;
const PATTERN = new RegExp(
  String.raw`(?<![\d.,])(${NUMBER})(?:\s*(?:bis|[–-])\s*(${NUMBER}))?\s*(${UNIT})`,
  'gu',
);

function valueOf(raw: string): number {
  const half = raw.includes('½');
  const digits = raw.replace('½', '').trim().replace(',', '.');
  const base = digits === '' ? 0 : Number(digits);
  return half ? base + 0.5 : base;
}

function factorOf(unit: string): number {
  if (unit.startsWith('Sek')) return 1;
  if (unit.startsWith('Min')) return 60;
  return 3600;
}

/** Times in a step: the upper bound of a range; German only; at most `MAX_TIMERS`. */
export function findDurations(step: string): Duration[] {
  const found: Duration[] = [];
  for (const match of step.matchAll(PATTERN)) {
    const [text, first, second, unit] = match;
    if (first === undefined || unit === undefined) continue;
    const seconds = Math.round(valueOf(second ?? first) * factorOf(unit));
    if (seconds <= 0) continue;
    found.push({ start: match.index, end: match.index + text.length, seconds, text });
    if (found.length === MAX_TIMERS) break;
  }
  return found;
}

/** The text of a step cut into plain parts and times; the parts put together give the step again. */
export function splitStep(step: string): (string | Duration)[] {
  const parts: (string | Duration)[] = [];
  let at = 0;
  for (const duration of findDurations(step)) {
    if (duration.start > at) parts.push(step.slice(at, duration.start));
    parts.push(duration);
    at = duration.end;
  }
  if (at < step.length) parts.push(step.slice(at));
  return parts;
}

/** Whole seconds left, rounded up, never below 0. */
export function remaining(timer: Timer, now: Date): number {
  const left = (new Date(timer.endsAt).getTime() - now.getTime()) / 1000;
  return Math.max(0, Math.ceil(left));
}

/** „9:58“, „0:00“, „1:02:03“. */
export function formatRemaining(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${String(h)}:${String(m).padStart(2, '0')}:${ss}` : `${String(m)}:${ss}`;
}

/** Starts a timer at `now`; the newest comes last; the oldest falls away beyond `MAX_TIMERS`. */
export function withTimer(
  timers: readonly Timer[] | undefined,
  label: string,
  seconds: number,
  now: Date,
): Timer[] {
  const next: Timer = {
    label: label.slice(0, 60),
    endsAt: new Date(now.getTime() + seconds * 1000).toISOString(),
  };
  return [...(timers ?? []), next].slice(-MAX_TIMERS);
}
