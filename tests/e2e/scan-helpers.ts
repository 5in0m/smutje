// Scanning in the browser tests without a camera: valid codes per project, a refused camera, typing a code (ADR-026, ADR-028).
import { test, type Page, type Route } from '@playwright/test';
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

/** What a blocked service worker writes to the console (pattern of `ask.spec.ts`). */
export const swBlocked = /Service Worker registration blocked|\bwaiting\b/;

/** The invented answer of Open Food Facts for the V16 tests; nothing goes out. */
export const offPreview = {
  name: 'Testmüsli Nuss',
  brand: 'Testmarke',
  pack: { amount: 750, unit: 'g' },
  foodId: 'muesli',
  foodName: 'Müsli',
  source: 'off',
} as const;

/**
 * Switches Open Food Facts on in the device copy only (the household switch on the shared server stays off,
 * `settings.spec.ts` expects it so) and answers every lookup with `offPreview` (V16). Tests using it block the service
 * worker, so that `page.route` sees every request also in WebKit.
 */
export async function stubOpenFoodFacts(page: Page, code: string): Promise<void> {
  await page.route('**/api/sync/pantry', async (route) => {
    let status: number;
    let body: { settings: Record<string, unknown> };
    try {
      const response = await route.fetch();
      status = response.status();
      body = (await response.json()) as typeof body;
    } catch {
      // The page went on before the answer came (a navigation cancels the fetch); nobody waits for it.
      return;
    }
    body.settings.openFoodFacts = true;
    // Only status and body: the original length and encoding headers would not fit the new body.
    await route.fulfill({ status, json: body });
  });
  const preview = {
    code,
    name: offPreview.name,
    brand: offPreview.brand,
    pack: offPreview.pack,
    foodId: offPreview.foodId,
    source: offPreview.source,
  };
  const answer = (route: Route) => route.fulfill({ json: preview });
  await page.route('**/api/products/lookup', answer);
  await page.route(/\/api\/products\/[^/]+\/lookup$/, answer);
}

export async function typeCode(page: Page, code: string): Promise<void> {
  await page.getByLabel(de.scan.manual).fill(code);
  await page.getByRole('button', { name: de.scan.apply }).click();
}
