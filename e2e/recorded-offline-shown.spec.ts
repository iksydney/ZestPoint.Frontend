import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { newContext } from './helpers';
import { makeBill, openShift } from './price-difference-helpers';
import { api, makeItem, ownerInApp } from './till-tax-helpers';

/**
 * W12, backend B7: a card or transfer payment typed in with no signal and recorded later says so on every receipt it appears on: "Recorded offline, not checked with the terminal", on the receipt that is shown, in My Sales,
 * and on the customer's page at the shared link; a payment that was checked says nothing. It runs on the stack of playwright.manual-provider.config.ts (the record-only payment provider accepts such a payment; the
 * default stack's stub refuses it), like offline-recorded-payment.spec.ts. Nothing on the website sends this kind of payment, so it is sent the way a till would send it.
 */
test.describe('A payment recorded offline is said so on the receipt', () => {
  test('My Sales and the shared link show the note on the card payment typed in offline, and not on a cash payment', async ({ page, browser }) => {
    test.setTimeout(240_000);
    await ownerInApp(page);
    await makeItem(page, 'Soda', 1000);
    await makeItem(page, 'Cake', 1500);
    await openShift(page);
    const cardBill = await makeBill(page, 'Card bill', [['Soda', 1]]);
    const cashBill = await makeBill(page, 'Cash bill', [['Cake', 1]]);
    const card = await api(page, 'POST', '/api/v1/sync', {
      operations: [{ clientOperationId: randomUUID(), kind: 'payment.recorded', payload: { orderId: cardBill, method: 'Card', amount: 1000, tip: 0, token: 'SLIP-4471', idempotencyKey: `rec-${randomUUID()}` } }]
    });
    expect(card.body.result.results[0].outcome, JSON.stringify(card.body.result.results[0]).slice(0, 300)).toBe('applied');
    const cash = await api(page, 'POST', '/api/v1/sync', {
      operations: [{ clientOperationId: randomUUID(), kind: 'payment.cash', payload: { orderId: cashBill, method: 'Cash', amount: 1500, tip: 0, cashTendered: 1500, totalSeen: 1500, idempotencyKey: `off-${randomUUID()}` } }]
    });
    expect(cash.body.result.results[0].outcome).toBe('applied');

    // What the server says: the receipt of the card bill is marked, the cash one is not.
    const cardReceipt = (await api(page, 'GET', `/api/v1/orders/${cardBill}/receipt`)).body.result;
    const cashReceipt = (await api(page, 'GET', `/api/v1/orders/${cashBill}/receipt`)).body.result;
    expect(cardReceipt.recordedOffline).toBe(true);
    expect(cashReceipt.recordedOffline ?? false).toBe(false);

    // My Sales: the receipt of the card bill carries the note under the payment; the cash bill's does not.
    const numberOf = async (id: string): Promise<number> => (await api(page, 'GET', `/api/v1/orders/${id}`)).body.result.number as number;
    await page.goto('/app/pos/my-sales');
    await page.getByTestId(`sale-receipt-${await numberOf(cardBill)}`).click();
    await expect(page.getByTestId('sale-receipt').getByTestId('receipt-recorded-offline')).toHaveText('Recorded offline, not checked with the terminal');
    await page.keyboard.press('Escape');
    await page.getByTestId(`sale-receipt-${await numberOf(cashBill)}`).click();
    await expect(page.getByTestId('sale-receipt')).toBeVisible();
    await expect(page.getByTestId('receipt-recorded-offline')).toHaveCount(0);
    await page.keyboard.press('Escape');

    // The customer's page at the link says the same, without signing in.
    const token = cardReceipt.shareToken as string | null;
    expect(token, 'a receipt has a link to share').toBeTruthy();
    const customer = await newContext(browser);
    await customer.page.goto(`/r/${token}`);
    await expect(customer.page.getByTestId('public-receipt')).toContainText('Your receipt from');
    await expect(customer.page.getByTestId('receipt-recorded-offline')).toHaveText('Recorded offline, not checked with the terminal');
    await customer.context.close();
  });
});
