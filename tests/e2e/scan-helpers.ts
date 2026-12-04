// Scanning in the browser tests without a camera: valid codes per project, a refused camera, typing a code (ADR-026, ADR-028).
import { test, type Page } from '@playwright/test';
import { isValidGtin } from '../../src/domain/model/ean.ts';
import { de } from '../../src/ui/i18n/de.ts';

/** A valid EAN-13 from the store range 20…, fixed per project and purpose. */
export function codeFor(purpose: number): string {
  let hash = 0;
  for (const char of test.info().project.name) hash = (hash * 31 + char.charCodeAt(0)) % 1_000_000;
  const body = `20${String(purpose)}${String(hash).padStart(6, '0')}000`.slice(0, 12);
  const digit = Array.from('0123456789').find((d) => isValidGtin(body + d));
  if (digit === undefined) throw new Error('no check digit');
  return body + digit;
}

/** The camera is refused, as on a device without one; only the field to type remains. */
export async function withoutCamera(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) },
    });
  });
}

export async function typeCode(page: Page, code: string): Promise<void> {
  await page.getByLabel(de.scan.manual).fill(code);
  await page.getByRole('button', { name: de.scan.apply }).click();
}
