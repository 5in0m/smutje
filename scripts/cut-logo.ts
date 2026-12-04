// Cuts the round logo out of the template JPG (circle on black) into a transparent PNG (ADR-055).
// Runs once by hand, not in the build: `node scripts/cut-logo.ts <jpg>`. Output: assets/logo/smutje-logo.png.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const OUTPUT = 'assets/logo/smutje-logo.png';
const EXPECTED_CENTER = 512;
const EXPECTED_RADIUS = 411;
const MAX_DEVIATION = 8;
/** Pixels the radius shrinks, so that no black JPEG fringe stays. */
const SHRINK = 2;

const source = process.argv[2];
if (!source) {
  console.error('Usage: node scripts/cut-logo.ts <jpg>');
  process.exit(1);
}
const dataUrl = `data:image/jpeg;base64,${readFileSync(source).toString('base64')}`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.setContent(`<img id="i" src="${dataUrl}">`);
  const result = await page.evaluate(
    ({ expectedCenter, expectedRadius, maxDeviation, shrink }) => {
      const img = document.getElementById('i') as HTMLImageElement;
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      const src = document.createElement('canvas');
      src.width = w;
      src.height = h;
      const sctx = src.getContext('2d', { willReadFrequently: true });
      if (!sctx) return { error: 'no canvas' };
      sctx.drawImage(img, 0, 0);
      const bright = (x: number, y: number): boolean => {
        const [r = 0, g = 0, b = 0] = sctx.getImageData(x, y, 1, 1).data;
        return r + g + b > 60;
      };
      const mx = Math.floor(w / 2);
      const my = Math.floor(h / 2);
      let left = 0;
      while (left < w && !bright(left, my)) left++;
      let right = w - 1;
      while (right > 0 && !bright(right, my)) right--;
      let top = 0;
      while (top < h && !bright(mx, top)) top++;
      let bottom = h - 1;
      while (bottom > 0 && !bright(mx, bottom)) bottom--;
      const cx = (left + right) / 2;
      const cy = (top + bottom) / 2;
      const r = Math.min(right - left, bottom - top) / 2;
      const found = { left, right, top, bottom, cx, cy, r };
      const off = (a: number, b: number): boolean => Math.abs(a - b) > maxDeviation;
      if (off(cx, expectedCenter) || off(cy, expectedCenter) || off(r, expectedRadius)) {
        return { error: 'circle off the expected place', found };
      }
      const radius = r - shrink;
      const side = Math.round(radius * 2);
      const out = document.createElement('canvas');
      out.width = side;
      out.height = side;
      const octx = out.getContext('2d');
      if (!octx) return { error: 'no canvas' };
      octx.beginPath();
      octx.arc(side / 2, side / 2, radius, 0, Math.PI * 2);
      octx.clip();
      octx.drawImage(img, cx - radius, cy - radius, radius * 2, radius * 2, 0, 0, side, side);
      return { found, side, png: out.toDataURL('image/png') };
    },
    {
      expectedCenter: EXPECTED_CENTER,
      expectedRadius: EXPECTED_RADIUS,
      maxDeviation: MAX_DEVIATION,
      shrink: SHRINK,
    },
  );
  if ('error' in result) {
    console.error(JSON.stringify(result));
    process.exitCode = 1;
  } else {
    writeFileSync(OUTPUT, Buffer.from(result.png.split(',')[1] ?? '', 'base64'));
    console.log(
      `${OUTPUT} ${String(result.side)}x${String(result.side)} ${JSON.stringify(result.found)}`,
    );
  }
} finally {
  await browser.close();
}
