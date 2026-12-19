import { expect, test } from '@playwright/test';
import { addPinStaff, openActivityLog, personOnTheirOwnScreen, roleIdOf } from './controls-helpers';
import { newContext } from './helpers';
import { api, makeItem, newBill, openTill, ownerInApp, serverBill, tap, waitForSync } from './till-tax-helpers';

/**
 * W11, backend B6: a shared link never expires on its own, so a manager can switch it off for good. A holder of the refund right (`pos.refund.process`) does it for a RECEIPT
 * (`POST orders/{id}/receipt/switch-off-link`), a holder of `inventory.purchase.manage` for a PURCHASE ORDER (`POST purchasing/orders/{id}/switch-off-link`). Afterwards the web page says "not valid", no
 * new link is made however often the document is opened or printed (the receipt and the order carry `linkSwitchedOff` and no token), asking the server for a new link is a 409 for an order, and the
 * Activity log records who did it. The documents can still be printed or shared as a picture by people who are signed in. Everything here is against the real server.
 */

test.describe('A shared link is switched off for good (W11)', () => {
  test('a receipt: the link works, a manager switches it off after being asked, the customer\'s page says not valid, no new link is made, and a cashier is not offered the button', async ({ page, browser }) => {
    test.setTimeout(240_000);
    const who = await ownerInApp(page);
    await makeItem(page, 'Notebook', 1500);
    const cashierCode = await addPinStaff(page, 'Cash Ier', await roleIdOf(page, 'cashier'), '4826');

    await openTill(page);
    await newBill(page, 'Walk in');
    await tap(page, 'Notebook');
    await page.getByTestId('pay').click();
    await page.getByTestId('pay-confirm').click();
    await expect(page.getByTestId('bill-status')).toHaveText('Paid');
    await waitForSync(page);
    await page.getByTestId('receipt').click();
    await expect(page.getByTestId('receipt-qr')).toBeVisible();
    await expect(page.getByTestId('receipt-share')).toContainText('The link does not expire: it works until a manager switches it off.');
    const link = (await page.getByTestId('receipt-qr').getAttribute('data-link'))!;
    expect(link).toMatch(/\/r\/[A-Za-z0-9_-]{40,}$/);

    const customer = await newContext(browser);
    await customer.page.goto(new URL(link).pathname);
    await expect(customer.page.getByTestId('public-receipt')).toContainText('Your receipt from');

    // Asked first: "No, keep it" leaves the link as it was.
    await page.getByTestId('receipt-switch-off').click();
    await expect(page.getByTestId('receipt-switch-off-ask')).toContainText('no longer be able to open the receipt, for good');
    await page.getByTestId('receipt-switch-off-cancel').click();
    await expect(page.getByTestId('receipt-switch-off-ask')).toHaveCount(0);
    await expect(page.getByTestId('receipt-qr')).toBeVisible();
    await customer.page.reload();
    await expect(customer.page.getByTestId('public-receipt')).toContainText('Your receipt from');

    // "Yes, switch it off": the link and its code go, the words say why, and the customer's page no longer opens the receipt.
    await page.getByTestId('receipt-switch-off').click();
    await page.getByTestId('receipt-switch-off-confirm').click();
    await expect(page.getByTestId('receipt-no-link')).toContainText('was switched off by a manager');
    await expect(page.getByTestId('receipt-qr')).toHaveCount(0);
    await expect(page.getByTestId('receipt-switch-off')).toHaveCount(0);
    await expect(page.getByText('The link to this receipt is switched off.').first()).toBeVisible();   // the server's own sentence, as a notice
    await customer.page.reload();
    await expect(customer.page.getByTestId('public-receipt-error')).toContainText('not valid');
    await customer.context.close();

    // Closed and opened again, and printed again on the server: still no link, and no new one is made.
    await page.keyboard.press('Escape');
    await page.getByTestId('receipt').click();
    await expect(page.getByTestId('receipt-no-link')).toContainText('switched off');
    await expect(page.getByTestId('receipt-qr')).toHaveCount(0);
    const id = (await serverBill(page, 'Walk in')).id;
    const read = await api(page, 'GET', `/api/v1/orders/${id}/receipt`);
    expect(read.body.result.linkSwitchedOff).toBe(true);
    expect(read.body.result.shareToken ?? null).toBeNull();
    const reprinted = await api(page, 'POST', `/api/v1/orders/${id}/receipt/reprint`);
    expect(reprinted.body.result?.shareToken ?? null, 'a reprint makes no new link').toBeNull();
    const twice = await api(page, 'POST', `/api/v1/orders/${id}/receipt/switch-off-link`);
    expect(twice.status).toBe(200);
    expect(twice.body.message, 'switching it off again says so').toContain('already switched off');

    // A cashier: the receipt of their own sale has a link, and no button to switch it off; the server refuses it too.
    const { context, page: till } = await personOnTheirOwnScreen(browser, who.slug, cashierCode, '4826');
    await openTill(till);
    await newBill(till, 'Cashier sale');
    await tap(till, 'Notebook');
    await till.getByTestId('pay').click();
    await till.getByTestId('pay-confirm').click();
    await expect(till.getByTestId('bill-status')).toHaveText('Paid');
    await waitForSync(till);
    await till.getByTestId('receipt').click();
    await expect(till.getByTestId('receipt-qr')).toBeVisible();
    await expect(till.getByTestId('receipt-switch-off')).toHaveCount(0);
    const mine = (await serverBill(till, 'Cashier sale')).id;
    const refused = await api(till, 'POST', `/api/v1/orders/${mine}/receipt/switch-off-link`);
    expect(refused.status).toBe(403);
    await context.close();

    // The Activity log says it in plain words.
    await openActivityLog(page, 'pos.receipt');
    const table = page.getByTestId('audit-table');
    await expect(table).toContainText('pos.receipt.link_switched_off');
    await expect(table.getByTestId('audit-words').first()).toHaveText('The web link of a receipt was switched off for good');
  });

  test('a purchase order: the supplier\'s page opens, a purchasing manager switches the link off, the page says not valid, the server will not make a new link, and a person without the right is refused', async ({ page, browser }) => {
    test.setTimeout(240_000);
    const who = await ownerInApp(page);
    await makeItem(page, 'Woodford Reserve', 5000);
    const cashierCode = await addPinStaff(page, 'Cash Ier', await roleIdOf(page, 'cashier'), '4826');

    await page.goto('/app/purchasing/orders/new');
    await page.waitForLoadState('networkidle');
    await page.getByTestId('po-supplier-new').click();
    await page.getByTestId('supplier-name').fill('Highland Distillers');
    await page.getByTestId('supplier-email').fill('sales@highland.test');
    await page.getByTestId('supplier-save').click();
    await expect(page.getByTestId('po-supplier-name')).toHaveText('Highland Distillers');
    await page.getByTestId('po-scan').fill('woodford');
    await page.getByTestId('po-scan').press('Enter');
    await expect(page.getByTestId('po-lines')).toContainText('Woodford Reserve');
    await page.getByTestId('po-save').click();
    await expect(page.getByTestId('po-number')).toContainText(/^PO-\d{4}-\d{5}$/);
    const orderId = page.url().match(/\/orders\/([0-9a-f-]{36})/)![1]!;

    await page.getByTestId('po-share').click();
    const link = (await page.getByTestId('share-qr').getAttribute('data-link'))!;
    expect(link).toMatch(/\/po\/[A-Za-z0-9_-]{20,}$/);
    await expect(page.getByTestId('share-links')).toBeVisible();
    await expect(page.getByTestId('po-switch-off-ask')).toHaveCount(0);

    const supplier = await newContext(browser);
    await supplier.page.goto(link);
    await expect(supplier.page.getByTestId('public-po')).toContainText('Woodford Reserve');

    // Asked first; "No, keep it" changes nothing.
    await page.getByTestId('po-switch-off').click();
    await expect(page.getByTestId('po-switch-off-ask')).toContainText('no longer be able to open the order, for good');
    await page.getByTestId('po-switch-off-cancel').click();
    await expect(page.getByTestId('po-switch-off-ask')).toHaveCount(0);
    await expect(page.getByTestId('share-qr')).toBeVisible();

    await page.getByTestId('po-switch-off').click();
    await page.getByTestId('po-switch-off-confirm').click();
    await expect(page.getByTestId('po-link-off')).toContainText('was switched off');
    await expect(page.getByTestId('share-links')).toHaveCount(0);
    await supplier.page.reload();
    await expect(supplier.page.getByTestId('public-po-error')).toContainText('not valid');
    await supplier.context.close();

    // The order opened again and shared again: the dialog says the link is off and no new one is asked for; the server says no too (409), in words.
    await page.reload();
    await expect(page.getByTestId('po-number')).toContainText(/^PO-/);
    await page.getByTestId('po-share').click();
    await expect(page.getByTestId('po-link-off')).toBeVisible();
    await expect(page.getByTestId('share-links')).toHaveCount(0);
    const again = await api(page, 'POST', `/api/v1/purchasing/orders/${orderId}/share-link`);
    expect(again.status, JSON.stringify(again.body)).toBe(409);
    expect(again.body.message).toContain('The link to this order was switched off and is not made again.');

    // A person without the purchasing right is refused.
    const { context, page: till } = await personOnTheirOwnScreen(browser, who.slug, cashierCode, '4826');
    const refused = await api(till, 'POST', `/api/v1/purchasing/orders/${orderId}/switch-off-link`);
    expect(refused.status).toBe(403);
    await context.close();

    await openActivityLog(page, 'purchas');   // the kind Purchasing asks the server for the start both of its names share (FND-342)
    const table = page.getByTestId('audit-table');
    await expect(table).toContainText('purchasing.order.link_switched_off');
    await expect(table.getByTestId('audit-words').filter({ hasText: 'The web link of a purchase order was switched off for good' }).first()).toBeVisible();
  });
});
