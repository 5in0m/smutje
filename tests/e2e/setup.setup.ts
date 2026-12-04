// Creates the test account `crew` through the setup page, once before all browser projects (ADR-004).
import { expect, test as setup } from '@playwright/test';
import { de } from '../../src/ui/i18n/de.ts';
import { greetingHeading, TEST_ACCOUNT } from './helpers.ts';

setup('create the test account', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: de.setup.title })).toBeVisible();
  await page.getByLabel(de.setup.code).fill('TEST-TEST-2345-6789');
  await page.getByLabel(de.setup.login).fill(TEST_ACCOUNT.login);
  await page.getByLabel(de.setup.name).fill(TEST_ACCOUNT.name);
  await page.getByLabel(de.setup.password).fill(TEST_ACCOUNT.password);
  await page.getByRole('button', { name: de.setup.submit }).click();
  await expect(greetingHeading(page, 'Crew')).toBeVisible();
});
