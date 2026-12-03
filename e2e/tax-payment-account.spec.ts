import { Page, expect, test } from '@playwright/test';
import { api, ownerInApp } from './till-tax-helpers';

/**
 * The guided "Pay tax" entry of Ledger Entries offers the accounts the company's tax rates keep their tax in (FND-262; the website's half: the server takes `taxAccountId` and refuses any
 * account but Tax collected and an account of one of the company's rates). A company none of whose rates has an account of its own is offered nothing to choose and the form is as it was; a
 * company with one is offered Tax collected (the default) and that account, with the rates that use it. Nothing is stubbed: the account and the rate are made through the API (the Tax Rates
 * screen can give a rate an account since FND-273, and `tax-rate-account.spec.ts` does that through the screen), and the entry is posted through the form.
 */

async function openTaxForm(page: Page) {
  await page.goto('/app/ledger/entries');
  await expect(page.getByTestId('entry-new-tax')).toBeEnabled();
  await page.getByTestId('entry-new-tax').click();
  const form = page.getByTestId('entry-form');
  await expect(form).toHaveAttribute('data-kind', 'tax');
  return form;
}

test.describe('Pay tax settles the account a rate keeps its tax in (FND-262)', () => {
  test('a company whose rates keep their tax in Tax collected is offered nothing to choose; with a rate that has an account of its own the form offers it, warns in that account\'s name, and posts "Tax paid: <account>"', async ({ page }) => {
    test.setTimeout(300_000);
    await ownerInApp(page);

    // Nothing to choose: the form is as it was.
    let form = await openTaxForm(page);
    await expect(form.getByTestId('tax-account')).toHaveCount(0);
    await expect(form.getByTestId('tax-settled')).toBeVisible();
    await form.getByTestId('entry-cancel').click();

    // A liability account for the tax of one rate, and a rate that keeps its tax there.
    const account = await api(page, 'POST', '/api/v1/ledger/accounts', { code: '2150', name: 'Reduced VAT collected', type: 'Liability', description: null, isActive: true });
    expect(account.status, JSON.stringify(account.body).slice(0, 200)).toBeLessThan(300);
    const accountId = account.body.result.id as string;
    const made = await api(page, 'POST', '/api/v1/tax-rates', { name: 'Reduced', percent: 5, isActive: true, outputAccountId: accountId });
    expect(made.status, JSON.stringify(made.body).slice(0, 200)).toBe(201);
    const rateId = (made.body.result as { id: string }).id;

    form = await openTaxForm(page);
    const select = form.getByTestId('tax-account');
    await expect(select).toBeVisible();
    await expect(select.locator('option')).toHaveCount(2);
    await expect(select.locator('option').nth(0)).toContainText('Tax collected');
    await expect(select.locator('option').nth(1)).toHaveText('2150 Reduced VAT collected (kept for Reduced)');
    await expect(select).toHaveValue('');                                                                          // Tax collected is the choice until another is made
    await expect(form.getByTestId('tax-summary')).not.toContainText('taken off');

    await select.selectOption({ label: '2150 Reduced VAT collected (kept for Reduced)' });
    await form.getByTestId('tax-settled').fill('500');
    await expect(form.getByTestId('tax-summary')).toHaveText('Money paid from the bank: 500.00. The tax is taken off 2150 Reduced VAT collected.');
    await form.getByTestId('entry-reason').fill('Reduced rate tax paid to the revenue service');
    await form.getByTestId('entry-submit').click();
    // The account holds nothing, so the server warns, and names the account it is settling.
    await expect(form.getByTestId('entry-warnings')).toContainText('Reduced VAT collected');
    await form.getByTestId('entry-submit').click();
    await expect(page.getByTestId('entries-notice')).toContainText(/Entry \d+ posted\./);
    const row = page.locator('[data-testid="entries-table"] tbody tr[data-status]').filter({ hasText: 'Tax paid: Reduced VAT collected' });
    await expect(row).toHaveCount(1);
    await row.locator('[data-testid^="entry-details-"]').click();
    await expect(page.getByTestId('line-2150')).toContainText('500.00');                                            // its own account was settled, not Tax collected

    // The choice is not kept for the next entry: the form opens on Tax collected again.
    await page.keyboard.press('Escape');
    form = await openTaxForm(page);
    await expect(form.getByTestId('tax-account')).toHaveValue('');

    // An account taken off its rate while the form is open: the server refuses with its own sentence, and it is shown beside the choice.
    await form.getByTestId('tax-account').selectOption({ label: '2150 Reduced VAT collected (kept for Reduced)' });
    await form.getByTestId('tax-settled').fill('100');
    await form.getByTestId('entry-reason').fill('Reduced rate tax, a second payment');
    const rate = (await api(page, 'GET', '/api/v1/tax-rates')).body.result.find((r: { id: string }) => r.id === rateId) as { name: string; isActive: boolean; sortOrder: number; rowVersion: string };
    const taken = await api(page, 'PUT', `/api/v1/tax-rates/${rateId}`, { name: rate.name, isActive: rate.isActive, sortOrder: rate.sortOrder, outputAccountId: null, rowVersion: rate.rowVersion });
    expect(taken.status, JSON.stringify(taken.body).slice(0, 200)).toBe(200);
    await form.getByTestId('entry-submit').click();
    await expect(form.getByTestId('error-taxAccountId')).toBeVisible();
    await expect(form.getByTestId('error-taxAccountId')).toContainText(/account/i);
    await expect(page.locator('[data-testid="entries-table"] tbody tr[data-status]').filter({ hasText: 'Tax paid' })).toHaveCount(1);   // nothing more was posted
  });
});
