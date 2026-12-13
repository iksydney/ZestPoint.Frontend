import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { makeBill, openShift } from './price-difference-helpers';
import { api, makeItem, ownerInApp } from './till-tax-helpers';

/**
 * A card or transfer payment typed in offline and sent later (FND-097 item 2, backend batch B3b): the server accepts it only when the company's payment provider is the record-only one (the one a real
 * company runs on), records the reference the cashier typed, and says it was not checked with the terminal. Payments History shows that as a note on the row and the "Only" filter finds exactly those.
 * It runs on the stack of playwright.manual-provider.config.ts (`Payments__Provider: manual`); the default stack uses the stub provider, which refuses such a payment. Nothing on the website or the phone
 * sends this kind of operation yet, so the payment is sent the way a till would send it.
 */
test.describe('A card payment typed in offline', () => {
  test('Payments History shows the note on it, with the reference, and the Only filter finds it and not the cash payment', async ({ page }) => {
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
    expect(card.status, JSON.stringify(card.body).slice(0, 300)).toBe(200);
    expect(card.body.result.results[0].outcome, JSON.stringify(card.body.result.results[0]).slice(0, 300)).toBe('applied');
    const cash = await api(page, 'POST', '/api/v1/sync', {
      operations: [{ clientOperationId: randomUUID(), kind: 'payment.cash', payload: { orderId: cashBill, method: 'Cash', amount: 1500, tip: 0, cashTendered: 1500, totalSeen: 1500, idempotencyKey: `off-${randomUUID()}` } }]
    });
    expect(cash.body.result.results[0].outcome, JSON.stringify(cash.body.result.results[0]).slice(0, 300)).toBe('applied');

    await page.goto('/app/pos/reports/payments-history');
    const table = page.getByTestId('report-table');
    await expect(table).toContainText('1,000.00');
    await expect(table).toContainText('1,500.00');
    const cardRow = table.getByRole('row').filter({ hasText: '1,000.00' });
    await expect(cardRow).toContainText('Recorded offline, not checked with the terminal');
    await expect(cardRow).toContainText('SLIP-4471');
    await expect(table.getByRole('row').filter({ hasText: '1,500.00' })).not.toContainText('Recorded offline');

    // The filter finds only the payments typed in offline.
    await page.getByTestId('filter-flag').selectOption('offline');
    await page.getByTestId('filter-apply').click();
    await expect(table).toContainText('1,000.00');
    await expect(table).not.toContainText('1,500.00');
    await expect(page.getByTestId('report-notes')).toContainText('not checked with the terminal');
  });
});
