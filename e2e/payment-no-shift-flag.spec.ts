import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { addPinStaff, openActivityLog, personOnTheirOwnScreen, roleIdOf } from './controls-helpers';
import { makeBill } from './price-difference-helpers';
import { api, makeItem, ownerInApp } from './till-tax-helpers';

/**
 * A payment that reaches the server from a till's queue with no shift of that person's open (FND-100 item 2 changed, backend batch B3b): it is kept, left out of every drawer count, and flagged four
 * ways, three of which have a screen of their own on the website: a notice for the owner and the managers who review shifts (never for the person who took it) that leads to Payments History, the
 * Daily Sales report by terminal under "No shift recorded", and Loss Prevention's rule with the server's own title. The website's till cannot make such a payment (it does not open without a shift),
 * so the payment is sent the way a till that was offline sends it. The same answer for a bill the first cash already closed is the backend's own test.
 */
test.describe('A payment taken with no shift open', () => {
  test('it is recorded and flagged: a notice with a link to Payments History, a row under "No shift recorded" in Daily Sales by terminal, an alert from its Loss Prevention rule, and plain words in the Activity log', async ({ page, browser }) => {
    test.setTimeout(360_000);
    const who = await ownerInApp(page);
    await makeItem(page, 'Soda', 1000);
    const cashierCode = await addPinStaff(page, 'Cash Ier', await roleIdOf(page, 'cashier'), '7391');
    const cashier = await personOnTheirOwnScreen(browser, who.slug, cashierCode, '7391');
    const cp = cashier.page;

    // The cashier has never started a shift; the bill is theirs; the payment arrives from their queue.
    const orderId = await makeBill(cp, 'No shift bill', [['Soda', 1]]);
    const sent = await api(cp, 'POST', '/api/v1/sync', {
      operations: [{ clientOperationId: randomUUID(), kind: 'payment.cash', payload: { orderId, method: 'Cash', amount: 1000, tip: 0, cashTendered: 1000, totalSeen: 1000, idempotencyKey: `off-${randomUUID()}` } }]
    });
    expect(sent.status, JSON.stringify(sent.body).slice(0, 300)).toBe(200);
    expect(sent.body.result.results[0].outcome, JSON.stringify(sent.body.result.results[0]).slice(0, 300)).toBe('applied');
    const shift = await api(cp, 'GET', '/api/v1/pos/shifts/current');
    expect(shift.body.result ?? null).toBeNull();                                            // nothing was opened for them: the payment is in no drawer
    await cashier.context.close();

    // The owner is told, and the notice leads to Payments History, where the payment is.
    const notice = page.getByTestId('notice-A payment was taken with no shift open');
    await expect(async () => {
      await page.goto('/app/dashboard');
      await page.getByTestId('notices-bell').click();
      await expect(notice).toBeVisible({ timeout: 3000 });
    }).toPass({ timeout: 40_000 });
    await expect(notice).toContainText('Cash Ier');
    await expect(notice).toContainText('1,000.00');
    await notice.click();
    await expect(page).toHaveURL(/\/app\/pos\/reports\/payments-history$/);
    await expect(page.getByTestId('report-table')).toContainText('1,000.00');

    // The filter for a card or transfer typed in offline is in the list, and asks the server for it; this payment is cash, so it is not among them.
    await expect(page.getByTestId('filter-flag').locator('option[value="offline"]')).toHaveText('Card or transfer typed in offline (not checked with the terminal)');
    await page.getByTestId('filter-flag').selectOption('offline');
    const asked = page.waitForRequest((r) => r.url().includes('payments-history') && r.url().includes('flag=offline'));
    await page.getByTestId('filter-apply').click();
    await asked;
    await expect(page.getByTestId('report-table')).not.toContainText('1,000.00');

    // Daily Sales by terminal puts it on its own row, and the row says why.
    await page.goto('/app/pos/reports/daily-sales');
    await page.getByTestId('filter-view').selectOption('terminal');
    await page.getByTestId('filter-apply').click();
    await expect(page.getByTestId('report-table')).toContainText('No shift recorded');
    await expect(page.getByTestId('report-table')).toContainText('1,000.00');

    // Loss Prevention has the rule with the server's own words, and finds the payment when the rules are run.
    await page.goto('/app/head-office/loss-prevention');
    await page.getByTestId('lp-tab-rules').click();
    await expect(page.getByTestId('lp-rule-payment_no_shift')).toContainText('A payment taken with no shift open');
    await expect(page.getByTestId('lp-rule-payment_no_shift')).toContainText('the money is recorded and in no shift\'s cash count');
    await page.getByTestId('lp-check-now').click();
    await expect(page.getByTestId('lp-rules-note')).toContainText('new alert');
    await page.getByTestId('lp-tab-alerts').click();
    const alert = page.getByTestId('lp-alert-payment_no_shift');
    await expect(alert).toContainText('Cash Ier');
    await expect(alert).toContainText('A payment taken with no shift open');

    // The Activity log says it in plain words, with the code beneath.
    await openActivityLog(page, 'pos.payment');
    await expect(page.getByTestId('audit-table')).toContainText('pos.payment.taken_without_shift');
    await expect(page.getByTestId('audit-table').getByTestId('audit-words').first()).toHaveText('A payment was taken with no shift open');
  });
});
