import { Browser, Page, expect, test } from '@playwright/test';
import { newContext } from './helpers';
import { cancelLayby, layby } from './layby-helpers';
import { addPinStaff, pinSignIn } from './refund-helpers';
import { makeItem, ownerInApp } from './till-tax-helpers';

/**
 * FND-307 item 0 (owner's answer, 2026-12-06: "Add a Refund slips button"). The slips of a cancelled layby were shown only in the window that opens when it is cancelled, and gone once that was closed.
 * A cancelled layby's row on Customers, Laybys now has **Refund slips** for a person who holds the refund right: it reads the layby's bill (`GET orders/{id}`, whose `refundSlips` and `refunds` are the
 * slips and refunds of the payments that went back) and shows the same slips again, with the same Print, Share, Download, QR code and switch-off. Nothing is stubbed except where a spec says so:
 * the layby, its payments, its cancellation and its slips are the real server's.
 */

// A button or box that is not there fails in 30 seconds instead of waiting for the end of the test (these tests are about things that may be missing).
test.use({ actionTimeout: 30_000 });

const BILL = (orderId: string): RegExp => new RegExp(`/api/v1/orders/${orderId}$`);

/** The slips and the amounts they show, as the window lists them. */
const slipRows = (page: Page) => page.locator('[data-testid^="lb-slip-"]:not([data-testid="lb-slip-notice"]):not([data-testid="lb-slip-problem"])');

/** A customer's browser reading the slip's link without signing in; the page says whether the link still works. */
async function linkWorks(browser: Browser, link: string): Promise<boolean> {
  const customer = await newContext(browser);
  try {
    await customer.page.goto(link);
    // The page's frame is always there; the slip itself, or the page's sentence that the link is not valid, is what it ends with.
    await expect(customer.page.getByTestId('slip-view').or(customer.page.getByTestId('public-refund-slip-error'))).toBeVisible();
    return (await customer.page.getByTestId('slip-view').count()) > 0;
  } finally { await customer.context.close(); }
}

test.describe('The slips of a cancelled layby can be opened again from its row (FND-307 item 0)', () => {
  test('Refund slips shows the same slips again with Print, Share, Download, the link and its switch-off; reading the bill is shown while it is slow and a failed read says so and can be tried again; the switched-off link stays off', async ({ page, browser }) => {
    test.setTimeout(600_000);
    // A device that can open its share sheet (a desktop browser has none): the slip's Share button is then offered.
    await page.addInitScript(() => {
      (navigator as unknown as { canShare: () => boolean }).canShare = () => true;
      (navigator as unknown as { share: (d: unknown) => Promise<void> }).share = async () => undefined;
    });
    const who = await ownerInApp(page);
    await makeItem(page, 'Sofa', 10000);
    const sofa = await layby(page, 'Sofa one', [3000, 1000]);
    await cancelLayby(page, who, 'Sofa one', 'Changed her mind');

    // At the cancel the window opens at once, as it did. What it shows is noted, to compare with what the row's button shows later.
    await expect(slipRows(page)).toHaveCount(2);
    const link = async (n: number): Promise<string> => (await slipRows(page).nth(n).getByTestId('slip-qr').getAttribute('data-link'))!;
    const shownAtCancel = [await link(0), await link(1)];
    await page.getByTestId('lb-slips-close').click();
    await expect(page.getByTestId('lb-slips')).toHaveCount(0);

    // The row of the cancelled layby has the button; a layby that is still active has none.
    await page.getByTestId('lb-status').selectOption('Cancelled');
    const button = page.getByTestId('lb-view-slips-Ada Sofa one');
    await expect(button).toBeVisible();
    await expect(button).toHaveText('Refund slips');

    // The bill's read is slow: the window says it is reading, and claims nothing about slips until the answer comes.
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    setTimeout(release, 45_000).unref();                                                  // a failing test never leaves the held request hanging
    await page.route(BILL(sofa.orderId), async (route) => {
      if (route.request().method() !== 'GET') { await route.continue(); return; }
      await gate;
      await route.continue();
    });
    await button.click();
    await expect(page.getByTestId('lb-slips-loading')).toBeVisible();
    await expect(page.getByTestId('lb-slips-intro')).toHaveCount(0);
    await expect(page.getByTestId('lb-slips-none')).toHaveCount(0);
    release();

    // The same two slips, one for each payment that went back (the newer payment's first), with the same controls and the same links as at the cancel.
    await expect(page.getByTestId('lb-slips-intro')).toContainText('2 payments went back, so there are 2 slips, one for each.');
    await expect(slipRows(page)).toHaveCount(2);
    const first = slipRows(page).nth(0);
    const second = slipRows(page).nth(1);
    await expect(first).toContainText('1,000.00');
    await expect(second).toContainText('3,000.00');
    for (const slip of [first, second]) {
      await expect(slip.getByTestId('slip-print')).toBeVisible();
      await expect(slip.getByTestId('slip-share-sheet')).toBeVisible();
      await expect(slip.getByTestId('slip-download')).toBeVisible();
      await expect(slip.getByTestId('slip-qr')).toBeVisible();
      await expect(slip.getByTestId('slip-whatsapp')).toBeVisible();
      await expect(slip.getByTestId('slip-email')).toBeVisible();
      await expect(slip.getByTestId('slip-switch-off')).toBeVisible();
      await expect(slip.getByTestId('slip-view').getByTestId('slip-reason')).toContainText('Layby #1 cancelled: Changed her mind');
      await expect(slip.getByTestId('slip-tax')).toHaveCount(0);
    }
    expect([await link(0), await link(1)], 'the links are the ones shown at the cancel').toEqual(shownAtCancel);
    await page.getByTestId('lb-slips-close').click();
    await expect(page.getByTestId('lb-slips')).toHaveCount(0);
    await page.unroute(BILL(sofa.orderId));                                              // the held read has been answered and shown

    // The bill cannot be read: the server's sentence is shown, no slip is claimed, and Try again reads it.
    await page.route(BILL(sofa.orderId), async (route) => {
      if (route.request().method() !== 'GET') { await route.continue(); return; }
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ successful: false, message: 'The bill could not be read just now.', code: 'failed', result: null }) });
    });
    await button.click();
    await expect(page.getByTestId('lb-slips-read-problem')).toHaveText('The bill could not be read just now.');
    await expect(page.getByTestId('lb-slips-intro')).toHaveCount(0);
    await expect(page.getByTestId('lb-slips-none')).toHaveCount(0);
    await page.unroute(BILL(sofa.orderId));
    await page.getByTestId('lb-slips-retry').click();
    await expect(slipRows(page)).toHaveCount(2);
    await expect(page.getByTestId('lb-slips-read-problem')).toHaveCount(0);

    // A holder switches one link off from this window: the customer's page for it stops working, the other still works, and opening the window again shows the switched-off one as such.
    expect(await linkWorks(browser, shownAtCancel[0]!)).toBe(true);
    await slipRows(page).nth(0).getByTestId('slip-switch-off').click();
    await slipRows(page).nth(0).getByTestId('slip-switch-off-confirm').click();
    await expect(page.getByTestId('lb-slip-notice')).toContainText('is switched off. The slip can still be printed from here.');
    expect(await linkWorks(browser, shownAtCancel[0]!)).toBe(false);
    expect(await linkWorks(browser, shownAtCancel[1]!)).toBe(true);
    await page.getByTestId('lb-slips-close').click();
    await button.click();
    await expect(slipRows(page)).toHaveCount(2);
    await expect(slipRows(page).nth(0).getByTestId('slip-no-link')).toContainText('switched off by a manager');
    await expect(slipRows(page).nth(0).getByTestId('slip-print')).toBeVisible();          // a switched-off slip can still be printed
    await expect(slipRows(page).nth(1).getByTestId('slip-qr')).toBeVisible();
    await page.getByTestId('lb-slips-close').click();
  });

  test('only a person who holds the refund right sees Refund slips; a layby that is still active and one cancelled with nothing given back have none', async ({ page, browser }) => {
    test.setTimeout(600_000);
    const who = await ownerInApp(page);
    await makeItem(page, 'Sofa', 10000);
    await layby(page, 'Sofa two', [3000]);
    await layby(page, 'Sofa active', [2000]);
    await cancelLayby(page, who, 'Sofa two', 'Changed her mind');
    await expect(slipRows(page)).toHaveCount(1);
    await page.getByTestId('lb-slips-close').click();

    // An active layby has no slips to open: there is no button on its row, whoever looks.
    await expect(page.getByTestId('lb-Ada Sofa active')).toBeVisible();
    await expect(page.locator('[data-testid^="lb-view-slips-"]')).toHaveCount(0);

    // The owner holds the refund right: the cancelled layby's row has the button.
    await page.getByTestId('lb-status').selectOption('Cancelled');
    await expect(page.getByTestId('lb-Ada Sofa two')).toBeVisible();
    await expect(page.getByTestId('lb-view-slips-Ada Sofa two')).toBeVisible();

    // A cashier takes payments and works the Laybys screen but does not hold the refund right: the same row has no button (the server would refuse the slip's switch-off and its link as well).
    const cashier = await addPinStaff(page, 'Cora Cashier', 'cashier', '6148');
    const staff = await newContext(browser);
    try {
      await pinSignIn(staff.page, who.slug, cashier, '6148');
      await staff.page.goto('/app/pos/laybys');
      await staff.page.getByTestId('lb-status').selectOption('Cancelled');
      await expect(staff.page.getByTestId('lb-Ada Sofa two'), 'the cashier sees the cancelled layby').toBeVisible();
      await expect(staff.page.locator('[data-testid^="lb-view-slips-"]')).toHaveCount(0);
    } finally { await staff.context.close(); }

    // A company that keeps all of what was paid gives nothing back: no slip exists, so the row has no button.
    await page.goto('/app/settings/operations');
    await page.getByTestId('layby-fee').fill('100');
    await page.getByTestId('settings-save').click();
    await expect(page.getByTestId('settings-msg')).toHaveText('Saved.');
    await layby(page, 'Sofa three', [3000]);
    await cancelLayby(page, who, 'Sofa three', 'Changed her mind too');
    await expect(page.getByTestId('lb-notice')).toContainText('Nothing is refunded.');
    await expect(page.getByTestId('lb-slips')).toHaveCount(0);
    await page.getByTestId('lb-status').selectOption('Cancelled');
    await expect(page.getByTestId('lb-Ada Sofa three')).toBeVisible();
    await expect(page.getByTestId('lb-view-slips-Ada Sofa three')).toHaveCount(0);
    await expect(page.getByTestId('lb-view-slips-Ada Sofa two')).toBeVisible();
  });

  test('a payment refunded before slips existed is listed with Make its slip, which asks the server for it; a refusal is shown in the server\'s words; a bill with no refund says no money went back', async ({ page }) => {
    test.setTimeout(600_000);
    const who = await ownerInApp(page);
    await makeItem(page, 'Sofa', 10000);
    const sofa = await layby(page, 'Sofa four', [3000, 1000]);
    await cancelLayby(page, who, 'Sofa four', 'Changed her mind');
    await expect(slipRows(page)).toHaveCount(2);
    await page.getByTestId('lb-slips-close').click();
    await page.getByTestId('lb-status').selectOption('Cancelled');

    // The bill as the server would have it for refunds made before slips existed: listed, with no slip. (The end-to-end set-up has no way to make such a refund, so only the bill's own answer is
    // changed; the slip that Make its slip then asks for is the real one from the real server.)
    let refuse = false;
    let empty = false;
    interface RefundOf { id: string; amount: number; madeAtUtc: string; hasSlip: boolean }
    await page.route(BILL(sofa.orderId), async (route) => {
      if (route.request().method() !== 'GET') { await route.continue(); return; }
      const answer = await route.fetch();
      const body = await answer.json();
      if (empty) { body.result.refunds = []; body.result.refundSlips = []; }
      else { body.result.refunds = body.result.refunds.map((r: RefundOf) => ({ ...r, hasSlip: false })); body.result.refundSlips = []; }
      await route.fulfill({ response: answer, json: body });
    });
    await page.route(/\/api\/v1\/orders\/[0-9a-f-]{36}\/refunds\/[0-9a-f-]{36}\/slip$/, async (route) => {
      if (refuse) await route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ successful: false, message: 'You may not hold the slips of this bill.', code: 'forbidden', result: null }) });
      else await route.continue();
    });
    await page.getByTestId('lb-view-slips-Ada Sofa four').click();
    const rows = page.locator('[data-testid^="lb-no-slip-"]');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('made before refund slips existed, so it has no slip yet');
    await expect(slipRows(page)).toHaveCount(0);
    await expect(page.getByTestId('lb-slips-intro')).toContainText('2 payments went back, so there are 2 slips, one for each. 2 of them were refunded before refund slips existed');

    // Refused: the server's sentence is shown, both refunds are still listed, nothing was made.
    refuse = true;
    await page.locator('[data-testid^="lb-make-slip-"]').first().click();
    await expect(page.getByTestId('lb-slip-problem')).toHaveText('You may not hold the slips of this bill.');
    await expect(rows).toHaveCount(2);
    await expect(slipRows(page)).toHaveCount(0);

    // Asked again, the server makes the slip once: it is listed with its controls, that refund is no longer offered one, and the other still is.
    refuse = false;
    await page.locator('[data-testid^="lb-make-slip-"]').first().click();
    await expect(page.getByTestId('lb-slip-notice')).toContainText('is made: slip');
    await expect(page.getByTestId('lb-slip-problem')).toHaveCount(0);
    await expect(rows).toHaveCount(1);
    await expect(slipRows(page)).toHaveCount(1);
    await expect(slipRows(page).first().getByTestId('slip-print')).toBeVisible();
    await expect(slipRows(page).first().getByTestId('slip-qr')).toBeVisible();
    await page.getByTestId('lb-slips-close').click();

    // A bill that lists no refund (a layby that gave nothing back would not have the button; this is the bill's own answer changed) says so and offers nothing to make.
    empty = true;
    await page.getByTestId('lb-view-slips-Ada Sofa four').click();
    await expect(page.getByTestId('lb-slips-none')).toHaveText('No money went back when this layby was cancelled, so there is no slip.');
    await expect(rows).toHaveCount(0);
    await expect(slipRows(page)).toHaveCount(0);
    await page.getByTestId('lb-slips-close').click();
  });
});
