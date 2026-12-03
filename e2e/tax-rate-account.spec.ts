import { Page, expect, test } from '@playwright/test';
import { choose, contrastOf, newContext } from './helpers';
import { api, ownerInApp } from './till-tax-helpers';

/**
 * A tax rate can be given the ledger account its tax is kept in, from Tax Rates (FND-273): an optional box on Add a rate and on Edit that lists the company's active liability accounts that
 * ZestPoint does not keep itself, with "Tax collected" as the usual choice. The server decides what is allowed and its sentence is shown beside the box; a person who may not see the ledger's
 * accounts is told so and the rate keeps the account it has. The Pay tax entry then offers the account (its own spec, `tax-payment-account.spec.ts`).
 */

interface Account { id: string; code: string; name: string; type: string; isActive: boolean; rowVersion: string }

const makeAccount = async (page: Page, code: string, name: string, type: 'Liability' | 'Expense'): Promise<string> => {
  const made = await api(page, 'POST', '/api/v1/ledger/accounts', { code, name, type, description: null, isActive: true });
  expect(made.status, JSON.stringify(made.body).slice(0, 200)).toBeLessThan(300);
  return made.body.result.id as string;
};

const rateOf = async (page: Page, name: string): Promise<{ id: string; outputAccountId: string | null; outputAccountName: string | null; sortOrder: number; isActive: boolean; rowVersion: string }> =>
  ((await api(page, 'GET', '/api/v1/tax-rates')).body.result as { id: string; name: string; outputAccountId: string | null; outputAccountName: string | null; sortOrder: number; isActive: boolean; rowVersion: string }[]).find((r) => r.name === name)!;

test.describe('A tax rate keeps its tax in a ledger account of its own (FND-273)', () => {
  test('Add a rate and Edit offer the active liability accounts and Tax collected; the server\'s sentence is shown beside the box; and without the right to see the ledger the account is left as it is', async ({ page }) => {
    test.setTimeout(420_000);
    await ownerInApp(page);
    const reducedVat = await makeAccount(page, '2150', 'Reduced VAT collected', 'Liability');
    await makeAccount(page, '6900', 'Office levy', 'Expense');                           // an expense account is not somewhere tax is kept
    await page.goto('/app/settings/tax-rates');
    await expect(page.getByTestId('rate-row-Exempt')).toBeVisible();
    await expect(page.locator('[data-testid^="rate-account-"]')).toHaveCount(0);          // no rate keeps its tax anywhere but Tax collected yet

    // Add a rate with an account: the list offers Tax collected, the liability account, and nothing else that is not a place for tax.
    await page.getByTestId('rate-add').click();
    await page.getByTestId('add-rate-name').fill('Reduced');
    await page.getByTestId('add-rate-percent').fill('5');
    await expect(page.getByTestId('add-rate-account-hint')).toContainText('Where the tax of this rate is kept in the ledger');
    await page.getByTestId('add-rate-account').click();
    const options = page.getByTestId('add-rate-account-list').locator('[data-value]');
    await expect(options.first()).toBeVisible();
    const offered = await options.evaluateAll((els) => els.map((e) => ({ value: e.getAttribute('data-value'), text: (e.textContent ?? '').trim() })));
    expect(offered[0]).toEqual({ value: '', text: 'Tax collected (the usual account)' });
    expect(offered.some((o) => o.text.includes('2150 Reduced VAT collected'))).toBe(true);
    expect(offered.some((o) => o.text.includes('Office levy'))).toBe(false);              // an expense account
    expect(offered.every((o) => o.value === '' || /^\d{4} /.test(o.text))).toBe(true);
    await page.keyboard.press('Escape');
    await choose(page, 'add-rate-account', 'Reduced VAT');
    await page.getByTestId('add-rate-save').click();
    await expect(page.getByTestId('rates-notice')).toContainText('Reduced added.');
    await expect(page.getByTestId('rate-account-Reduced')).toHaveText('Its tax is kept in Reduced VAT collected');
    expect((await rateOf(page, 'Reduced')).outputAccountId).toBe(reducedVat);
    await expect(page.locator('[data-testid^="rate-account-"]')).toHaveCount(1);          // Std still keeps its tax in Tax collected

    // Edit: the rate's own account is chosen; "Tax collected" puts it back.
    await page.getByTestId('rate-edit-Reduced').click();
    await expect(page.getByTestId('edit-rate-account')).toHaveValue('2150 Reduced VAT collected');
    await page.getByTestId('edit-rate-account').click();
    await page.getByTestId('edit-rate-account-list').locator('[data-value=""]').click();
    await page.getByTestId('edit-rate-save').click();
    await expect(page.getByTestId('rates-notice')).toContainText('Reduced saved.');
    await expect(page.locator('[data-testid^="rate-account-"]')).toHaveCount(0);
    expect((await rateOf(page, 'Reduced')).outputAccountId).toBeNull();

    // The server's sentence: the account is switched off while the window is open; the server refuses it, the sentence is beside the box and nothing is saved.
    await page.getByTestId('rate-edit-Reduced').click();
    await choose(page, 'edit-rate-account', 'Reduced VAT');
    const accounts = (await api(page, 'GET', '/api/v1/ledger/accounts')).body.result as Account[];
    const live = accounts.find((a) => a.id === reducedVat)!;
    const off = await api(page, 'PUT', `/api/v1/ledger/accounts/${reducedVat}`, { code: live.code, name: live.name, type: live.type, description: null, isActive: false, rowVersion: live.rowVersion });
    expect(off.status, JSON.stringify(off.body).slice(0, 200)).toBe(200);
    await page.getByTestId('edit-rate-save').click();
    await expect(page.getByTestId('edit-rate-account-error')).toContainText('Choose an active liability account');
    await expect(page.getByTestId('edit-rate-form')).toBeVisible();                       // the window stays open
    expect((await rateOf(page, 'Reduced')).outputAccountId).toBeNull();
    await page.getByTestId('edit-rate-form').getByRole('button', { name: 'Cancel' }).click();

    // Without the right to see the ledger's accounts the box cannot be filled: the screen says so, shows the account the rate has, and saves it unchanged.
    const levy = await makeAccount(page, '2151', 'Levy payable', 'Liability');
    const keep = await rateOf(page, 'Reduced');
    const set = await api(page, 'PUT', `/api/v1/tax-rates/${keep.id}`, { name: 'Reduced', isActive: keep.isActive, sortOrder: keep.sortOrder, outputAccountId: levy, rowVersion: keep.rowVersion });
    expect(set.status, JSON.stringify(set.body).slice(0, 200)).toBe(200);
    await page.route('**/api/v1/ledger/accounts**', (r) => r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ successful: false, message: 'You do not have access to this action.', code: 'forbidden', result: null }) }));
    await page.goto('/app/settings/tax-rates');
    await expect(page.getByTestId('rate-account-Reduced')).toHaveText('Its tax is kept in Levy payable');
    await page.getByTestId('rate-edit-Reduced').click();
    await expect(page.getByTestId('edit-rate-account-hint')).toContainText('could not be read here');
    await expect(page.getByTestId('edit-rate-account')).toHaveValue('Levy payable');
    const sent = page.waitForRequest((q) => q.method() === 'PUT' && /\/api\/v1\/tax-rates\/[0-9a-f-]{36}$/.test(q.url()));
    await page.getByTestId('edit-rate-save').click();
    expect((await sent).postDataJSON().outputAccountId).toBe(levy);                      // sent back as it was
    await expect(page.getByTestId('rates-notice')).toContainText('Reduced saved.');
    expect((await rateOf(page, 'Reduced')).outputAccountId).toBe(levy);
  });

  test('the account line and the box are readable in a dark and a light company and fit a 390 px phone', async ({ page, browser }) => {
    test.setTimeout(300_000);
    const look = async (p: Page, theme: 'dark' | 'light'): Promise<void> => {
      const account = await makeAccount(p, '2150', 'Reduced VAT collected', 'Liability');
      const made = await api(p, 'POST', '/api/v1/tax-rates', { name: 'Reduced', percent: 5, isActive: true, outputAccountId: account });
      expect(made.status).toBe(201);
      await p.goto('/app/settings/tax-rates');
      await expect(p.getByTestId('rate-account-Reduced')).toBeVisible();
      const luminance = await p.evaluate(() => {
        const c = getComputedStyle(document.body).backgroundColor.match(/\d+/g)!.map(Number);
        return (0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!) / 255;
      });
      expect(luminance < 0.5 ? 'dark' : 'light').toBe(theme);
      expect(await contrastOf(p, '[data-testid="rate-account-Reduced"]'), `${theme}: the account line`).toBeGreaterThanOrEqual(4.5);
      await p.getByTestId('rate-edit-Reduced').click();
      for (const selector of ['[data-testid="edit-rate-account-hint"]', 'label[for="er-account"]', '[data-testid="edit-rate-account"]'])
        expect(await contrastOf(p, selector), `${theme}: ${selector}`).toBeGreaterThanOrEqual(4.5);
      await p.setViewportSize({ width: 390, height: 844 });
      const frame = (await p.getByRole('dialog').boundingBox())!;
      expect(frame.x).toBeGreaterThanOrEqual(0);
      expect(frame.x + frame.width).toBeLessThanOrEqual(390);
      const box = (await p.getByTestId('edit-rate-account').boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(36);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    };
    await ownerInApp(page);                                                              // a bar is dark
    await look(page, 'dark');
    const light = await newContext(browser);
    await ownerInApp(light.page, 'Restaurant');
    await look(light.page, 'light');
    await light.context.close();
  });
});
