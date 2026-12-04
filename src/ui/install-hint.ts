// Which tip to put Smutje on the home screen fits this browser: iPhone and iPad (Safari) or Android (Chrome); a pure function of the environment (ADR-017, step U10).

export type InstallHintKind = 'ios' | 'android';

export interface InstallEnvironment {
  /** `navigator.standalone`: only Safari on iPhone and iPad knows it. */
  readonly standalone: boolean | undefined;
  /** `matchMedia('(display-mode: standalone)').matches`. */
  readonly displayStandalone: boolean;
  readonly userAgent: string;
}

/** Which tip to lay Smutje on the home screen fits this browser, if any. */
export function installHintKind(env: InstallEnvironment): InstallHintKind | undefined {
  if (env.standalone === false) return 'ios';
  if (env.standalone === true) return undefined;
  if (/Android/i.test(env.userAgent) && !env.displayStandalone) return 'android';
  return undefined;
}
