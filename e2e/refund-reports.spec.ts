import { Page, expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { newContext } from './helpers';
import { billOf, makeBill, openShift, takeCashOffline } from './price-difference-helpers';
import { addPinStaff, paidBill, pinSignIn } from './refund-helpers';
import { api, makeItem, ownerInApp, standardRate } from './till-tax-helpers';

/**
 * What the reports and the receipt show after the backend's batch B1b-2b (FND-264, FND-257, FND-271): net sales deduct only the goods' share of a refund, so the tax and the tip a refund
 * gave back are figures of their own (rows and columns the server adds, only when there is something to show); the cash an offline till took above the total and the shortfall a manager
 * forgave are on Summary Income, Payments History and the receipt. The report screen draws whatever the server sends: these specs prove that the new columns and rows are on screen with the
 * server's figures, and the server's note about how refunds are deducted.
 */

interface Table { head: string[]; rows: Record<string, string>[] }

/** The table as the page shows it: the column names, and each row by column name. */
async function readTable(page: Page): Promise<Table> {
  return page.evaluate(() => {
    const table = document.querySelector('[data-testid="report-table"] table')!;
    const head = [...table.querySelectorAll('thead th')].map((h) => (h.textContent ?? '').replace(/[▲▼]/g, '').replace(/\s+/g, ' ').trim());
    const rows = [...table.querySelectorAll('tbody tr')].filter((tr) => tr.getAttribute('data-testid') !== 'report-totals' && tr.querySelectorAll('td').length > 1)
      .map((tr) => Object.fromEntries([...tr.querySelectorAll('td')].map((td, i) => [head[i] ?? String(i), (td.textContent ?? '').replace(/\s+/g, ' ').trim()])));
    return { head, rows };
  });
}

async function openReport(page: Page, path: string): Promise<void> {
  await page.goto(`/app/pos/reports/${path}`);
  await expect(page.getByTestId('report-table')).toBeVisible();
  await expect(page.getByTestId('report-loading')).toHaveCount(0);
}

/** The row of the Summary Income Report whose first cell is exactly this line (a line's note may name another: "not taken off net sales"). */
const row = (page: Page, text: string) => page.getByTestId('report-table').locator('tbody tr').filter({ has: page.locator('td:first-child', { hasText: new RegExp(`^\\s*${text}\\s*$`) }) });

async function showBy(page: Page, view: string): Promise<void> {
  await page.getByTestId('filter-view').selectOption(view);
  await page.getByTestId('filter-apply').click();
  await expect(page.getByTestId('report-table').locator('thead')).toContainText('Branch');   // the branch view has been read, not the summary that was there
}

test.describe('The reports after a refund', () => {
  test('the tax and the tip a refund gave back are shown apart from net sales, in the rows and columns the server adds, with its note on how refunds are deducted', async ({ page }) => {
    test.setTimeout(420_000);
    await ownerInApp(page);
    await standardRate(page);                                                           // Std 7.5 %, prices exclude tax
    await makeItem(page, 'Cable', 2000);
    await openShift(page);
    const bill = await paidBill(page, 'Reported', [['Cable', 1]], 100);                  // 2,000 and 150 of tax, a tip of 100: paid 2,250
    expect(bill.total).toBe(2150);
    // Half of it back (1,125): the goods' share is 1,000, and 75 of tax and 50 of tip go back with it.
    const refunded = await api(page, 'POST', `/api/v1/orders/${bill.id}/payments/${bill.payment}/refunds/authorised`, { amount: 1125, reason: 'Half of it came back', idempotencyKey: `rep-${randomUUID()}` });
    expect(refunded.status, JSON.stringify(refunded.body).slice(0, 200)).toBeLessThan(300);
    const order = refunded.body.result;
    expect([order.refundedTax, order.refundedTip, order.refundedGoods]).toEqual([75, 50, 1000]);

    // Summary Income: net sales are after the goods only; the tax and the tips given back are rows of their own, and the note says so.
    await openReport(page, 'summary-income');
    await expect(row(page, 'Returns and refunds')).toContainText('1,000.00');
    await expect(row(page, 'Net sales')).toContainText('1,000.00');                       // 2,000 less the goods refunded, not less the whole 1,125
    await expect(row(page, 'Tax charged')).toContainText('150.00');                       // the bill's own tax, before the refund
    await expect(row(page, 'Tax refunded')).toContainText('75.00');
    await expect(row(page, 'Tips refunded')).toContainText('50.00');
    await expect(row(page, 'Refunded to customers')).toContainText('1,125.00');           // the money that left
    await expect(page.getByTestId('report-notes')).toContainText('only the goods\' share is deducted from net sales');
    await showBy(page, 'branch');
    let table = await readTable(page);
    expect(table.head).toEqual(expect.arrayContaining(['Refunds', 'Tax refunded', 'Tips refunded']));
    expect(table.head).not.toContain('Price differences forgiven');                       // nothing was forgiven, so the column is not there
    expect(table.rows[0]!['Tax refunded']).toContain('75.00');
    expect(table.rows[0]!['Tips refunded']).toContain('50.00');

    // Daily Sales (business day) and Staff Sales have the same two columns.
    for (const path of ['daily-sales', 'staff-sales']) {
      await openReport(page, path);
      table = await readTable(page);
      expect(table.head, path).toEqual(expect.arrayContaining(['Tax refunded', 'Tips refunded']));
      expect(table.rows[0]!['Tax refunded'], path).toContain('75.00');
      expect(table.rows[0]!['Tips refunded'], path).toContain('50.00');
    }

    // The Tips Report holds the tip less what the refund gave back, and says so.
    await openReport(page, 'tips');
    await expect(page.getByTestId('report-notes')).toContainText('A tip is shown less the share of it that refunds on the bill gave back');
  });

  test('cash an offline till took above the total, and a shortfall a manager forgave, are on Summary Income, on Payments History and on the receipt', async ({ page, browser }) => {
    test.setTimeout(480_000);
    const who = await ownerInApp(page);
    await standardRate(page);
    await makeItem(page, 'Cable', 2000);
    await openShift(page);
    const adaCode = await addPinStaff(page, 'Ada Cashier', 'cashier', '4826');

    // An excess: the till took 2,300 for a bill the server works out to 2,150; the 150 is owed back to the customer.
    const excess = await makeBill(page, 'Excess', [['Cable', 1]]);
    const took = await takeCashOffline(page, excess, 2300, 2150);
    expect(took.outcome).toBe('applied');
    expect((await billOf(page, excess)).priceDifferences[0]).toMatchObject({ kind: 'OwedBack', amount: 150, status: 'Open' });

    // A shortfall: a cashier's till took 2,000 for the same bill; the owner (who did not take the payment) forgives the 150 that was left.
    const ada = await newContext(browser);
    await pinSignIn(ada.page, who.slug, adaCode, '4826');
    const short = await makeBill(ada.page, 'Short', [['Cable', 1]]);
    await takeCashOffline(ada.page, short, 2000, 2000);
    const difference = (await billOf(page, short)).priceDifferences[0]!;
    expect(difference).toMatchObject({ kind: 'Shortfall', amount: 150, status: 'Open' });
    const forgiven = await api(page, 'POST', `/api/v1/orders/price-differences/${difference.id}/clear`, { reason: 'The customer was a regular' });
    expect(forgiven.status, JSON.stringify(forgiven.body).slice(0, 300)).toBe(200);

    // Summary Income: two rows that were not there, each only because there is something to show.
    await openReport(page, 'summary-income');
    await expect(row(page, 'Cash owed back')).toContainText('150.00');
    await expect(row(page, 'Price differences forgiven')).toContainText('150.00');
    await expect(row(page, 'Tax refunded')).toHaveCount(0);                               // nothing was refunded here
    await expect(row(page, 'Tips refunded')).toHaveCount(0);
    await showBy(page, 'branch');
    const byBranch = await readTable(page);
    expect(byBranch.head).toContain('Price differences forgiven');
    expect(byBranch.rows[0]!['Price differences forgiven']).toContain('150.00');

    // Payments History: a column for what was owed back, with the excess in it.
    await openReport(page, 'payments-history');
    const history = await readTable(page);
    expect(history.head).toContain('Owed back');
    const taken = history.rows.find((r) => r['Bill']?.includes('Excess') || Object.values(r).some((v) => v.includes('Excess')));
    expect(taken, JSON.stringify(history.rows).slice(0, 300)).toBeTruthy();
    expect(taken!['Owed back']).toContain('150.00');

    // The receipt says it, as the server froze it when the receipt was issued: the cash owed back on the first bill, the shortfall forgiven on the second.
    await page.goto('/app/pos/my-sales');
    await page.getByTestId('filter-search').fill('Excess');
    await page.getByTestId('filter-apply').click();
    await page.locator('[data-testid^="sale-receipt-"]').first().click();
    await expect(page.getByTestId('receipt-owed-back')).toContainText('150.00');
    await expect(page.getByTestId('sale-receipt')).toContainText('Cash owed back to the customer');
    await expect(page.getByTestId('receipt-forgiven')).toHaveCount(0);
    await page.keyboard.press('Escape');
    const billShort = await api(page, 'GET', `/api/v1/orders/${short}`);
    expect((billShort.body.result as { writtenOff: number }).writtenOff).toBe(150);
    const receipt = await api(page, 'GET', `/api/v1/orders/${short}/receipt`);
    expect(receipt.body.result.shortfallForgiven).toBe(150);
    await ada.context.close();
  });

  test('the owner\'s daily summary says that net sales are after the goods refunded and that the tax and the tips given back are not taken off, and says nothing of it for a day with no refund', async ({ page }) => {
    test.setTimeout(300_000);
    await ownerInApp(page);
    await page.locator('[data-nav="setup.admin"]').click();
    await page.locator('[data-testid="hub-list"] [data-nav="dailysummary"]').click();
    await expect(page.getByTestId('dss-title')).toHaveText('Daily Summary set-up');
    await page.getByTestId('dss-build').click();
    await expect(page.getByTestId('dss-note')).toContainText('is built');

    // A day with no refund: the sentence is not there.
    await page.locator('[data-nav="reports.sell"]').click();
    await page.locator('[data-testid="hub-list"] [data-nav="pos.report.summary"]').click();
    await expect(page.getByTestId('sum-sales')).toContainText('Net sales');
    await expect(page.getByTestId('sum-refunded')).toHaveCount(0);

    // The same day as the server writes it when the day had a refund (the figures are the ones the backend adds to the summary's content).
    await page.route('**/api/v1/daily-summary/*', async (r) => {
      if (r.request().method() !== 'GET') { await r.continue(); return; }
      const real = await r.fetch();
      const body = await real.json();
      body.result.content.sales.refundedGoods = 1000;
      body.result.content.sales.refundedTax = 75;
      body.result.content.sales.refundedTip = 50;
      await r.fulfill({ response: real, json: body });
    });
    await page.reload();
    await expect(page.getByTestId('sum-refunded')).toContainText(/After \D?1,000\.00 of goods refunded/);
    await expect(page.getByTestId('sum-refunded')).toContainText('75.00 of tax and');
    await expect(page.getByTestId('sum-refunded')).toContainText('50.00 of tips');
    await expect(page.getByTestId('sum-refunded')).toContainText('not taken off net sales');
  });
});
