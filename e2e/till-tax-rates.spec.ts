import { BrowserContext, Locator, Page, expect, test } from '@playwright/test';
import { contrastOf, newContext } from './helpers';
import { fits } from './phone-helpers';
import { api, branchRounds, figures, goOffline, makeItem, makeRate, newBill, openTill, ownerInApp, rates, readFigure, serverBill, standardRate, tap, waitForSync } from './till-tax-helpers';

/**
 * The till and the receipt follow the tax rates (FND-032, website work package 8) and the offline cash difference (FND-247 / FND-256, the website's half).
 *
 *  - The till prices a line with the rate of its item (and the item's own way of pricing, tax included or added), shows the tax by rate and the branch's Rounding line in the bill panel and in
 *    the pay box, and keeps working offline from the catalogue and the branch rule it has read. The SERVER stays the authority: what the till shows offline is an estimate, and these specs
 *    compare it with what the server stores after the sync.
 *  - A rate that changes on a date is applied by the device's own clock (Playwright's fake clock), and the time the till used is the time the operation is sent with.
 *  - The receipt shows the tax table and the Rounding line; a refund shows the part that was tax.
 *  - A cash amount above the balance is refused while the till has a connection and allowed offline (the server records the excess for a manager); the payment says what the till showed
 *    (`totalSeen`), and what the server says about the difference is shown to the cashier until they have read it.
 */


test.describe('The till follows the rates of its items (FND-032, work package 8)', () => {
  test('a bill with three rates, one of them inclusive, and an exempt item is the same offline and after the sync, and the server stores the same figures', async ({ page, context }) => {
    test.setTimeout(240_000);
    await ownerInApp(page);
    await standardRate(page);
    const zero = await makeRate(page, 'Zero', 0);
    const exempt = (await rates(page)).find((r) => r.isExempt)!.id;
    await makeItem(page, 'Bread', 500, { taxRateId: zero });
    await makeItem(page, 'Soap', 1075, { pricesIncludeTax: true });          // the default rate, price already includes the tax
    await makeItem(page, 'Cable', 2000);                                       // the default rate, tax added
    await makeItem(page, 'Water', 300, { taxRateId: exempt });
    await openTill(page);

    // Everything below is worked out by the till alone: the connection is gone before the first item is added.
    await goOffline(page, context);
    await newBill(page, 'Mixed');
    await tap(page, 'Bread', 2);
    await tap(page, 'Soap');
    await tap(page, 'Cable');
    await tap(page, 'Water');

    // The row of each item says how it is taxed: nothing for the company's default rate, "no tax" for a rate of 0 % and for Exempt.
    await expect(page.getByTestId('exempt-Bread')).toHaveText('no tax');
    await expect(page.getByTestId('exempt-Water')).toHaveText('no tax');
    await expect(page.getByTestId('exempt-Soap')).toHaveCount(0);
    await expect(page.getByTestId('rate-Soap')).toHaveCount(0);

    // Design example 5: 4,375.00 of items, 225.00 of tax (75.00 already in the prices, 150.00 added), 4,525.00 to pay.
    const bill = page.getByTestId('current-bill');
    await expect(bill.getByTestId('bill-total')).toContainText('4,525.00');
    const table = bill.getByTestId('bill-tax-summary');
    await expect(table.locator('tbody tr')).toHaveCount(3);
    expect(await figures(table.getByTestId('tax-row-Zero'))).toEqual(['1,000.00', '0.00', '1,000.00']);
    expect(await figures(table.getByTestId('tax-row-Exempt'))).toEqual(['300.00', '0.00', '300.00']);
    expect(await figures(table.getByTestId('tax-row-Std'))).toEqual(['3,000.00', '225.00', '3,225.00']);
    expect(await figures(table.getByTestId('bill-tax-summary-total'))).toEqual(['4,300.00', '225.00', '4,525.00']);
    await expect(table.getByTestId('tax-row-Std').locator('th')).toHaveText('Std 7.5%');
    await expect(table.getByTestId('tax-row-Exempt').locator('th')).toHaveText('Exempt');
    await expect(bill.getByTestId('bill-rounding')).toHaveCount(0);
    const estimate = { total: readFigure(await bill.getByTestId('bill-total').innerText()), balance: readFigure(await bill.getByTestId('bill-balance').innerText()) };

    // The connection returns: the server works the bill out again and its answer replaces the till's. It is the same.
    await context.setOffline(false);
    await waitForSync(page);
    await expect(bill.getByTestId('bill-total')).toContainText('4,525.00');
    expect(await figures(bill.getByTestId('bill-tax-summary').getByTestId('tax-row-Std'))).toEqual(['3,000.00', '225.00', '3,225.00']);

    const server = await serverBill(page, 'Mixed');
    expect([server.total, server.balance]).toEqual([estimate.total, estimate.balance]);
    expect([server.subtotal, server.taxTotal, server.taxIncludedTotal, server.roundingAdjustment]).toEqual([4375, 225, 75, 0]);
    expect(server.taxSummary.map((r) => [r.name, r.percent, r.isExempt, r.net, r.tax, r.gross])).toEqual([['Zero', 0, false, 1000, 0, 1000], ['Exempt', 0, true, 300, 0, 300], ['Std', 7.5, false, 3000, 225, 3225]]);

    // The pay box shows the same table; the receipt prints it, after the discounts and before the tip and the total.
    await page.getByTestId('pay').click();
    await expect(page.getByTestId('pay-due')).toContainText('4,525.00');
    expect(await figures(page.getByTestId('pay-tax-summary').getByTestId('tax-row-Std'))).toEqual(['3,000.00', '225.00', '3,225.00']);
    await page.getByTestId('pay-confirm').click();
    await expect(page.getByTestId('bill-status')).toHaveText('Paid');
    await page.getByTestId('receipt').click();
    const receipt = page.getByTestId('receipt-view');
    await expect(receipt.getByTestId('receipt-tax-summary')).toHaveText('Tax summary');
    await expect(receipt.getByTestId('receipt-tax-row-Std')).toHaveText(/3,000\.00\s*225\.00\s*3,225\.00/);
    await expect(receipt.getByTestId('receipt-tax-row-Zero')).toHaveText(/1,000\.00\s*0\.00\s*1,000\.00/);
    await expect(receipt.getByTestId('receipt-tax-total')).toHaveText(/4,300\.00\s*225\.00\s*4,525\.00/);
    await expect(receipt.getByTestId('receipt-rounding')).toHaveCount(0);
    await expect(receipt.getByTestId('receipt-total')).toContainText('4,525.00');
    expect(await receipt.innerText()).not.toMatch(/Std 7\.5% \(incl\.\)/);

    // The picture of the receipt (the share sheet and Download) is drawn from the same rows: a real PNG with a line for every row on screen, the tax table's included.
    const rowsOnScreen = await receipt.locator('> *').count();
    const download = page.waitForEvent('download');
    await page.getByTestId('receipt-download').click();
    const file = await (await download).createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of file) chunks.push(chunk as Buffer);
    const png = Buffer.concat(chunks);
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    const pixelsHigh = png.readUInt32BE(20);
    expect(pixelsHigh, 'the picture is as tall as the rows on screen need (22 px each, drawn twice as large)').toBeGreaterThanOrEqual(rowsOnScreen * 44);
  });

  test('a bill with one rate keeps the single Tax line it always had, and a bill from the company\'s default rate alone says so', async ({ page }) => {
    test.setTimeout(180_000);
    await ownerInApp(page);
    await standardRate(page);
    await makeItem(page, 'Plain', 1000);
    await openTill(page);
    await newBill(page, 'One rate');
    await tap(page, 'Plain');
    const bill = page.getByTestId('current-bill');
    await expect(bill.getByTestId('bill-total')).toContainText('1,075.00');
    await expect(bill.getByTestId('bill-tax-label')).toHaveText('Std (7.5%)');
    await expect(bill.getByTestId('bill-tax')).toContainText('75.00');
    await expect(bill.getByTestId('bill-tax-summary')).toHaveCount(0);
    await expect(bill.getByTestId('bill-rounding')).toHaveCount(0);
    await waitForSync(page);
    await expect(bill.getByTestId('bill-tax-label')).toHaveText('Std (7.5%)');
    await page.getByTestId('pay').click();
    await page.getByTestId('pay-confirm').click();
    await expect(page.getByTestId('bill-status')).toHaveText('Paid');
    await page.getByTestId('receipt').click();
    // The receipt has its tax by rate even for one rate: net, tax and gross.
    await expect(page.getByTestId('receipt-tax-row-Std')).toHaveText(/1,000\.00\s*75\.00\s*1,075\.00/);
  });

  test('a company that never set a tax has no mark on its items and a Tax line of 0%; only an Exempt item is marked', async ({ page }) => {
    test.setTimeout(180_000);
    await ownerInApp(page);
    const exempt = (await rates(page)).find((r) => r.isExempt)!.id;
    await makeItem(page, 'Plain', 100);
    await makeItem(page, 'Free', 100, { taxRateId: exempt });
    await openTill(page);
    await newBill(page, 'No tax set');
    await tap(page, 'Plain');
    const bill = page.getByTestId('current-bill');
    await expect(bill.getByTestId('bill-total')).toContainText('100.00');
    await expect(bill.getByTestId('bill-tax-label')).toContainText('(0%)');
    // The default rate is 0 % here: an item at it carries no mark (a company that changes nothing sees nothing new on its till).
    await expect(bill.getByTestId('exempt-Plain')).toHaveCount(0);
    await expect(bill.getByTestId('rate-Plain')).toHaveCount(0);
    await tap(page, 'Free');
    await expect(bill.getByTestId('exempt-Free')).toHaveText('no tax');
    await expect(bill.getByTestId('exempt-Plain')).toHaveCount(0);
    await expect(bill.getByTestId('bill-total')).toContainText('200.00');
  });

  test('a branch that rounds to 0.05 shows a Rounding line, offline from the rule it has read, and the server stores the same total; the tip is added after the rounding', async ({ page, context }) => {
    test.setTimeout(240_000);
    await ownerInApp(page);
    await standardRate(page);
    const zero = await makeRate(page, 'Zero', 0);
    await makeItem(page, 'Odd', 12.37, { taxRateId: zero });
    await branchRounds(page, 0.05);
    await openTill(page);

    await goOffline(page, context);
    await newBill(page, 'Rounded');
    await tap(page, 'Odd');
    const bill = page.getByTestId('current-bill');
    // Design example 11: a bill of 12.37 is charged 12.35, and the line says by how much.
    await expect(bill.getByTestId('bill-total')).toContainText('12.35');
    await expect(bill.getByTestId('bill-rounding-amount')).toHaveText(/^-.*0\.02$/);

    await context.setOffline(false);
    await waitForSync(page);
    await expect(bill.getByTestId('bill-total')).toContainText('12.35');
    await expect(bill.getByTestId('bill-rounding-amount')).toHaveText(/^-.*0\.02$/);
    const server = await serverBill(page, 'Rounded');
    expect([server.total, server.roundingAdjustment]).toEqual([12.35, -0.02]);

    // The pay box says it too; a tip of 2.00 is not rounded: 14.35.
    await page.getByTestId('pay').click();
    await expect(page.getByTestId('pay-due')).toContainText('12.35');
    await expect(page.getByTestId('pay-rounding')).toContainText('-');
    await expect(page.getByTestId('pay-rounding')).toContainText('0.02');
    await expect(page.getByTestId('pay-rounding')).toContainText('nearest 0.05');
    await page.getByTestId('pay-tip').fill('2');
    await expect(page.getByTestId('pay-amount')).toHaveValue('14.35');
    await page.getByTestId('pay-confirm').click();
    await expect(page.getByTestId('bill-status')).toHaveText('Paid');
    await expect(bill.getByTestId('bill-total')).toContainText('14.35');
    await page.getByTestId('receipt').click();
    const receipt = page.getByTestId('receipt-view');
    await expect(receipt.getByTestId('receipt-rounding')).toContainText('0.02');
    await expect(receipt.getByTestId('receipt-total')).toContainText('14.35');
    // Nothing is taxed (a rate of 0 %), so the receipt prints no tax table.
    await expect(receipt.getByTestId('receipt-tax-summary')).toHaveCount(0);
  });

  test('a rate that changes on a date is applied by the device\'s own clock, a line added after it is taxed at the new rate, the time used is the time sent, and the server\'s own answer replaces the estimate', async ({ page, context }) => {
    test.setTimeout(240_000);
    await ownerInApp(page);
    await standardRate(page);
    const shift = await makeRate(page, 'Shift', 5);
    const threeHours = 3 * 3600_000;
    const scheduled = await api(page, 'POST', `/api/v1/tax-rates/${shift}/versions`, { percent: 10, effectiveFromUtc: new Date(Date.now() + threeHours).toISOString() });
    expect(scheduled.status, JSON.stringify(scheduled.body).slice(0, 200)).toBe(201);
    await makeItem(page, 'Timed', 1000, { taxRateId: shift });
    await openTill(page);
    await newBill(page, 'Clock');
    await page.clock.install({ time: new Date() });

    await goOffline(page, context);
    await tap(page, 'Timed');                                                  // before the change: 5 %
    const bill = page.getByTestId('current-bill');
    await expect(bill.getByTestId('bill-total')).toContainText('1,050.00');
    await expect(bill.getByTestId('rate-Timed')).toHaveText('Shift 5%');

    // The device clock is four hours on: the change has started, and the next line is taxed at 10 %. It is another row, and another row in the tax table.
    await page.clock.setSystemTime(Date.now() + 4 * 3600_000);
    await page.getByTestId('product-Timed').click();
    await expect(bill.getByTestId('bill-total')).toContainText('2,150.00');
    await expect(bill.getByTestId('line-Timed')).toHaveCount(2);
    const rows = bill.getByTestId('bill-tax-summary').locator('tbody tr');
    await expect(rows).toHaveCount(2);
    expect(await figures(rows.nth(0))).toEqual(['1,000.00', '50.00', '1,050.00']);
    expect(await figures(rows.nth(1))).toEqual(['1,000.00', '100.00', '1,100.00']);
    await expect(rows.nth(0).locator('th')).toHaveText('Shift 5%');
    await expect(rows.nth(1).locator('th')).toHaveText('Shift 10%');

    // Back to the real time, and the connection returns. The operations are sent with the time the till priced each line at.
    await page.clock.setSystemTime(Date.now());
    const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/api/v1/sync'));
    await context.setOffline(false);
    const operations = ((await sent).postDataJSON() as { operations: { kind: string; createdAtUtc: string; payload: Record<string, unknown> }[] }).operations;
    const adds = operations.filter((o) => o.kind === 'order.line.add');
    expect(adds).toHaveLength(2);
    expect(Math.abs(Date.parse(adds[0]!.createdAtUtc) - Date.now())).toBeLessThan(10 * 60_000);
    expect(Date.parse(adds[1]!.createdAtUtc) - Date.parse(adds[0]!.createdAtUtc)).toBeGreaterThan(3.9 * 3600_000);
    // Nothing about tax travels with a line: the server decides the rate (Hard stop 2).
    for (const op of adds) expect(Object.keys(op.payload).filter((k) => /tax|rate|percent|total|price/i.test(k))).toEqual([]);

    // A device time four hours ahead is not believed by the server: it prices at its own clock (5 %), and its answer replaces the till's estimate. Whatever it says is what is stored and shown.
    await waitForSync(page);
    const server = await serverBill(page, 'Clock');
    expect(server.total).toBe(2100);
    await expect(bill.getByTestId('bill-total')).toContainText('2,100.00');
  });
});

test.describe('Cash above the balance: refused online, allowed offline and recorded (FND-256, FND-247)', () => {
  /** A bill of one item at 100 + 7.5 % = 107.50. */
  async function oneBill(page: Page, label: string): Promise<void> {
    await newBill(page, label);
    await tap(page, 'Alpha');
    await expect(page.getByTestId('bill-total')).toContainText('107.50');
    await waitForSync(page);
  }

  test('online, an amount above what the bill needs is refused in plain words and nothing is sent; the same amount offline is taken, sent with what the till showed, and the server\'s sentence is shown until it is read', async ({ page, context }) => {
    test.setTimeout(300_000);
    await ownerInApp(page);
    await standardRate(page);
    await makeItem(page, 'Alpha', 100);
    await openTill(page);
    await oneBill(page, 'Excess');
    // A tip already on the bill is part of what the till showed.
    await page.getByRole('button', { name: 'Tip', exact: true }).click();
    await page.getByTestId('tip-amount').fill('10');
    await page.getByTestId('tip-save').click();
    await waitForSync(page);
    await expect(page.getByTestId('bill-total')).toContainText('117.50');

    await page.getByTestId('pay').click();
    await page.getByTestId('pay-tip').fill('5');                                // a tip typed with this payment: 122.50 to take
    await expect(page.getByTestId('pay-amount')).toHaveValue('122.5');
    let payments = 0;
    page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/v1/sync') && (r.postData() ?? '').includes('payment.cash')) payments++; });

    // Online: more than 122.50 is refused where it is typed, and the button cannot send it.
    await page.getByTestId('pay-amount').fill('200');
    await expect(page.getByTestId('pay-over')).toContainText("That is more than the bill's balance");
    await expect(page.getByTestId('pay-over')).toContainText('122.50');
    await expect(page.getByTestId('pay-over')).toContainText('with the tip');
    await expect(page.getByTestId('pay-confirm')).toBeDisabled();
    await expect(page.getByTestId('pay-over-offline')).toHaveCount(0);
    expect(payments).toBe(0);
    // The button is off, but the till itself refuses too: the same press made another way (the page's own submit, reached through Angular's development-mode debug API) says no in the same words
    // and sends nothing (the store is the last line: every payment goes through the sync, which keeps whatever it is sent).
    await page.evaluate(async () => {
      const ng = (window as unknown as { ng?: { getComponent(el: Element): { submitPay(): Promise<void> } | null } }).ng;
      const till = document.querySelector('zp-pos-billing');
      if (!ng || !till) throw new Error('The till is not on screen, or the debug API is not there.');
      await ng.getComponent(till)!.submitPay();
    });
    await expect(page.getByTestId('pay-error')).toContainText("That is more than the bill's balance");
    await page.waitForTimeout(1000);
    expect(payments).toBe(0);
    // Giving change is another box: the amount stays what is owed.
    await page.getByTestId('pay-amount').fill('122.5');
    await expect(page.getByTestId('pay-over')).toHaveCount(0);
    await page.getByTestId('pay-tendered').fill('200');
    await expect(page.getByTestId('pay-change')).toContainText('77.50');
    await expect(page.getByTestId('pay-confirm')).toBeEnabled();

    // Offline: the connection goes while the box is open. The same 200 is allowed, and says what will happen to the excess.
    await page.getByTestId('pay-amount').fill('200');
    await expect(page.getByTestId('pay-over')).toBeVisible();
    await goOffline(page, context);
    await expect(page.getByTestId('pay-over')).toHaveCount(0);
    await expect(page.getByTestId('pay-over-offline')).toContainText('77.50');
    await expect(page.getByTestId('pay-over-offline')).toContainText('owed back to the customer');
    await expect(page.getByTestId('pay-confirm')).toBeEnabled();
    await page.getByTestId('pay-confirm').click();
    await expect(page.getByTestId('bill-status')).toHaveText('Paid');
    await expect(page.getByTestId('sync-pending')).toBeVisible();

    // The connection returns. The payment is sent with `totalSeen`: what the till showed before the tip typed with it, the tip already on the bill included.
    const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/api/v1/sync') && (r.postData() ?? '').includes('payment.cash'));
    await context.setOffline(false);
    const op = ((await sent).postDataJSON() as { operations: { kind: string; payload: Record<string, unknown> }[] }).operations.find((o) => o.kind === 'payment.cash')!;
    expect(op.payload['totalSeen']).toBe(117.5);
    expect(op.payload['amount']).toBe(200);
    expect(op.payload['tip']).toBe(5);
    await waitForSync(page);

    // The server kept the cash whole, says what it worked the bill out to, and the cashier is told until they say they have read it.
    const notice = page.getByTestId('sync-notice');
    await expect(notice).toHaveCount(1);
    await expect(notice.getByTestId('sync-notice-text')).toContainText('The server works this bill out as 117.50; 200.00 was taken. A manager has been told.');
    await expect(notice.getByTestId('sync-notice-text')).toContainText('Bill');
    await expect(page.getByTestId('price-difference')).toContainText(/so \S*77\.50 is owed back to the customer/);
    const server = await serverBill(page, 'Excess');
    expect(server.payments[0]).toMatchObject({ amount: 200, owedBack: 77.5 });
    expect(server.priceDifferences).toHaveLength(1);
    expect(server.priceDifferences[0]).toMatchObject({ kind: 'OwedBack', amount: 77.5, serverTotal: 117.5, taken: 200, status: 'Open' });
    // The notice stays when the person moves on to another screen, and goes when they have read it.
    await page.locator('[data-testid="main-nav"] [data-nav="dashboard"]').click();
    await expect(page).toHaveURL(/\/app\/dashboard/);
    await expect(page.getByTestId('sync-notice')).toHaveCount(1);
    await page.getByTestId('sync-notice-dismiss').click();
    await expect(page.getByTestId('sync-notice')).toHaveCount(0);
  });

  test('the refusal is not for part payments: a smaller amount is still a part payment, and a split into parts that add up is still taken', async ({ page }) => {
    test.setTimeout(240_000);
    await ownerInApp(page);
    await standardRate(page);
    await makeItem(page, 'Alpha', 100);
    await openTill(page);
    await oneBill(page, 'Parts');
    await page.getByTestId('pay').click();
    await page.getByTestId('pay-amount').fill('50');
    await expect(page.getByTestId('pay-over')).toHaveCount(0);
    await page.getByTestId('pay-confirm').click();
    await expect(page.getByTestId('bill-status')).toHaveText('PartiallyPaid');
    await expect(page.getByTestId('bill-balance')).toContainText('57.50');
    await page.getByTestId('pay').click();
    await expect(page.getByTestId('pay-amount')).toHaveValue('57.5');
    await page.getByTestId('pay-confirm').click();
    await expect(page.getByTestId('bill-status')).toHaveText('Paid');
    await waitForSync(page);
    expect(await page.getByTestId('sync-notice').count()).toBe(0);
    const server = await serverBill(page, 'Parts');
    expect([server.status, server.amountPaid, server.priceDifferences.length]).toEqual(['Paid', 107.5, 0]);
  });
});

test.describe('A refund shows its share of the tax (FND-032, FND-089 item 6)', () => {
  test('the refund window says how much of what was given back was tax, rate by rate, and the last refund takes what is left', async ({ page }) => {
    test.setTimeout(300_000);
    await ownerInApp(page);
    await standardRate(page);
    const zero = await makeRate(page, 'Zero', 0);
    const exempt = (await rates(page)).find((r) => r.isExempt)!.id;
    await makeItem(page, 'Bread', 500, { taxRateId: zero });
    await makeItem(page, 'Soap', 1075, { pricesIncludeTax: true });
    await makeItem(page, 'Cable', 2000);
    await makeItem(page, 'Water', 300, { taxRateId: exempt });
    await openTill(page);
    await newBill(page, 'Refunded');
    await tap(page, 'Bread', 2);
    await tap(page, 'Soap');
    await tap(page, 'Cable');
    await tap(page, 'Water');
    await waitForSync(page);
    await page.getByTestId('pay').click();
    await page.getByTestId('pay-confirm').click();
    await expect(page.getByTestId('bill-status')).toHaveText('Paid');

    // Design example 10: 225.00 of tax on 4,525.00; refunding 1,000.00 gives back 49.72, and the rest, 3,525.00, the remaining 175.28.
    await page.getByTestId('refund-open').click();
    const dialog = page.getByTestId('refund-dialog');
    await expect(dialog.getByTestId('refund-tax-summary')).toHaveCount(0);
    await dialog.getByTestId('refund-open-0').click();
    await expect(dialog.getByTestId('refund-tax-note')).toContainText("share of the bill's tax");
    await dialog.getByTestId('refund-amount').fill('1000');
    await dialog.getByTestId('refund-reason').fill('One loaf was stale');
    await dialog.getByTestId('refund-submit').click();
    await expect(dialog.getByTestId('refund-done')).toContainText('Refund of');
    await expect(dialog.getByTestId('refund-done')).toContainText('49.72 of it was tax.');
    await expect(dialog.getByTestId('refund-tax-summary')).toContainText('49.72');
    await expect(dialog.getByTestId('refund-tax-Std')).toContainText('Std 7.5%');
    await expect(dialog.getByTestId('refund-tax-Std')).toContainText('49.72');
    await expect(dialog.getByTestId('refund-refunded-tax-0')).toContainText('of which');
    await expect(dialog.getByTestId('refund-refunded-tax-0')).toContainText('49.72');

    await dialog.getByTestId('refund-open-0').click();
    await expect(dialog.getByTestId('refund-amount')).toHaveValue('3525');
    await dialog.getByTestId('refund-reason').fill('The rest is returned');
    await dialog.getByTestId('refund-submit').click();
    await expect(dialog.getByTestId('refund-done')).toContainText('175.28 of it was tax.');
    await expect(dialog.getByTestId('refund-tax-summary')).toContainText('225.00');
    const server = await serverBill(page, 'Refunded');
    expect(server.refundedTax).toBe(225);
    expect(server.refundTaxes.map((t) => [t.name, t.tax])).toEqual([['Std', 225]]);
  });

  test('a refund on a bill with no tax says nothing about tax', async ({ page }) => {
    test.setTimeout(240_000);
    await ownerInApp(page);
    await makeItem(page, 'Untaxed', 100);
    await openTill(page);
    await newBill(page, 'No tax');
    await tap(page, 'Untaxed');
    await waitForSync(page);
    await page.getByTestId('pay').click();
    await page.getByTestId('pay-confirm').click();
    await expect(page.getByTestId('bill-status')).toHaveText('Paid');
    await page.getByTestId('refund-open').click();
    const dialog = page.getByTestId('refund-dialog');
    await dialog.getByTestId('refund-open-0').click();
    await expect(dialog.getByTestId('refund-tax-note')).toHaveCount(0);
    await dialog.getByTestId('refund-amount').fill('40');
    await dialog.getByTestId('refund-reason').fill('Partly returned');
    await dialog.getByTestId('refund-submit').click();
    await expect(dialog.getByTestId('refund-done')).toContainText('Refund of');
    await expect(dialog.getByTestId('refund-done')).not.toContainText('tax');
    await expect(dialog.getByTestId('refund-tax-summary')).toHaveCount(0);
  });
});

test.describe('The till and the receipt look right (FND-032 work package 8)', () => {
  /**
   * A bill with two rates (one included in the price) and a Rounding line, paid offline with cash above the balance, so every new line of the screen is on show: the tax table and the
   * rounding in the bill panel and the pay box, the price difference under the totals and the notice at the top.
   */
  async function everythingOnShow(page: Page, context: BrowserContext): Promise<{ label: string }> {
    await standardRate(page);
    const reduced = await makeRate(page, 'Reduced', 5);
    const zero = await makeRate(page, 'Zero', 0);
    await makeItem(page, 'Bravo', 1000, { taxRateId: reduced });
    await makeItem(page, 'Charlie', 1075, { pricesIncludeTax: true });
    await makeItem(page, 'Odd', 12.37, { taxRateId: zero });
    await branchRounds(page, 0.05);
    await openTill(page);
    await newBill(page, 'Look');
    await tap(page, 'Bravo');
    await tap(page, 'Charlie');
    await tap(page, 'Odd');
    await expect(page.getByTestId('bill-total')).toContainText('2,137.35');
    await waitForSync(page);
    await goOffline(page, context);
    // On a phone the bill is a sheet that the bar at the bottom opens.
    if (await page.getByTestId('bill-bar-open').isVisible()) await page.getByTestId('bill-bar-open').click();
    await page.getByTestId('pay').click();
    await page.getByTestId('pay-amount').fill('3000');
    await expect(page.getByTestId('pay-over-offline')).toBeVisible();
    return { label: 'Look' };
  }

  async function readable(page: Page, theme: 'dark' | 'light', selectors: string[]): Promise<void> {
    const luminance = await page.evaluate(() => {
      for (let e: Element | null = document.querySelector('main h1') ?? document.body; e; e = e.parentElement) {
        const c = getComputedStyle(e).backgroundColor.match(/[\d.]+/g)!.map(Number);
        if ((c[3] ?? 1) > 0.9) return (0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!) / 255;
      }
      return 1;
    });
    expect(luminance < 0.5 ? 'dark' : 'light').toBe(theme);
    for (const selector of selectors) expect(await contrastOf(page, selector), `${theme}: ${selector}`).toBeGreaterThanOrEqual(4.5);
  }

  async function lookAtThem(page: Page, context: BrowserContext, theme: 'dark' | 'light'): Promise<void> {
    await everythingOnShow(page, context);
    // The pay box, open: the table, the rounding line, the offline note.
    await readable(page, theme, ['[data-testid="pay-tax-summary"] th', '[data-testid="pay-tax-summary"] td', '[data-testid="pay-rounding"]', '[data-testid="pay-over-offline"]', '[data-testid="pay-due"]']);
    await page.getByTestId('pay-confirm').click();
    await expect(page.getByTestId('bill-status')).toHaveText('Paid');
    await context.setOffline(false);
    await waitForSync(page);
    await expect(page.getByTestId('sync-notice')).toHaveCount(1);
    await expect(page.getByTestId('price-difference')).toBeVisible();
    await readable(page, theme, [
      '[data-testid="bill-tax-summary"] th', '[data-testid="bill-tax-summary"] td', '[data-testid="bill-tax-summary-total"] td', '[data-testid="bill-rounding"] dt', '[data-testid="bill-rounding-amount"]',
      '[data-testid="price-difference"]', '[data-testid="sync-notice-text"]', '[data-testid="sync-notice-dismiss"]', '[data-testid^="rate-Bravo"]'
    ]);
  }

  test('in a dark and a light company the new lines of the till meet 4.5 to 1', async ({ page, context, browser }) => {
    test.setTimeout(420_000);
    await ownerInApp(page);                                                      // a bar is dark
    await lookAtThem(page, context, 'dark');
    const light = await newContext(browser);
    await ownerInApp(light.page, 'Restaurant');                                 // a restaurant is light
    await lookAtThem(light.page, light.context, 'light');
    await light.context.close();
  });

  test('on a 390 px phone nothing is wider than the screen: the till with its tax table, the pay box, the notice and the shared receipt page', async ({ page, context, browser }) => {
    test.setTimeout(420_000);
    await ownerInApp(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await everythingOnShow(page, context);
    await fits(page, 'the pay box');
    const inside = async (locator: Locator, what: string): Promise<void> => {
      const box = (await locator.boundingBox())!;
      expect(box.x, what).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, what).toBeLessThanOrEqual(390.5);
    };
    await inside(page.getByTestId('pay-tax-summary'), 'the table in the pay box');
    await page.getByTestId('pay-confirm').click();
    await expect(page.getByTestId('bill-status')).toHaveText('Paid');
    await context.setOffline(false);
    await waitForSync(page);
    await expect(page.getByTestId('sync-notice')).toHaveCount(1);
    await fits(page, 'the till with the notice');
    await inside(page.getByTestId('sync-notice'), 'the notice');
    await inside(page.getByTestId('bill-tax-summary'), 'the table in the bill');
    await inside(page.getByTestId('price-difference'), 'the price difference');

    await page.getByTestId('receipt').click();
    await expect(page.getByTestId('receipt-tax-summary')).toBeVisible();
    await fits(page, 'the receipt');
    await inside(page.getByTestId('receipt-view'), 'the receipt');

    // The page a customer opens from the receipt's link, with no sign-in, shows the same table.
    const server = await serverBill(page, 'Look');
    const receipt = (await api(page, 'GET', `/api/v1/orders/${server.id}/receipt`)).body.result as { shareToken: string; taxSummary: unknown[] };
    expect(receipt.taxSummary.length).toBeGreaterThan(1);
    const customer = await newContext(browser);
    await customer.page.setViewportSize({ width: 390, height: 844 });
    await customer.page.goto(`/r/${receipt.shareToken}`);
    await expect(customer.page.getByTestId('receipt-tax-summary')).toBeVisible();
    await expect(customer.page.getByTestId('receipt-tax-row-Reduced')).toHaveText(/1,000\.00\s*50\.00\s*1,050\.00/);
    await expect(customer.page.getByTestId('receipt-rounding')).toContainText('0.02');
    await fits(customer.page, 'the shared receipt page');
    await customer.context.close();
  });
});
