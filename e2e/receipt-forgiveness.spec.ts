import { Page, expect, test } from '@playwright/test';
import { choose, newContext } from './helpers';
import { billOf, makeBill, openShift, takeCashOffline } from './price-difference-helpers';
import { addPinStaff, pinSignIn } from './refund-helpers';
import { api, makeItem, ownerInApp, standardRate } from './till-tax-helpers';

/**
 * A receipt follows a forgiveness (FND-272c, the website's half in FND-283 item 3). A receipt is the snapshot made when it was first opened, except for two figures: the cash an offline till took
 * above the total (`cashOwedBack`) and the shortfall a manager forgave (`shortfallForgiven`), which the server reads again from the bill each time the receipt is opened, signed in and by its web link.
 * The screens draw what they are given, so nothing was added to them; this proves that a receipt opened BEFORE a forgiveness shows it when it is opened again, on My Sales and on the customer's page.
 */

/** Opens the receipt of the bill with this label from My Sales, as someone who sees every cashier's sales, and says what the page shows of the forgiveness. */
async function receiptOf(page: Page, label: string, staff: string): Promise<{ forgiven: string | null; text: string }> {
  await page.goto('/app/pos/my-sales');
  await choose(page, 'filter-staff', staff);
  await page.getByTestId('filter-search').fill(label);
  await page.getByTestId('filter-apply').click();
  await page.locator('[data-testid^="sale-receipt-"]').first().click();
  await expect(page.getByTestId('sale-receipt')).toBeVisible();
  const forgiven = page.getByTestId('receipt-forgiven');
  const text = await page.getByTestId('sale-receipt').innerText();
  const shown = (await forgiven.count()) > 0 ? (await forgiven.innerText()).replace(/\s+/g, ' ').trim() : null;
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('sale-receipt')).toHaveCount(0);
  return { forgiven: shown, text };
}

test.describe('A receipt follows a forgiveness', () => {
  test('a receipt opened before a manager forgave a shortfall shows the forgiveness when it is opened again, on My Sales and by its web link; a bill that was never short shows none', async ({ page, browser }) => {
    test.setTimeout(480_000);
    const who = await ownerInApp(page);
    await standardRate(page);                                                           // Std 7.5 %, prices exclude tax
    await makeItem(page, 'Cable', 2000);
    await openShift(page);
    const adaCode = await addPinStaff(page, 'Ada Cashier', 'cashier', '4826');

    // A cashier's till took 2,000 for a bill the server works out to 2,150: a shortfall of 150 is left open.
    const ada = await newContext(browser);
    await pinSignIn(ada.page, who.slug, adaCode, '4826');
    const short = await makeBill(ada.page, 'Short', [['Cable', 1]]);
    await takeCashOffline(ada.page, short, 2000, 2000);
    const difference = (await billOf(page, short)).priceDifferences[0]!;
    expect(difference).toMatchObject({ kind: 'Shortfall', amount: 150, status: 'Open' });

    // The receipt is opened first: this is the snapshot. It says nothing is forgiven, on My Sales and on the customer's page (the link is the receipt's own token).
    const before = await receiptOf(page, 'Short', 'Ada Cashier');
    expect(before.forgiven).toBeNull();
    const receipt = await api(page, 'GET', `/api/v1/orders/${short}/receipt`);
    expect(receipt.body.result.shortfallForgiven).toBe(0);
    const token = receipt.body.result.shareToken as string;
    expect(token).toBeTruthy();
    const customer = await newContext(browser);
    await customer.page.goto(`/r/${token}`);
    await expect(customer.page.getByTestId('public-receipt')).toBeVisible();
    await expect(customer.page.getByTestId('receipt-forgiven')).toHaveCount(0);

    // The owner, who did not take the payment, forgives the 150.
    const forgiven = await api(page, 'POST', `/api/v1/orders/price-differences/${difference.id}/clear`, { reason: 'The customer was a regular' });
    expect(forgiven.status, JSON.stringify(forgiven.body).slice(0, 300)).toBe(200);

    // Opened again, the same receipt says so: on My Sales, and on the customer's page when it is read again.
    const after = await receiptOf(page, 'Short', 'Ada Cashier');
    expect(after.text, 'the receipt names the forgiveness').toContain('Shortfall forgiven by a manager');
    expect(after.forgiven, 'and gives the amount').toContain('150.00');
    await customer.page.reload();
    await expect(customer.page.getByTestId('public-receipt')).toContainText('Shortfall forgiven by a manager');
    await expect(customer.page.getByTestId('receipt-forgiven')).toContainText('150.00');
    // The rest of the receipt is the snapshot it was: the same number, the same total.
    expect((await api(page, 'GET', `/api/v1/orders/${short}/receipt`)).body.result).toMatchObject({ id: receipt.body.result.id, number: receipt.body.result.number, total: receipt.body.result.total, shortfallForgiven: 150 });

    // A bill that was never short has no such line, before or after.
    const plain = await makeBill(ada.page, 'Plain', [['Cable', 1]]);
    await takeCashOffline(ada.page, plain, 2150, 2150);
    const untouched = await receiptOf(page, 'Plain', 'Ada Cashier');
    expect(untouched.forgiven).toBeNull();

    await customer.context.close();
    await ada.context.close();
  });
});
