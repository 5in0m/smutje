// Checks a calm layout by numbers: nothing wider than the screen, no button on another, 8 px between button rows, week head in two lines (P29, ADR-050).
import { expect, type Page } from '@playwright/test';

/** Problems of the shown page, empty when tidy; runs in the browser. */
function layoutProblems(): string[] {
  const problems: string[] = [];
  const width = window.innerWidth;
  const name = (element: Element): string => {
    const classes = (element.getAttribute('class') ?? '').trim();
    const dotted = classes === '' ? '' : `.${classes.split(/\s+/).join('.')}`;
    return `${element.tagName.toLowerCase()}${dotted} „${element.textContent.trim().slice(0, 30)}“`;
  };
  const visible = (element: Element): boolean => {
    // WebKit still reports boxes for the content of a closed <details>; only its <summary> is shown.
    const closed = element.closest('details:not([open])');
    if (closed !== null && closed.querySelector(':scope > summary')?.contains(element) !== true)
      return false;
    const box = element.getBoundingClientRect();
    if (box.width <= 1 || box.height <= 1) return false;
    const style = getComputedStyle(element);
    return style.visibility !== 'hidden' && style.display !== 'none';
  };

  if (document.documentElement.scrollWidth > width)
    problems.push(`page ${String(document.documentElement.scrollWidth)} px wide`);

  const main = document.querySelector('main');
  if (main === null) return ['no main'];
  for (const element of main.querySelectorAll('*')) {
    if (!visible(element)) continue;
    const right = element.getBoundingClientRect().right;
    if (right > width - 8) problems.push(`${name(element)} ends at ${right.toFixed(1)}`);
  }

  const buttons = [...main.querySelectorAll('button, a.button')].filter(visible);
  for (let i = 0; i < buttons.length; i += 1) {
    for (let j = i + 1; j < buttons.length; j += 1) {
      const a = (buttons[i] as Element).getBoundingClientRect();
      const b = (buttons[j] as Element).getBoundingClientRect();
      const across = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const down = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      const pair = `${name(buttons[i] as Element)} / ${name(buttons[j] as Element)}`;
      if (across > 0.5 && down > 0.5) problems.push(`${pair} overlap`);
      else if (across > 0.5 && down > -8 + 0.5)
        problems.push(`${pair} only ${(-down).toFixed(1)} px apart`);
    }
  }
  return problems;
}

/** The week head: date below the heading, the three week buttons on one line. */
function weekHeadProblems(): string[] {
  const heading = document.querySelector('main h2');
  const meta = document.querySelector('main .page-meta');
  const nav = [...document.querySelectorAll('main .week-nav > *')];
  if (heading === null || meta === null) return ['no heading or date'];
  const problems: string[] = [];
  if (meta.getBoundingClientRect().top < heading.getBoundingClientRect().bottom - 0.5)
    problems.push('date beside the heading');
  const tops = nav.map((element) => Math.round(element.getBoundingClientRect().top));
  if (nav.length !== 3 || new Set(tops).size !== 1)
    problems.push(`week buttons at ${tops.join(', ')}`);
  return problems;
}

/** Waits until the page is tidy; on `/plan` also checks the week head. */
export async function expectTidyLayout(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(layoutProblems)).toEqual([]);
  if (new URL(page.url()).pathname === '/plan')
    await expect.poll(() => page.evaluate(weekHeadProblems)).toEqual([]);
}
