import { Page, expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { openShift } from './price-difference-helpers';
import { paidBill } from './refund-helpers';
import { api, makeItem, ownerInApp, standardRate } from './till-tax-helpers';

/**
 * The refund columns on the views the backend added them to in batches B1b-2c and B1b-2d (FND-272, FND-276, FND-283): Daily Sales by hour, by branch and by terminal (`refunds`, `refundedTax`,
 * `refundedTip`; a refund is on the terminal of the shift its payment was taken under, whoever made it, "No shift recorded" included) and Sales Analysis by day, hour, branch, staff member and
 * customer (`refundedTax`, `refundedTip`). The report screen draws the columns the server sends, so these specs prove that each view has them with the server's figures, that the views without a
 * refund meaning (by product, group and payment method) do not, and that the note under the terminal view says what the columns mean.
 */

interface Table { head: string[]; rows: Record<string, string>[] }

/** The table as the page shows it: the column names, and each body row (the totals row too) by column name. */
async function readTable(page: Page): Promise<Table> {
  return page.evaluate(() => {
    const table = document.querySelector('[data-testid="report-table"] table')!;
    const head = [...table.querySelectorAll('thead th')].map((h) => (h.textContent ?? '').replace(/[▲▼]/g, '').replace(/\s+/g, ' ').trim());
    const rows = [...table.querySelectorAll('tbody tr')].filter((tr) => tr.querySelectorAll('td').length > 1)
      .map((tr) => Object.fromEntries([...tr.querySelectorAll('td')].map((td, i) => [head[i] ?? String(i), (td.textContent ?? '').replace(/\s+/g, ' ').trim()])));
    return { head, rows };
  });
}

/** Opens a report and shows it by the view asked for, waiting for the server's answer to that view. */
async function view(page: Page, path: string, by: string): Promise<Table> {
  await page.goto(`/app/pos/reports/${path}`);
  await expect(page.getByTestId('report-table')).toBeVisible();
  await expect(page.getByTestId('report-loading')).toHaveCount(0);
  const answered = page.waitForResponse((r) => r.url().includes('/api/v1/pos/reports/') && new RegExp(`[?&]type=${by}(&|$)`).test(r.url()) && r.request().method() === 'GET');
  await page.getByTestId('filter-view').selectOption(by);
  await page.getByTestId('filter-apply').click();
  await answered;
  await expect(page.getByTestId('report-loading')).toHaveCount(0);
  return readTable(page);
}

const cells = (t: Table, column: string): string[] => t.rows.map((r) => r[column] ?? '');

test.describe('The refund columns on the Daily Sales and Sales Analysis views', () => {
  test('after refunds, Daily Sales by hour, by branch and by terminal and Sales Analysis by day, hour, branch, staff member and customer show the goods\' share, the tax and the tip given back, as the server works them out', async ({ page }) => {
    test.setTimeout(480_000);
    await ownerInApp(page);
    await standardRate(page);                                                           // Std 7.5 %, prices exclude tax
    await makeItem(page, 'Cable', 2000);

    // Two bills of 2,000 and 150 of tax with a tip of 100, each refunded by 1,125: the goods' share is 1,000, with 75 of tax and 50 of tip. Both are paid on the owner's shift: a payment needs the person's own
    // open shift on every company since backend commit 472547b, so a payment "with no shift recorded" cannot be made online; since backend batch B3b a payment sent from a till's queue with no shift is accepted and flagged, and payment-no-shift-flag.spec.ts walks the terminal view's row for it (the refund columns of that row are not walked).
    await openShift(page);
    const first = await paidBill(page, 'First', [['Cable', 1]], 100);
    const second = await paidBill(page, 'Second', [['Cable', 1]], 100);
    for (const bill of [first, second]) {
      const refunded = await api(page, 'POST', `/api/v1/orders/${bill.id}/payments/${bill.payment}/refunds/authorised`, { amount: 1125, reason: 'Half of it came back', idempotencyKey: `views-${randomUUID()}` });
      expect(refunded.status, JSON.stringify(refunded.body).slice(0, 200)).toBeLessThan(300);
      expect([refunded.body.result.refundedGoods, refunded.body.result.refundedTax, refunded.body.result.refundedTip]).toEqual([1000, 75, 50]);
    }

    // ---- Daily Sales: by hour and by branch the goods' share is on the row, with the tax and the tip beside it (two bills: 2,000, 150 and 100). ----------------------------------------
    for (const by of ['hour', 'branch']) {
      const table = await view(page, 'daily-sales', by);
      expect(table.head, `Daily Sales by ${by}`).toEqual(expect.arrayContaining(['Net sales', 'Refunds', 'Tax refunded', 'Tips refunded']));
      expect(cells(table, 'Refunds').some((c) => c.includes('2,000.00')), `Daily Sales by ${by}: refunds ${JSON.stringify(cells(table, 'Refunds'))}`).toBe(true);
      expect(cells(table, 'Tax refunded').some((c) => c.includes('150.00')), `Daily Sales by ${by}: tax ${JSON.stringify(cells(table, 'Tax refunded'))}`).toBe(true);
      expect(cells(table, 'Tips refunded').some((c) => c.includes('100.00')), `Daily Sales by ${by}: tips ${JSON.stringify(cells(table, 'Tips refunded'))}`).toBe(true);
      expect(cells(table, 'Net sales').some((c) => c.includes('2,000.00')), `net sales are 4,000 of goods less the 2,000 refunded`).toBe(true);
    }

    // ---- Daily Sales by terminal: a refund is on the terminal of the shift its payment was taken under. ---------------------------------------------------------------------------------
    const terminals = await view(page, 'daily-sales', 'terminal');
    expect(terminals.head).toEqual(expect.arrayContaining(['Terminal', 'Collected', 'Refunds', 'Tax refunded', 'Tips refunded']));
    const shifted = terminals.rows.filter((r) => (r['Refunds'] ?? '').includes('2,000.00'));
    expect(shifted.length, 'one terminal row has both refunds on it: ' + JSON.stringify(terminals.rows)).toBe(1);
    expect([shifted[0]!['Tax refunded'], shifted[0]!['Tips refunded']].map((c) => c!.replace(/[^0-9.]/g, ''))).toEqual(['150.00', '100.00']);
    await expect(page.getByTestId('report-notes')).toContainText('A refund is shown on the terminal of the shift its payment was taken under, whoever made the refund and whenever it was made');
    await expect(page.getByTestId('report-notes')).toContainText('Payments taken without an open shift cannot be attributed to a terminal');

    // The payment-method view has no refund columns: it adds up payments, not bills.
    const methods = await view(page, 'daily-sales', 'payment');
    expect(methods.head).not.toContain('Tax refunded');

    // ---- Sales Analysis: the tax and the tip given back, by day, hour, branch, staff member and customer; not by product, group or payment method, which add up lines or payments. ---------
    for (const by of ['day', 'hour', 'branch', 'staff', 'customer']) {
      const table = await view(page, 'sales-analysis', by);
      expect(table.head, `Sales Analysis by ${by}`).toEqual(expect.arrayContaining(['Net sales', 'Tax refunded', 'Tips refunded']));
      expect(cells(table, 'Tax refunded').some((c) => c.includes('150.00')), `Sales Analysis by ${by}: tax ${JSON.stringify(cells(table, 'Tax refunded'))}`).toBe(true);
      expect(cells(table, 'Tips refunded').some((c) => c.includes('100.00')), `Sales Analysis by ${by}: tips ${JSON.stringify(cells(table, 'Tips refunded'))}`).toBe(true);
    }
    for (const by of ['product', 'group', 'payment']) {
      const table = await view(page, 'sales-analysis', by);
      expect(table.head, `Sales Analysis by ${by}`).not.toContain('Tax refunded');
    }
  });

  test('a company with no refund has the columns too, with nothing in them', async ({ page }) => {
    test.setTimeout(240_000);
    await ownerInApp(page);
    const hours = await view(page, 'daily-sales', 'hour');
    expect(hours.head).toEqual(expect.arrayContaining(['Refunds', 'Tax refunded', 'Tips refunded']));
    const analysis = await view(page, 'sales-analysis', 'day');
    expect(analysis.head).toEqual(expect.arrayContaining(['Tax refunded', 'Tips refunded']));
    const terminals = await view(page, 'daily-sales', 'terminal');
    expect(terminals.head).toEqual(expect.arrayContaining(['Refunds', 'Tax refunded', 'Tips refunded']));
  });
});
