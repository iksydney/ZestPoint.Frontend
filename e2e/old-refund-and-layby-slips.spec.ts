import { Page, expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { PASSWORD, newContext } from './helpers';
import { makeBill, openShift } from './price-difference-helpers';
import { openRefund, paidBill } from './refund-helpers';
import { api, makeItem, ownerInApp } from './till-tax-helpers';

/**
 * The slips the backend's batch B1b-2d added (FND-279, FND-272b; the website's half in FND-283):
 *  - a bill lists its refunds (`OrderDto.refunds[]`: id, amount, when, whether a slip exists), so a refund made before slips existed shows in the refund window with **Make its slip**, which asks for it
 *    (`GET orders/{id}/refunds/{refundId}/slip`; the server makes it once and keeps it);
 *  - cancelling a layby that gives money back answers with one slip for each payment that went back (`LaybyDto.refundSlips[]`), shown at once on the Laybys screen to print and share, and none when
 *    nothing went back.
 * The end-to-end set-up has no way to make a refund "from before slips existed", so that one is shown by changing only the bill's own answer (the refund is listed with no slip, the slip list is empty);
 * the slip it then asks for is the real one from the real server.
 */

interface RefundOf { id: string; amount: number; madeAtUtc: string; hasSlip: boolean }

test.describe('The slip of a refund made before slips existed', () => {
  test('the refund window lists the refund with no slip, Make its slip asks the server for it and shows it, a refusal is shown in the server\'s words, and a refund that has its slip is not offered one', async ({ page }) => {
    test.setTimeout(420_000);
    await ownerInApp(page);
    await makeItem(page, 'Cable', 2000);
    await openShift(page);
    const bill = await paidBill(page, 'Old refund', [['Cable', 1]], 0);
    const refunded = await api(page, 'POST', `/api/v1/orders/${bill.id}/payments/${bill.payment}/refunds/authorised`, { amount: 500, reason: 'A scratch on it', idempotencyKey: `old-${randomUUID()}` });
    expect(refunded.status, JSON.stringify(refunded.body).slice(0, 200)).toBeLessThan(300);
    const real = (await api(page, 'GET', `/api/v1/orders/${bill.id}`)).body.result as { refunds: RefundOf[]; refundSlips: { id: string; number: number }[] };
    expect(real.refunds.length).toBe(1);
    expect(real.refunds[0]).toMatchObject({ amount: 500, hasSlip: true });             // the server lists the refund, with its slip
    const refund = real.refunds[0]!;

    // As the bill is for a refund that has its slip: nothing to make.
    await openRefund(page, 'Old refund');
    await expect(page.getByTestId(`refund-no-slip-${refund.id}`)).toHaveCount(0);
    await expect(page.getByTestId('refund-slips')).toContainText('Slip');
    await page.getByTestId('refund-close').click();

    // The bill as the server would have it for a refund made before slips existed: listed, with no slip.
    let refuse = false;
    await page.route(new RegExp(`/api/v1/orders/${bill.id}$`), async (route) => {
      if (route.request().method() !== 'GET') { await route.continue(); return; }
      const answer = await route.fetch();
      const body = await answer.json();
      body.result.refunds = body.result.refunds.map((r: RefundOf) => ({ ...r, hasSlip: false }));
      body.result.refundSlips = [];
      await route.fulfill({ response: answer, json: body });
    });
    await page.route(new RegExp(`/api/v1/orders/${bill.id}/refunds/${refund.id}/slip$`), async (route) => {
      if (refuse) await route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ successful: false, message: 'You may not hold the slips of this bill.' }) });
      else await route.continue();
    });
    await openRefund(page, 'Old refund');
    const row = page.getByTestId(`refund-no-slip-${refund.id}`);
    await expect(row).toContainText('500.00');
    await expect(row).toContainText('made before refund slips existed, so it has no slip yet');
    await expect(page.getByTestId('refund-slip-toggle-' + real.refundSlips[0]!.number)).toHaveCount(0);

    // Refused: the server's sentence is shown, the refund is still listed, nothing was made.
    refuse = true;
    await page.getByTestId(`refund-make-slip-${refund.id}`).click();
    await expect(page.getByTestId('refund-slip-problem')).toHaveText('You may not hold the slips of this bill.');
    await expect(row).toBeVisible();
    await expect(page.getByTestId(`refund-make-slip-${refund.id}`)).toBeEnabled();

    // Asked again, the server answers: the slip is listed, shown at once with Print and Share, and the refund is no longer offered one.
    refuse = false;
    await page.getByTestId(`refund-make-slip-${refund.id}`).click();
    await expect(page.getByTestId('refund-slip-notice')).toContainText('The slip of the refund of');
    await expect(page.getByTestId('refund-slip-notice')).toContainText(`slip ${real.refundSlips[0]!.number}`);
    await expect(page.getByTestId('refund-slip-problem')).toHaveCount(0);
    await expect(row).toHaveCount(0);
    await expect(page.getByTestId(`refund-slip-${real.refundSlips[0]!.number}`)).toBeVisible();
    await expect(page.getByTestId('slip-print')).toBeVisible();
    await expect(page.getByTestId('refund-slips')).toContainText('A scratch on it');   // the reason is on the screen of the person who holds the slip, as ever
  });
});

/** A layby for 10,000 with a customer on the bill, two cash payments (3,000 and 1,000) taken on it, made through the API. Answers the layby and its bill. */
async function layby(page: Page, label: string, payments: readonly number[]): Promise<{ id: string; orderId: string }> {
  const customer = await api(page, 'POST', '/api/v1/customers', { name: `Ada ${label}`, phone: `0803${Math.floor(1000000 + Math.random() * 8999999)}` });
  expect(customer.status, JSON.stringify(customer.body).slice(0, 200)).toBeLessThan(300);
  const orderId = await makeBill(page, label, [['Sofa', 1]]);
  const attached = await api(page, 'PUT', `/api/v1/orders/${orderId}/customer`, { customerId: customer.body.result.id, rowVersion: null });
  expect(attached.status, JSON.stringify(attached.body).slice(0, 200)).toBeLessThan(300);
  const started = await api(page, 'POST', '/api/v1/laybys', { orderId });
  expect(started.status, JSON.stringify(started.body).slice(0, 200)).toBeLessThan(300);
  for (const amount of payments) {
    const paid = await api(page, 'POST', `/api/v1/orders/${orderId}/payments`, { method: 'Cash', amount, tip: 0, cashTendered: amount, token: null, idempotencyKey: `lb-${randomUUID()}`, rowVersion: null });
    expect(paid.status, JSON.stringify(paid.body).slice(0, 200)).toBeLessThan(300);
  }
  return { id: started.body.result.id as string, orderId };
}

test.describe('Cancelling a layby gives a slip for each payment that went back', () => {
  test('the slips are shown at once to print and share, one for each payment, the link of one can be switched off, they are on the bill afterwards; a cancel that gives nothing back shows none', async ({ page, browser }) => {
    test.setTimeout(540_000);
    const who = await ownerInApp(page);
    await makeItem(page, 'Sofa', 10000);
    await openShift(page);
    const sofaOne = await layby(page, 'Sofa one', [3000, 1000]);

    await page.goto('/app/pos/laybys');
    await page.getByTestId('lb-cancel-Ada Sofa one').click();
    await page.getByTestId('lb-reason').fill('Changed her mind');
    await page.getByTestId('auth-mode-password').click();
    await page.getByTestId('auth-email').fill(who.email);
    await page.getByTestId('auth-password').fill(PASSWORD);
    await page.getByTestId('lb-cancel-confirm').click();

    // The notice says what to give back, and that the slips are ready; the slips are on screen, one for each payment that went back (the newer payment first, as it is refunded).
    await expect(page.getByTestId('lb-notice')).toContainText('Give Ada Sofa one back 4000');
    await expect(page.getByTestId('lb-notice')).toContainText('Its 2 refund slips are ready to print or share.');
    await expect(page.getByTestId('lb-slips-intro')).toContainText('2 payments went back, so there are 2 slips, one for each.');
    const slips = page.locator('[data-testid^="lb-slip-"]:not([data-testid="lb-slip-notice"]):not([data-testid="lb-slip-problem"])');
    await expect(slips).toHaveCount(2);
    const first = slips.nth(0);
    const second = slips.nth(1);
    await expect(first).toContainText('1,000.00');
    await expect(second).toContainText('3,000.00');
    for (const slip of [first, second]) {
      await expect(slip.getByTestId('slip-print')).toBeVisible();                       // print, share and the rest are the ordinary refund slip's
      await expect(slip.getByTestId('slip-qr')).toBeVisible();
      await expect(slip.getByTestId('slip-whatsapp')).toBeVisible();
      await expect(slip.getByTestId('slip-view').getByTestId('slip-reason')).toContainText('Layby #1 cancelled: Changed her mind');   // the reason, on the screen of the person who cancelled
      await expect(slip.getByTestId('slip-tax')).toHaveCount(0);                        // no sale was made: no tax and no tip on a layby's slip
      await expect(slip.getByTestId('slip-tip')).toHaveCount(0);
    }

    // The customer's page for the first slip works, and a manager switches that link off: the page then says it is not valid, and the other slip's link still works.
    const link = async (n: number): Promise<string> => (await slips.nth(n).getByTestId('slip-qr').getAttribute('data-link'))!;
    const firstLink = await link(0);
    const secondLink = await link(1);
    const customer = await newContext(browser);
    await customer.page.goto(firstLink);
    await expect(customer.page.getByTestId('public-refund-slip')).toBeVisible();
    await first.getByTestId('slip-switch-off').click();
    await first.getByTestId('slip-switch-off-confirm').click();
    await expect(page.getByTestId('lb-slip-notice')).toContainText('is switched off. The slip can still be printed from here.');
    await customer.page.goto(firstLink);
    await expect(customer.page.getByTestId('public-refund-slip-error')).toContainText('This refund slip link is not valid');
    await customer.page.goto(secondLink);
    await expect(customer.page.getByTestId('public-refund-slip')).toBeVisible();
    await customer.context.close();
    await page.getByTestId('lb-slips-close').click();
    await expect(page.getByTestId('lb-slips')).toHaveCount(0);

    // Afterwards the bill holds them like any bill's slips (the answer to the cancellation is the only one that carries them on the layby itself). No website screen lists a cancelled layby's bill
    // (My Sales does not: it is not a sale), so they cannot be opened again from a screen: logged (see the findings), and the manual says to print or share them when they are shown.
    const bill = (await api(page, 'GET', `/api/v1/orders/${sofaOne.orderId}`)).body.result as { refundSlips: { amount: number }[]; refunds: { hasSlip: boolean }[] };
    expect(bill.refundSlips.map((s) => s.amount).sort((a, b) => a - b)).toEqual([1000, 3000]);
    expect(bill.refunds.map((r) => r.hasSlip)).toEqual([true, true]);
    await page.goto('/app/pos/my-sales');
    await page.getByTestId('filter-search').fill('Sofa one');
    await page.getByTestId('filter-apply').click();
    await expect(page.getByTestId('report-table')).toContainText('Nothing matches these filters.');

    // A company that keeps all of it: nothing goes back, so there is no slip and the notice says so.
    await page.goto('/app/settings/operations');
    await page.getByTestId('layby-fee').fill('100');
    await page.getByTestId('settings-save').click();
    await expect(page.getByTestId('settings-msg')).toHaveText('Saved.');
    await layby(page, 'Sofa two', [3000]);
    await page.goto('/app/pos/laybys');
    await page.getByTestId('lb-cancel-Ada Sofa two').click();
    await page.getByTestId('lb-reason').fill('Changed her mind too');
    await page.getByTestId('auth-mode-password').click();
    await page.getByTestId('auth-email').fill(who.email);
    await page.getByTestId('auth-password').fill(PASSWORD);
    await page.getByTestId('lb-cancel-confirm').click();
    await expect(page.getByTestId('lb-notice')).toHaveText('Layby #2 cancelled. Nothing is refunded.');
    await expect(page.getByTestId('lb-slips')).toHaveCount(0);
  });
});
