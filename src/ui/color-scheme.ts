// Light, dark or like the device, chosen per device under „Ich“; kept in localStorage so it applies before the first paint (step U11, ADR-044).

export type ColorChoice = 'auto' | 'light' | 'dark';
export const COLOR_CHOICES: readonly ColorChoice[] = ['auto', 'light', 'dark'];
export const COLOR_KEY = 'smutje.colorScheme';
/** The `theme-color` of the bar on top: light #2E6B4E, dark #1A3A2B. */
export const THEME_COLOR = { light: '#2E6B4E', dark: '#1A3A2B' } as const;

/** Anything unknown, missing or unreadable counts as `auto`. */
export function parseColorChoice(value: string | null | undefined): ColorChoice {
  return value === 'light' || value === 'dark' ? value : 'auto';
}

export interface ColorPlan {
  /** `data-theme` on <html>; `undefined` = remove it. */
  theme: 'light' | 'dark' | undefined;
  /** `content` of the meta with media `(prefers-color-scheme: light)` and of the one with `dark`. */
  lightMeta: string;
  darkMeta: string;
}

export function colorPlan(choice: ColorChoice): ColorPlan {
  if (choice === 'light') {
    return { theme: 'light', lightMeta: THEME_COLOR.light, darkMeta: THEME_COLOR.light };
  }
  if (choice === 'dark') {
    return { theme: 'dark', lightMeta: THEME_COLOR.dark, darkMeta: THEME_COLOR.dark };
  }
  return { theme: undefined, lightMeta: THEME_COLOR.light, darkMeta: THEME_COLOR.dark };
}

export function readColorChoice(): ColorChoice {
  try {
    return parseColorChoice(localStorage.getItem(COLOR_KEY));
  } catch {
    return 'auto';
  }
}

/** Sets `data-theme` and the `theme-color` metas; with `save` the choice is also kept on this device. */
export function applyColorChoice(choice: ColorChoice, save: boolean): void {
  const plan = colorPlan(choice);
  const root = document.documentElement;
  if (plan.theme) root.dataset.theme = plan.theme;
  else delete root.dataset.theme;
  const light = document.querySelector("meta[name='theme-color'][media*='light']");
  const dark = document.querySelector("meta[name='theme-color'][media*='dark']");
  light?.setAttribute('content', plan.lightMeta);
  dark?.setAttribute('content', plan.darkMeta);
  if (!save) return;
  try {
    localStorage.setItem(COLOR_KEY, choice);
  } catch {
    // Private mode or blocked storage: the choice holds until the page is reloaded.
  }
}
