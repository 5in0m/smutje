// Pages "Konten" and "Mein Konto": admin creates an account, it signs in elsewhere and changes its password, admin removes it, the other browser is signed out (ADR-004).
// All projects share one server: every login carries the project name.
import { expect, test, type Page } from '@playwright/test';
import { de, fill } from '../../src/ui/i18n/de.ts';
import { greetingHeading, login, openSettings, settingsCard, watchErrors } from './helpers.ts';

const accountRow = (page: Page, login: string) =>
  page
    .getByRole('list', { name: de.accounts.title })
    .getByRole('listitem')
    .filter({ hasText: login });

async function signIn(
  page: Page,
  name: string,
  loginName: string,
  password: string,
): Promise<void> {
  await page.goto('/');
  await page.getByLabel(de.login.login).fill(loginName);
  await page.getByLabel(de.login.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: de.login.submit }).click();
  await expect(greetingHeading(page, name)).toBeVisible();
  await expect(page.getByRole('button', { name: de.sync.running })).toHaveCount(0);
}

test('admin creates an account, it changes its password, admin removes it', async ({
  page,
  browser,
}) => {
  const suffix = test
    .info()
    .project.name.toLowerCase()
    .replace(/[^a-z0-9]/g, '-');
  const loginName = `steuermann-${suffix}`;
  const name = `Steuermann ${suffix}`;
  await login(page);
  const errors = watchErrors(page);

  await openSettings(page);
  await settingsCard(page, de.settings.accounts).click();
  await expect(page).toHaveURL(/\/einstellungen\/konten$/);
  await expect(accountRow(page, 'crew')).toContainText(de.accounts.you);
  await expect(
    accountRow(page, 'crew').getByRole('button', { name: de.accounts.remove }),
  ).toHaveCount(0);
  await page.getByLabel(de.accounts.login).fill(loginName);
  await page.getByLabel(de.accounts.name, { exact: true }).fill(name);
  await page.getByRole('button', { name: de.accounts.create }).click();
  const field = page.getByLabel(fill(de.accounts.password, { login: loginName }));
  await expect(field).toHaveValue(/^[A-Za-z0-9]{20}$/);
  const oneTime = await field.inputValue();
  await expect(accountRow(page, loginName)).toContainText(de.accounts.roleMember);

  const other = await browser.newContext();
  const second = await other.newPage();
  await signIn(second, name, loginName, oneTime);
  await second.goto('/einstellungen/mein-konto');
  await expect(second.getByRole('heading', { name: de.myAccount.title })).toBeVisible();
  await second.getByLabel(de.myAccount.current).fill(oneTime);
  await second.getByLabel(de.myAccount.next).fill('neues-passwort-1');
  await second.getByLabel(de.myAccount.repeat).fill('neues-passwort-1');
  await second.getByRole('button', { name: de.myAccount.password }).click();
  await expect(
    second.getByRole('status').filter({ hasText: de.myAccount.passwordChanged }),
  ).toBeVisible();

  await accountRow(page, loginName).getByRole('button', { name: de.accounts.remove }).click();
  await expect(page.getByText(fill(de.accounts.removeConfirm, { login: loginName }))).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: de.accounts.remove }).click();
  await expect(accountRow(page, loginName)).toHaveCount(0);

  expect((await second.request.get('/api/me')).status()).toBe(401);
  await second.reload();
  await expect(second.getByRole('heading', { name: de.login.title })).toBeVisible();
  await other.close();
  expect(errors).toEqual([]);
});

test('an empty account name says „Bitte ausfüllen.“ at the field (Q9)', async ({ page }) => {
  await login(page);
  await page.goto('/einstellungen/konten');
  await page
    .getByLabel(de.accounts.login)
    .fill(`leer${test.info().project.name}`.toLowerCase().replace(/[^a-z0-9]/g, ''));
  await page.getByRole('button', { name: de.accounts.create }).click();
  await expect(page.getByLabel(de.accounts.name, { exact: true })).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await expect(page.getByText(de.findings.too_small)).toBeVisible();
});
