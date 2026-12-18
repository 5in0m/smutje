// Bottom bar of the Backschaft strong (green) or plain (the colours of the page), chosen per device under „Ich“; kept in localStorage so it applies before the first paint (step U29, ADR-044).

export type NavStyle = 'strong' | 'plain';
export const NAV_STYLES: readonly NavStyle[] = ['strong', 'plain'];
export const NAV_STYLE_KEY = 'smutje.navStyle';

/** Anything unknown, missing or unreadable counts as `strong`. */
export function parseNavStyle(value: string | null | undefined): NavStyle {
  return value === 'plain' ? 'plain' : 'strong';
}

export function readNavStyle(): NavStyle {
  try {
    return parseNavStyle(localStorage.getItem(NAV_STYLE_KEY));
  } catch {
    return 'strong';
  }
}

/** Sets `data-nav="plain"` on <html> or removes it; with `save` the choice is also kept on this device. */
export function applyNavStyle(style: NavStyle, save: boolean): void {
  const root = document.documentElement;
  if (style === 'plain') root.dataset.nav = 'plain';
  else delete root.dataset.nav;
  if (!save) return;
  try {
    localStorage.setItem(NAV_STYLE_KEY, style);
  } catch {
    // Private mode or blocked storage: the choice holds until the page is reloaded.
  }
}
