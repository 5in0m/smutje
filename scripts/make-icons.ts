// Renders the app icons and the logo of the interface from the logo template with the Chromium of Playwright (ADR-021, ADR-055).
// Runs by hand, not in the build: `node scripts/make-icons.ts`. The PNG files in public/ are checked in.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const TEMPLATE = 'assets/logo/smutje-logo.png';
const BACKGROUND = '#F5F7F2';

interface Output {
  file: string;
  size: number;
  /** Share of the square the logo covers; the rest is background. */
  scale: number;
  /** Fill behind the logo; null keeps the corners transparent (interface logo only, ADR-055). */
  background: string | null;
}

const outputs: readonly Output[] = [
  { file: 'public/icons/icon-180.png', size: 180, scale: 0.9, background: BACKGROUND },
  { file: 'public/icons/icon-192.png', size: 192, scale: 0.9, background: BACKGROUND },
  { file: 'public/icons/icon-512.png', size: 512, scale: 0.9, background: BACKGROUND },
  // Maskable: the logo on 80 %, so that 10 % margin stay on every side for round and rounded masks.
  { file: 'public/icons/icon-512-maskable.png', size: 512, scale: 0.8, background: BACKGROUND },
  { file: 'public/icons/icon-32.png', size: 32, scale: 0.9, background: BACKGROUND },
  { file: 'public/logo-320.png', size: 320, scale: 1, background: null },
];

const dataUrl = `data:image/png;base64,${readFileSync(TEMPLATE).toString('base64')}`;
mkdirSync('public/icons', { recursive: true });

const browser = await chromium.launch();
try {
  for (const { file, size, scale, background } of outputs) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    const logo = Math.round(size * scale);
    await page.setContent(
      `<body style="margin:0;${background ? `background:${background};` : ''}display:grid;place-items:center;width:${String(size)}px;height:${String(size)}px">` +
        `<img src="${dataUrl}" width="${String(logo)}" height="${String(logo)}" style="display:block"></body>`,
    );
    await page.evaluate(() => document.querySelector('img')?.decode());
    writeFileSync(
      file,
      await page.screenshot({ type: 'png', omitBackground: background === null }),
    );
    await page.close();
    console.log(`${file} ${String(size)}x${String(size)}`);
  }
} finally {
  await browser.close();
}
