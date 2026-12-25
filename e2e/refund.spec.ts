import { Page, expect, test } from '@playwright/test';
import { Registered, choose, contrastOf, newContext, openPos, registerViaUi } from './helpers';
import { fits } from './phone-helpers';

/**
 * Refunds on the website (FND-220). The client manual told cashiers to "open the bill from My Sales and press the refund beside the payment", but the website had no such
 * button: `OrdersService.refund()` had no caller. Now a paid bill's payments are refunded from My Sales and from the till, by the route the phone uses
 * (`POST orders/{id}/payments/{paymentId}/refunds/authorised`):
 *  - whoever takes payment may start one; a holder of the refund right (`pos.refund.process`: the General Manager, the Company Administrator, the owner) needs nobody, anyone else
 *    has a holder type their own staff code and PIN for this refund; the server decides, and its sentences are shown;
 *  - part or all, never more than what is left on the payment; a reason; the way the money goes back; a refund needs a connection;
 *  - the bill, Payments History, Start / End of Day and the activity log all show it.
 */

async function ownerWithBeans(page: Page, type?: string): Promise<Registered> {
  const who = await registerViaUi(page, type ? { type } : {});
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
  await page.goto('/app/settings/operations');
  await page.getByTestId('seed-demo').click();
  await expect(page.getByTestId('demo-msg')).toContainText(/loaded|already/i);
  return who;
}

async function addPinStaff(page: Page, name: string, roleKey: string, pin: string): Promise<string> {
  await page.goto('/app/staff');
  await page.getByTestId('add-staff').click();
  await page.getByTestId('new-name').fill(name);
  await page.getByTestId('new-pin').fill(pin);
  await page.getByTestId(`new-role-${roleKey}`).check();
  await page.getByTestId('create-staff').click();
  const code = (await page.getByTestId('staff-added-code').innerText()).trim();
  await page.getByTestId('staff-added-done').click();
  return code;
}

async function pinSignIn(page: Page, slug: string, code: string, pin: string): Promise<void> {
  await page.goto('/login');
  await page.getByTestId('login-slug').fill(slug);
  await page.getByTestId('mode-pin').click();
  await page.getByTestId('login-code').fill(code);
  await page.getByTestId('login-pin').fill(pin);
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(/\/app\/(dashboard|pos)/);
}

/** A bill with a name and so many tins of beans (900 each) at the till, paid in cash. Starts the person's shift when the till asks for it. */
async function sellBeans(page: Page, label: string, count: number): Promise<void> {
  // The till shows "No products match." until its catalogue has been read, so the wait is for that read (the page's own request), not for ten seconds of the screen looking empty (FND-296). A read
  // that fails is reported as what it is: the till then falls back to the device's copy, which is empty on a new company.
  const catalogue = page.waitForResponse((r) => /\/api\/v1\/catalog\/products\?/.test(r.url()) && r.request().method() === 'GET');
  await openPos(page);
  expect((await catalogue).status(), 'the till read its catalogue').toBe(200);
  await expect(page.getByTestId('product-grid')).toContainText('Demo Canned Beans');
  await page.getByTestId('new-bill').click();
  await page.getByTestId('nb-label').fill(label);
  await page.getByTestId('nb-create').click();
  await expect(page.getByTestId('current-bill')).toContainText(label);
  for (let i = 0; i < count; i++) await page.getByTestId('product-Demo Canned Beans').click();
  await expect(page.getByTestId('line-Demo Canned Beans').getByTestId('line-qty')).toHaveValue(String(count));
  await page.getByTestId('pay').click();
  await page.getByTestId('pay-confirm').click();
  await expect(page.getByTestId('bill-status')).toHaveText('Paid');
  // "Paid" is shown at once from the device and "nothing waiting" can be true before the payment has been queued (FND-212, FND-236); the till offers Refund only for a bill the server has, so wait for that.
  await expect(page.getByTestId('refund-open')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('sync-pending')).toHaveCount(0, { timeout: 30_000 });
}

interface BillRead { id: string; payments: { id: string; method: string; amount: number; refunded: number }[] }

/** Opens the refund dialog of the first bill in My Sales and says what the page read about it (its id and its payments, for the checks that go round the screen). */
async function openRefundOnMySales(page: Page, label?: string): Promise<BillRead> {
  await page.goto('/app/pos/my-sales');
  if (label) {
    await page.getByTestId('filter-search').fill(label);
    await page.getByTestId('filter-apply').click();
  }
  const read = page.waitForResponse((r) => /\/api\/v1\/orders\/[0-9a-f-]{36}$/.test(r.url()) && r.request().method() === 'GET');
  await page.locator('[data-testid^="sale-refund-"]').first().click();
  const bill = ((await (await read).json()) as { result: BillRead }).result;
  await expect(page.getByTestId('refund-payments')).toBeVisible();
  return bill;
}

/** A call to the API as whoever is signed in on the page (its own access token, renewed from the cookie), for the checks that the server alone refuses. */
async function api(page: Page, method: 'GET' | 'POST', path: string, body?: object): Promise<{ status: number; body: { message?: string; result?: unknown; code?: string } }> {
  return page.evaluate(async ([m, p, b]) => {
    const auth = await fetch('/api/v1/auth/refresh', { method: 'POST', headers: { 'X-Requested-With': 'ZestPoint' } });
    const token = (await auth.json()).result.accessToken as string;
    const r = await fetch(p as string, { method: m as string, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  }, [method, path, body ?? null] as const);
}

const refundPath = (bill: BillRead, route: 'refunds' | 'refunds/authorised'): string => `/api/v1/orders/${bill.id}/payments/${bill.payments[0]!.id}/${route}`;

/** The activity log, narrowed to one kind of activity. */
async function activity(page: Page, area: string): Promise<void> {
  await page.goto('/app/staff');
  await page.getByTestId('tab-activity').click();
  await page.getByTestId('audit-filter').selectOption(area);
}

test.describe('Refunds', () => {
  test('a holder of the refund right refunds part of a cash payment from My Sales, then the rest; more than is left is refused on the screen and by the server; every record shows it', async ({ page }) => {
    test.slow();
    await ownerWithBeans(page);
    await sellBeans(page, 'Party', 3);                                                       // 3 x 900 = 2,700 in cash, on the owner's shift

    const bill = await openRefundOnMySales(page, 'Party');
    const dialog = page.getByTestId('refund-dialog');
    await expect(page.getByTestId('refund-summary')).toContainText('2,700.00');
    await expect(page.getByTestId('refund-payment-0')).toContainText('Cash');
    await expect(page.getByTestId('refund-payment-0')).toContainText('2,700.00');
    await page.getByTestId('refund-open-0').click();

    // What the form says: where the money goes, who approves (the owner holds the right, so nobody else), and what a refund does not do.
    await expect(page.getByTestId('refund-intro')).toContainText('Cash payment of');
    await expect(page.getByTestId('refund-where')).toHaveText('The cash goes back from your drawer.');
    await expect(page.getByTestId('refund-holder-note')).toBeVisible();
    await expect(page.getByTestId('auth-pin')).toHaveCount(0);
    await expect(page.getByTestId('refund-stock-note')).toContainText('does not put the goods back in stock');
    await expect(page.getByTestId('refund-shift-warning')).toHaveCount(0);                    // the owner's shift is running
    await expect(page.getByTestId('refund-amount')).toHaveValue('2700');                      // starts at what is left
    await expect(page.getByTestId('refund-left')).toContainText('Up to');
    await expect(dialog.getByTestId('refund-submit')).toBeDisabled();                        // no reason yet

    // Part of it: a reason is needed (the field says so when it is too short), then Enter in the box sends it.
    await page.getByTestId('refund-amount').fill('900');
    await page.getByTestId('refund-reason').fill('ab');
    await expect(page.getByTestId('refund-reason-error')).toBeVisible();
    await expect(page.getByTestId('refund-submit')).toBeDisabled();
    await page.getByTestId('refund-reason').fill('Customer returned one tin');
    await expect(page.getByTestId('refund-reason-error')).toHaveCount(0);
    await expect(page.getByTestId('refund-submit')).toBeEnabled();
    await page.getByTestId('refund-reason').press('Enter');
    await expect(page.getByTestId('refund-done')).toContainText(/Refund of .*900\.00 recorded\./);
    await expect(page.getByTestId('refund-refunded-0')).toContainText('900.00 refunded');
    await expect(page.getByTestId('refund-payment-0')).toHaveAttribute('data-left', '1800');
    await expect(page.getByTestId('refund-summary')).toContainText('Refunded so far');

    // Closing the window: My Sales read the bill again, so its row says part of it was refunded and the totals follow. The receipt is the record of
    // the sale: it still shows the sale and how it was paid, and lists no refund.
    await page.getByTestId('refund-close').click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('report-table')).toContainText('Paid, part refunded');
    await expect(page.getByTestId('report-summary')).toContainText('900.00');
    await page.locator('[data-testid^="sale-receipt-"]').first().click();
    await expect(page.getByTestId('sale-receipt').getByTestId('receipt-view')).toContainText('Demo Canned Beans');
    await expect(page.getByTestId('sale-receipt').getByTestId('receipt-view')).toContainText('2,700.00');
    await expect(page.getByTestId('sale-receipt').getByTestId('receipt-view')).not.toContainText(/refund/i);
    await page.keyboard.press('Escape');
    await page.locator('[data-testid^="sale-refund-"]').first().click();
    await expect(page.getByTestId('refund-payments')).toBeVisible();

    // More than is left: the screen says so and does not send; the server refuses it too (the screen is only a courtesy).
    await page.getByTestId('refund-open-0').click();
    await expect(page.getByTestId('refund-amount')).toHaveValue('1800');
    await page.getByTestId('refund-amount').fill('1800.01');
    await page.getByTestId('refund-reason').fill('Too much');
    await expect(page.getByTestId('refund-amount-error')).toContainText(/At most .*1,800\.00 can still be refunded on this payment\./);
    await expect(page.getByTestId('refund-submit')).toBeDisabled();
    const tooMuch = await api(page, 'POST', refundPath(bill, 'refunds/authorised'), { amount: 1800.01, reason: 'Too much', idempotencyKey: 'e2e-too-much-0001' });
    expect(tooMuch.status).toBe(400);
    expect(tooMuch.body.message).toBe('At most 1800.00 can still be refunded on this payment.');
    await page.getByTestId('refund-amount').fill('0');
    await expect(page.getByTestId('refund-amount-error')).toContainText('Enter the amount to refund as a number');

    // The rest: a click this time. The payment is fully refunded and the bill says so.
    await page.getByTestId('refund-amount').fill('1800');
    await page.getByTestId('refund-reason').fill('The rest, the order was cancelled');
    await page.getByTestId('refund-submit').click();
    await expect(page.getByTestId('refund-done')).toContainText(/Refund of .*1,800\.00 recorded\./);
    await expect(page.getByTestId('refund-full-0')).toHaveText('Fully refunded');
    await expect(page.getByTestId('refund-open-0')).toHaveCount(0);
    await expect(page.getByTestId('refund-summary')).toContainText('This bill is fully refunded.');
    await page.getByTestId('refund-close').click();
    await expect(dialog).toHaveCount(0);

    // Every payment on the bill is now given back, and the bill STAYS in My Sales, on the day of its payment, marked Refunded (FND-223: the server lists a bill by its latest payment that was
    // taken, whatever became of it). It offers no second Refund, its slips can still be opened from its row, the filter "With a refund" finds it and the Refunded figure counts it.
    await expect(page.getByTestId('report-empty')).toHaveCount(0);
    await expect(page.getByTestId('report-table')).toContainText('Refunded');
    await expect(page.getByTestId('report-table')).not.toContainText('Paid, part refunded');
    await expect(page.locator('[data-testid^="sale-refund-"]')).toHaveCount(0);
    await expect(page.locator('[data-testid^="sale-slips-"]')).toHaveCount(1);
    await expect(page.getByTestId('report-summary')).toContainText('2,700.00');
    await page.getByTestId('filter-status').selectOption('refunded');
    await page.getByTestId('filter-apply').click();
    await expect(page.getByTestId('report-table')).toContainText('Party');
    await page.getByTestId('filter-status').selectOption('paid');
    await page.getByTestId('filter-apply').click();
    await expect(page.getByTestId('report-empty')).toBeVisible();                              // "Paid" is the other kind of bill: this one is not among them
    await page.getByTestId('filter-status').selectOption('');
    await page.getByTestId('filter-apply').click();
    await expect(page.getByTestId('report-table')).toContainText('Party');

    // Payments History: the payment, how much of it was given back, and that it was reversed.
    await page.goto('/app/pos/reports/payments-history');
    await expect(page.getByTestId('report-table')).toContainText('2,700.00');
    await expect(page.getByTestId('report-table')).toContainText('Reversed');
    await expect(page.getByTestId('report-summary')).toContainText('Refunded');

    // Start / End of Day: cash refunds lowered what the drawer should hold.
    await page.goto('/app/pos/day-management');
    await expect(page.getByTestId('day-cash')).toContainText(/Cash refunds\s*-\s*\S*2,700\.00/);

    // The activity log: both refunds, with their reasons, under the new "Refunds" kind.
    await activity(page, 'pos.refund');
    const rows = page.getByTestId('audit-table').locator('tbody tr');
    await expect(rows).toHaveCount(2);
    await expect(page.getByTestId('audit-table')).toContainText('pos.refund.processed');
    await expect(page.getByTestId('audit-table')).toContainText('Customer returned one tin');
    await expect(page.getByTestId('audit-table')).toContainText('The rest, the order was cancelled');

    // Nothing was added by the refusals above: the bill still holds 2,700 refunded, once.
    const after = await api(page, 'GET', `/api/v1/orders/${bill.id}`);
    expect((after.body.result as BillRead).payments[0]!.refunded).toBe(2700);
  });

  test('a cashier cannot refund alone: a manager types their own code and PIN, a supervisor or a wrong PIN is refused in the server\'s words, and the record names both people', async ({ page, browser }) => {
    test.slow();
    const who = await ownerWithBeans(page);
    const adaCode = await addPinStaff(page, 'Ada Cashier', 'cashier', '4826');
    const supCode = await addPinStaff(page, 'Sade Super', 'supervisor', '6148');
    const gmCode = await addPinStaff(page, 'Gideon Manager', 'general-manager', '5937');

    const ada = await newContext(browser);
    const a = ada.page;
    await pinSignIn(a, who.slug, adaCode, '4826');
    await sellBeans(a, 'Ada tab', 2);                                                         // 1,800 in cash

    const bill = await openRefundOnMySales(a, 'Ada tab');
    await a.getByTestId('refund-open-0').click();
    await expect(a.getByTestId('refund-holder-note')).toHaveCount(0);                        // she does not hold the refund right
    await expect(a.getByTestId('refund-authoriser')).toBeVisible();
    await expect(a.getByTestId('auth-help')).toContainText('A manager or an administrator');
    await expect(a.getByLabel("Manager's staff code")).toBeVisible();
    await a.getByTestId('refund-amount').fill('500');
    await a.getByTestId('refund-reason').fill('Wrong order taken');
    await expect(a.getByTestId('refund-submit')).toBeDisabled();                             // nobody has approved it yet

    // A supervisor does not hold the right (the owner's decision): refused by the server, said plainly, the sheet stays open and the PIN is wiped.
    await a.getByTestId('auth-code').fill(supCode);
    await a.getByTestId('auth-pin').fill('6148');
    await expect(a.getByTestId('refund-submit')).toBeEnabled();
    await a.getByTestId('refund-submit').click();
    await expect(a.getByTestId('refund-problem')).toContainText('Sade Super is not allowed to authorise this at this branch.');
    await expect(a.getByTestId('auth-pin')).toHaveValue('');
    await expect(a.getByTestId('refund-amount')).toHaveValue('500');                          // what she typed is kept

    // The right person with a wrong PIN.
    await a.getByTestId('auth-code').fill(gmCode);
    await a.getByTestId('auth-pin').fill('0000');
    await a.getByTestId('refund-submit').click();
    await expect(a.getByTestId('refund-problem')).toContainText('Those details are not right.');

    // The right person with the right PIN: recorded.
    await a.getByTestId('auth-code').fill(gmCode);
    await a.getByTestId('auth-pin').fill('5937');
    await a.getByTestId('refund-submit').click();
    await expect(a.getByTestId('refund-done')).toContainText(/Refund of .*500\.00 recorded\./);
    await expect(a.getByTestId('refund-refunded-0')).toContainText('500.00 refunded');

    // The server alone: the holders' own route refuses her; the other needs a holder's details; a supervisor's are refused.
    const own = await api(a, 'POST', refundPath(bill, 'refunds'), { amount: 100, reason: 'Without the right', idempotencyKey: 'e2e-own-route-0001' });
    expect(own.status).toBe(403);
    const none = await api(a, 'POST', refundPath(bill, 'refunds/authorised'), { amount: 100, reason: 'Nobody approved', idempotencyKey: 'e2e-nobody-0001' });
    expect(none.status).toBe(400);
    expect(none.body.message).toContain('is needed to authorise this');
    const sup = await api(a, 'POST', refundPath(bill, 'refunds/authorised'), { amount: 100, reason: 'A supervisor', idempotencyKey: 'e2e-super-0001', authorizer: { staffCode: supCode, pin: '6148' } });
    expect(sup.status).toBe(403);
    expect(sup.body.message).toContain('is not allowed to authorise this');
    const after = await api(a, 'GET', `/api/v1/orders/${bill.id}`);
    expect((after.body.result as BillRead).payments[0]!.refunded).toBe(500);                 // none of the refusals moved any money

    // The record: one refund, asked by Ada and approved by somebody else. The three refused attempts (the supervisor and the wrong PIN in the window, and the supervisor's details sent to the server
    // directly) are on record under Refunds too, as their own kind (pos.refund.authorisation_refused, which says which right was asked for), and are no longer filed with the voids.
    await activity(page, 'pos.refund');
    const table = page.getByTestId('audit-table');
    const processed = table.locator('tbody tr', { hasText: 'pos.refund.processed' });
    await expect(processed).toHaveCount(1);
    await expect(processed).toContainText('Ada Cashier');
    const details = await processed.locator('td').nth(4).innerText();
    const ids = /"requestedBy":"([0-9a-f-]{36})","approvedBy":"([0-9a-f-]{36})"/.exec(details);
    expect(ids, details).not.toBeNull();
    expect(ids![1]).not.toBe(ids![2]);
    const refused = table.locator('tbody tr', { hasText: 'pos.refund.authorisation_refused' });
    await expect(refused).toHaveCount(3);
    await expect(refused.first()).toContainText('pos.refund.process');
    await expect(table.locator('tbody tr')).toHaveCount(4);
    await page.getByTestId('audit-filter').selectOption('pos.void');
    await expect(table).toContainText('Nothing matches these filters.');                            // a refused refund approval is no longer a void
    await ada.context.close();
  });

  test('a waiter, who takes no payments, is offered no Refund, and the server refuses both refund routes', async ({ page, browser }) => {
    test.slow();
    const who = await ownerWithBeans(page);
    const walCode = await addPinStaff(page, 'Wale Waiter', 'waiter', '4826');

    // The waiter opens a bill; the owner takes the payment on it.
    const wale = await newContext(browser);
    const w = wale.page;
    await pinSignIn(w, who.slug, walCode, '4826');
    await openPos(w);
    await w.getByTestId('new-bill').click();
    await w.getByTestId('nb-label').fill('Wale tab');
    await w.getByTestId('nb-create').click();
    await w.getByTestId('product-Demo Canned Beans').click();
    await expect(w.getByTestId('line-Demo Canned Beans').getByTestId('line-qty')).toHaveValue('1');
    await expect(w.getByTestId('sync-pending')).toHaveCount(0, { timeout: 30_000 });
    await expect(w.getByTestId('pay')).toHaveCount(0);                                         // he cannot take payment

    await openPos(page);
    await page.getByTestId('bill-Wale tab').click();
    await page.getByTestId('pay').click();
    await page.getByTestId('pay-confirm').click();
    await expect(page.getByTestId('bill-status')).toHaveText('Paid');
    await expect(page.getByTestId('sync-pending')).toHaveCount(0, { timeout: 30_000 });
    const bill = await openRefundOnMySales(page, 'Wale tab');

    // His My Sales lists the bill he served, with its receipt and no Refund; nor does the page describe one.
    await w.goto('/app/pos/my-sales');
    await w.getByTestId('filter-apply').click();
    await expect(w.getByTestId('report-table')).toContainText('Wale tab');
    await expect(w.locator('[data-testid^="sale-receipt-"]')).toHaveCount(1);
    await expect(w.locator('[data-testid^="sale-refund-"]')).toHaveCount(0);
    await expect(w.getByTestId('my-sales')).not.toContainText('refund a payment');

    // The server does not rely on that: neither route takes him in, with or without a manager's details.
    const own = await api(w, 'POST', refundPath(bill, 'refunds'), { amount: 100, reason: 'Without the right', idempotencyKey: 'e2e-waiter-own-01' });
    expect(own.status).toBe(403);
    const authorised = await api(w, 'POST', refundPath(bill, 'refunds/authorised'), { amount: 100, reason: 'Without the right', idempotencyKey: 'e2e-waiter-auth-01' });
    expect(authorised.status).toBe(403);
    const after = await api(page, 'GET', `/api/v1/orders/${bill.id}`);
    expect((after.body.result as BillRead).payments[0]!.refunded).toBe(0);
    await wale.context.close();
  });

  test('a gift card payment goes back onto the card or is paid out in cash, a bill that sold a card is refused while the card has been spent from (an unspent one is in gift-card-sale-refund.spec.ts), and a card payment says that no money is moved', async ({ page }) => {
    test.slow();
    await registerViaUi(page);
    await page.getByTestId('save-continue').click();
    await expect(page.getByTestId('brand-done')).toBeVisible();
    await page.goto('/app/staff');
    await expect(page).toHaveURL(/\/app\/staff$/);
    await page.goto('/app/settings/operations');
    await page.getByTestId('giftcard-months').fill('12');
    await page.getByTestId('settings-save').click();
    await expect(page.getByTestId('settings-msg')).toHaveText('Saved.');
    await page.goto('/app/inventory/items');
    await page.getByTestId('item-new').click();
    await page.getByTestId('item-name').fill('Soap');
    await page.getByTestId('item-price').fill('1000');
    await page.getByTestId('item-save').click();
    await expect(page.getByTestId('item-Soap')).toBeVisible();

    // A card worth 5,000 is sold for cash; two soaps are paid for with it (2,000); one soap by card (the stub payment provider the tests use).
    await openPos(page);
    await page.getByTestId('sell-gift-card').click();
    await page.getByTestId('gift-amount').fill('5000');
    await page.getByTestId('gift-name').fill('Bola Ade');
    await page.getByTestId('gift-start').click();
    await page.getByTestId('pay-tendered').fill('5000');
    await page.getByTestId('pay-confirm').click();
    await expect(page.getByTestId('gift-card-issued')).toBeVisible();
    const code = (await page.getByTestId('gift-card-code').innerText()).trim();
    await page.getByTestId('gift-card-done').click();
    await expect(page.getByTestId('sync-pending')).toHaveCount(0, { timeout: 30_000 });

    const bill = async (label: string, units: number): Promise<void> => {
      await page.getByTestId('new-bill').click();
      await page.getByTestId('nb-label').fill(label);
      await page.getByTestId('nb-create').click();
      for (let i = 0; i < units; i++) await page.getByTestId('product-Soap').click();
      await expect(page.getByTestId('line-Soap').getByTestId('line-qty')).toHaveValue(String(units));
      await expect(page.getByTestId('sync-pending')).toHaveCount(0, { timeout: 30_000 });
    };
    await bill('Two soaps', 2);
    await page.getByTestId('pay').click();
    await page.getByTestId('method-GiftCard').click();
    await page.getByTestId('gift-code').fill(code);
    await page.getByTestId('gift-check').click();
    await expect(page.getByTestId('gift-balance')).toContainText('5,000.00');
    await page.getByTestId('pay-confirm').click();
    await expect(page.getByTestId('bill-status')).toHaveText('Paid');
    await bill('One soap', 1);
    await page.getByTestId('pay').click();
    await page.getByTestId('method-Card').click();
    await page.getByTestId('pay-token').fill('tok_ok');
    await page.getByTestId('pay-confirm').click();
    await expect(page.getByTestId('bill-status')).toHaveText('Paid');
    await expect(page.getByTestId('sync-pending')).toHaveCount(0, { timeout: 30_000 });

    // The bill that sold the card (W11): money taken for a card goes back whole, and only while nothing was spent from it. Two soaps were paid with this card, so the screen offers the refund, fixed to the whole
    // payment (the amount cannot be typed over), and the server refuses it in its own words; nothing is refunded and the card is still good. (The refund of an unspent card is gift-card-sale-refund.spec.ts.)
    await page.goto('/app/pos/my-sales');
    await page.getByTestId('filter-apply').click();
    await expect(page.getByTestId('report-table')).toContainText('Two soaps');
    await page.locator('[data-testid^="sale-refund-"]').last().click();                     // the oldest bill is the card's own
    await expect(page.getByTestId('refund-gift-sale')).toContainText('cancelled with it');
    await expect(page.getByTestId('refund-gift-sale')).not.toContainText('cannot be refunded here');   // the old words, from before a card sale could be refunded
    await page.getByTestId('refund-open-0').click();
    await expect(page.getByTestId('refund-amount')).toHaveValue('5000');
    await expect(page.getByTestId('refund-amount')).toHaveAttribute('readonly', '');
    await expect(page.getByTestId('refund-left')).toContainText('The whole payment goes back at once');
    await page.getByTestId('refund-reason').fill('The customer returned the card');
    await page.getByTestId('refund-submit').click();
    await expect(page.getByTestId('refund-problem')).toContainText('Part of this card has already been spent, so the money cannot be refunded here.');
    await expect(page.getByTestId('refund-done')).toHaveCount(0);
    await page.getByTestId('refund-back').click();                                            // the form is still open: back to the bill's payments, then close
    await page.getByTestId('refund-close').click();

    // The card payment: ZestPoint says that no money moves (a demonstration payment here).
    await page.getByTestId('filter-search').fill('One soap');
    await page.getByTestId('filter-apply').click();
    await page.locator('[data-testid^="sale-refund-"]').first().click();
    await page.getByTestId('refund-open-0').click();
    await expect(page.getByTestId('refund-intro')).toContainText('Card (demonstration) payment of');
    await expect(page.getByTestId('refund-where')).toContainText('no money moved');
    await expect(page.getByTestId('refund-cash-out')).toHaveCount(0);                         // the cash-out choice is only for a gift card
    await page.getByTestId('refund-back').click();
    await page.getByTestId('refund-close').click();

    // The gift card payment: back onto the card by default, with a choice to pay it out in cash instead.
    await page.getByTestId('filter-search').fill('Two soaps');
    await page.getByTestId('filter-apply').click();
    await page.locator('[data-testid^="sale-refund-"]').first().click();
    await expect(page.getByTestId('refund-payment-0')).toContainText('Gift card');
    await page.getByTestId('refund-open-0').click();
    await expect(page.getByTestId('refund-where')).toHaveText('The money goes back onto the gift card.');
    await page.getByTestId('refund-cash-out').check();
    await expect(page.getByTestId('refund-where')).toHaveText('The money is paid out in cash, not put back on the card.');
    await page.getByTestId('refund-cash-out').uncheck();
    await page.getByTestId('refund-amount').fill('500');
    await page.getByTestId('refund-reason').fill('One soap was damaged');
    await page.getByTestId('refund-submit').click();
    await expect(page.getByTestId('refund-done')).toContainText(/Refund of .*500\.00 recorded\./);
    await page.getByTestId('refund-open-0').click();
    await page.getByTestId('refund-cash-out').check();
    await page.getByTestId('refund-amount').fill('300');
    await page.getByTestId('refund-reason').fill('Paid out in cash at the owner\'s say');
    await page.getByTestId('refund-submit').click();
    await expect(page.getByTestId('refund-done')).toContainText(/Refund of .*300\.00 recorded\./);
    await expect(page.getByTestId('refund-refunded-0')).toContainText('800.00 refunded');
    await page.getByTestId('refund-close').click();

    // The card: 5,000 less the 2,000 spent, 500 given back onto it; the 300 paid out in cash did not go back on.
    await page.goto('/app/pos/reports/gift-cards');
    await expect(page.getByTestId('gc-left-1')).toContainText('3,500.00');
  });

  test('the dialog is readable in a dark and a light company, fits a 390 px phone, says plainly when there is no connection, and Escape closes it', async ({ page, browser }) => {
    test.slow();
    await ownerWithBeans(page);                                                               // a bar is dark
    await sellBeans(page, 'Dark', 1);
    await openRefundOnMySales(page, 'Dark');
    await expectReadable(page, 'dark', 'list');
    await page.getByTestId('refund-open-0').click();
    await page.getByTestId('refund-reason').fill('Looking at the colours');
    await page.getByTestId('refund-amount').fill('99999');
    await expect(page.getByTestId('refund-amount-error')).toBeVisible();
    await expectReadable(page, 'dark', 'form');
    await page.getByTestId('refund-amount').fill('450');
    await expectReadable(page, 'dark', 'ready');

    // No connection: the dialog says so, the Refund button cannot be pressed, and it works again when the connection is back.
    await page.context().setOffline(true);
    await expect(page.getByTestId('refund-offline')).toContainText('A refund needs a connection');
    await expect(page.getByTestId('refund-submit')).toBeDisabled();
    await page.getByTestId('refund-back').click();
    await expect(page.getByTestId('refund-open-0')).toBeDisabled();
    await page.context().setOffline(false);
    await expect(page.getByTestId('refund-offline')).toHaveCount(0);
    await expect(page.getByTestId('refund-open-0')).toBeEnabled();

    // 390 px: nothing wider than the screen, the dialog inside it, buttons big enough for a thumb.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId('refund-open-0').click();
    await fits(page, 'the refund form');
    const frame = (await page.getByRole('dialog').boundingBox())!;
    expect(frame.x).toBeGreaterThanOrEqual(0);
    expect(frame.x + frame.width).toBeLessThanOrEqual(390);
    for (const id of ['refund-submit', 'refund-back']) {
      const b = (await page.getByTestId(id).boundingBox())!;
      expect(b.height, id).toBeGreaterThanOrEqual(44);
      expect(b.x + b.width, id).toBeLessThanOrEqual(390);
    }

    // Escape shuts the dialog and puts the focus back where it was.
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('refund-dialog')).toHaveCount(0);

    // A light company.
    const light = await newContext(browser);
    await ownerWithBeans(light.page, 'Restaurant');
    await sellBeans(light.page, 'Light', 1);
    await openRefundOnMySales(light.page, 'Light');
    await expectReadable(light.page, 'light', 'list');
    await light.page.getByTestId('refund-open-0').click();
    await light.page.getByTestId('refund-reason').fill('Looking at the colours');
    await light.page.getByTestId('refund-amount').fill('99999');
    await expect(light.page.getByTestId('refund-amount-error')).toBeVisible();
    await expectReadable(light.page, 'light', 'form');
    await light.page.getByTestId('refund-amount').fill('450');
    await expectReadable(light.page, 'light', 'ready');
    await light.context.close();
  });

  test('a refund whose answer was lost is sent again with the same key and recorded once', async ({ page }) => {
    test.slow();
    await ownerWithBeans(page);
    await sellBeans(page, 'Lost', 1);
    const bill = await openRefundOnMySales(page, 'Lost');

    // The first try reaches the server, which records it; the answer never gets back to the page.
    let lost = true;
    await page.route('**/payments/*/refunds/authorised', async (route) => {
      if (lost) { lost = false; await route.fetch(); await route.abort('failed'); } else await route.continue();
    });
    await page.getByTestId('refund-open-0').click();
    await page.getByTestId('refund-amount').fill('500');
    await page.getByTestId('refund-reason').fill('The answer gets lost');
    await page.getByTestId('refund-submit').click();
    await expect(page.getByTestId('refund-problem')).toContainText('Trying again is safe');
    await expect(page.getByTestId('refund-amount')).toHaveValue('500');                       // nothing typed is lost

    // The same press again: the server knows the key and says it is already recorded, so the page shows it, and it is on the bill once.
    await page.getByTestId('refund-submit').click();
    await expect(page.getByTestId('refund-done')).toContainText(/Refund of .*500\.00 recorded\./);
    await expect(page.getByTestId('refund-refunded-0')).toContainText('500.00 refunded');
    const after = await api(page, 'GET', `/api/v1/orders/${bill.id}`);
    expect((after.body.result as BillRead).payments[0]!.refunded).toBe(500);
  });

  test('a refund of cash by someone with no shift running says so, and is counted in no drawer', async ({ page, browser }) => {
    test.slow();
    const who = await ownerWithBeans(page);
    const adaCode = await addPinStaff(page, 'Ada Cashier', 'cashier', '4826');
    const ada = await newContext(browser);
    await pinSignIn(ada.page, who.slug, adaCode, '4826');
    await sellBeans(ada.page, 'Ada cash', 1);                                                 // 900 in cash, in Ada's drawer

    // The owner has never opened the till, so has no shift, and refunds 400 of it for Ada's customer.
    await page.goto('/app/pos/my-sales');
    await choose(page, 'filter-staff', 'Ada Cashier');
    await page.getByTestId('filter-apply').click();
    await page.locator('[data-testid^="sale-refund-"]').first().click();
    await page.getByTestId('refund-open-0').click();
    await expect(page.getByTestId('refund-where')).toHaveText('The cash goes back from your drawer.');
    await expect(page.getByTestId('refund-shift-warning')).toContainText('You have no shift running');
    await page.getByTestId('refund-amount').fill('400');
    await page.getByTestId('refund-reason').fill('A tin was dented');
    await page.getByTestId('refund-submit').click();
    await expect(page.getByTestId('refund-done')).toContainText(/Refund of .*400\.00 recorded\./);

    // The server did record it, but under no shift: Ada's drawer still counts the whole 900.
    await ada.page.goto('/app/pos/day-management');
    await expect(ada.page.getByTestId('day-cash')).toContainText(/Cash refunds\s*-\s*\S*0\.00/);
    await expect(ada.page.getByTestId('day-expected')).toContainText('900.00');
    await ada.context.close();
  });

  test('the till offers Refund beside Receipt on a bill it has just paid, and the bill on screen follows it to Refunded', async ({ page }) => {
    test.slow();
    await ownerWithBeans(page);
    await sellBeans(page, 'At the till', 2);                                                  // 1,800 in cash
    await expect(page.getByTestId('receipt')).toBeVisible();
    await page.getByTestId('refund-open').click();
    await expect(page.getByTestId('refund-payment-0')).toContainText('1,800.00');
    await page.getByTestId('refund-open-0').click();
    await page.getByTestId('refund-amount').fill('900');
    await page.getByTestId('refund-reason').fill('One tin came back');
    await page.getByTestId('refund-submit').click();
    await expect(page.getByTestId('refund-done')).toContainText(/Refund of .*900\.00 recorded\./);
    await page.getByTestId('refund-close').click();
    await expect(page.getByTestId('refund-dialog')).toHaveCount(0);
    await expect(page.getByTestId('bill-status')).toHaveText('Paid');                         // part of it is still paid
    await expect(page.getByTestId('refund-open')).toBeVisible();

    await page.getByTestId('refund-open').click();
    await page.getByTestId('refund-open-0').click();
    await expect(page.getByTestId('refund-amount')).toHaveValue('900');
    await page.getByTestId('refund-reason').fill('And the other one');
    await page.getByTestId('refund-submit').click();
    await expect(page.getByTestId('refund-done')).toBeVisible();
    await page.getByTestId('refund-close').click();
    await expect(page.getByTestId('bill-status')).toHaveText('Refunded');                     // the till took the server's figures
    await expect(page.getByTestId('refund-open')).toHaveCount(0);
    await expect(page.getByTestId('receipt')).toBeVisible();                                  // the receipt is still there
  });
});

/** Every piece of text in the dialog meets the 4.5 to 1 rule against what is really behind it, and the page is in the theme the company was given. */
async function expectReadable(page: Page, theme: 'dark' | 'light', view: 'list' | 'form' | 'ready'): Promise<void> {
  const luminance = await page.evaluate(() => {
    const c = getComputedStyle(document.querySelector('[role="dialog"]')!).backgroundColor.match(/\d+/g)!.map(Number);
    return (0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!) / 255;
  });
  expect(luminance < 0.5 ? 'dark' : 'light').toBe(theme);
  // 'form' is held to the rule with an error showing (the Refund button is not pressable then); 'ready' is the Refund button once it can be pressed.
  const selectors = view === 'list'
    ? ['[role="dialog"] h2', '[data-testid="refund-summary"]', '[data-testid="refund-payment-0"] p', '[data-testid="refund-open-0"]', '[data-testid="refund-close"]']
    : view === 'form'
      ? ['[data-testid="refund-intro"]', '[data-testid="refund-dialog"] label.app-label', '[data-testid="refund-left"]', '[data-testid="refund-amount-error"]', '[data-testid="refund-holder-note"]',
         '[data-testid="refund-stock-note"]', '[data-testid="refund-back"]']
      : ['[data-testid="refund-submit"]'];
  for (const selector of selectors) expect(await contrastOf(page, selector), `${theme} ${view}: ${selector}`).toBeGreaterThanOrEqual(4.5);
}
