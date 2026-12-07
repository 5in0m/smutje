// Renders the festive logos for „Heute“ from assets/logo/anlass/<id>.png|.webp to public/anlass/<id>-320.png with the Chromium of Playwright (ADR-055, ADR-069).
// Runs by hand, outside the sandbox, not in the build: `node scripts/make-occasion-logos.ts`. The PNG files in public/anlass/ are checked in.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const SOURCE = 'assets/logo/anlass';
const TARGET = 'public/anlass';
const SIZE = 320;
const TYPES: Readonly<Record<string, string>> = { '.png': 'image/png', '.webp': 'image/webp' };

mkdirSync(TARGET, { recursive: true });
const browser = await chromium.launch();
try {
  for (const name of readdirSync(SOURCE).sort((a, b) => a.localeCompare(b))) {
    const ext = path.extname(name);
    const type = TYPES[ext];
    if (type === undefined) continue;
    const file = `${TARGET}/${path.basename(name, ext)}-${String(SIZE)}.png`;
    const dataUrl = `data:${type};base64,${readFileSync(path.join(SOURCE, name)).toString('base64')}`;
    const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE } });
    await page.setContent(
      `<body style="margin:0"><img src="${dataUrl}" width="${String(SIZE)}" height="${String(SIZE)}" style="display:block"></body>`,
    );
    await page.evaluate(() => document.querySelector('img')?.decode());
    writeFileSync(file, await page.screenshot({ type: 'png', omitBackground: true }));
    await page.close();
    console.log(`${file} ${String(SIZE)}x${String(SIZE)}`);
  }
} finally {
  await browser.close();
}
