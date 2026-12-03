import { Page, expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { Registered, contrastOf, newContext } from './helpers';
import { fits } from './phone-helpers';
import { openShift } from './price-difference-helpers';
import { RefundAnswer, addPinStaff, cents, fmt, openRefund, paidBill, pinSignIn, refundAnswer, seedBeans, sellBeans } from './refund-helpers';
import { api, makeItem, makeRate, ownerInApp, standardRate } from './till-tax-helpers';

/**
 * The refund slip (credit note, FND-222 / FND-271) and the company's switch for cash refunds (FND-221): the batch B1b-2b of the backend makes a slip in the refund's own save and
 * answers the refund with it; the website shows it at once with Print and Share (the same till paper as a receipt, and the same ways out), lists the bill's earlier slips to open
 * again, lets a manager switch a slip's web link off, and opens the link for the customer without signing in. The company can ask for an open shift before cash goes back, and the
 * 409 sentence of the server is shown with the way to start one. Nothing here is worked out on the page: the slip is the server's snapshot, and the specs compare the page with it.
 */

/** Watches the pages the browser makes to print (a hidden frame holding the paper) and keeps what each held. */
async function watchPrints(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __frames: string[] };
    w.__frames = [];
    new MutationObserver((list) => {
      for (const m of list) for (const n of Array.from(m.addedNodes)) if (n instanceof HTMLIFrameElement && n.dataset['testid'] === 'slip-print-frame') w.__frames.push(n.srcdoc);
    }).observe(document.body, { childList: true });
  });
}
const printed = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { __frames: string[] }).__frames);

test.describe('The refund slip', () => {
  test('a refund answers with its slip: goods, tax by rate and tip, how it went back and who made it; it prints, is shared as a picture and by its link, and the customer opens the link without signing in', async ({ page, browser }) => {
    test.setTimeout(420_000);
    // A device that can open its share sheet (a desktop browser has none): the page asks it for the picture and the words.
    await page.addInitScript(() => {
      const shared: unknown[] = [];
      (window as unknown as { __shared: unknown[] }).__shared = shared;
      (navigator as unknown as { canShare: () => boolean }).canShare = () => true;
      (navigator as unknown as { share: (d: unknown) => Promise<void> }).share = async (d) => { shared.push(d); };
    });
    const who = await ownerInApp(page);
    await standardRate(page);                                                        // the default rate: Std 7.5 %, prices exclude tax
    const reduced = await makeRate(page, 'Reduced', 5);
    await makeItem(page, 'Beans', 1000);
    await makeItem(page, 'Rice', 800, { taxRateId: reduced });
    await openShift(page);
    const bill = await paidBill(page, 'Slipped', [['Beans', 2], ['Rice', 1]], 300);   // 2,800 and 190 of tax, and a tip of 300

    await openRefund(page, 'Slipped');
    await expect(page.getByTestId('refund-slips')).toHaveCount(0);                    // nothing has been refunded yet, so there is no slip to list
    await page.getByTestId('refund-open-0').click();
    await page.getByTestId('refund-amount').fill('1645');
    await page.getByTestId('refund-reason').fill('The customer sent half of it back');
    const answered = refundAnswer(page);
    await page.getByTestId('refund-submit').click();
    const answer = await answered;
    const slip = answer.refundSlip!;
    expect(slip, 'the refund is answered with its slip').toBeTruthy();
    expect(cents(slip.goods) + cents(slip.tax) + cents(slip.tip)).toBe(cents(slip.amount));      // goods, tax and tip are the refund
    expect(slip.amount).toBe(1645);
    expect(slip.taxByRate.map((t) => t.name).sort()).toEqual(['Reduced', 'Std']);
    expect(slip.tip).toBeGreaterThan(0);

    // The slip is on screen at once, in the words and with the figures the server sent.
    await expect(page.getByTestId('refund-done')).toContainText(/Refund of .*1,645\.00 recorded\./);
    await expect(page.getByTestId('refund-slips')).toBeVisible();
    const view = page.getByTestId(`refund-slip-${slip.number}`).getByTestId('slip-view');
    await expect(view).toBeVisible();
    await expect(view.getByTestId('slip-heading')).toHaveText('REFUND SLIP');
    await expect(view.getByTestId('slip-number')).toHaveText(`Slip #${slip.number}, bill #${slip.orderNumber}`);
    await expect(view.getByTestId('slip-goods')).toHaveText(new RegExp(`${fmt(slip.goods).replace('.', '\\.')}$`));
    await expect(view.getByTestId('slip-tax')).toContainText(fmt(slip.tax));
    await expect(view.getByTestId('slip-tip')).toContainText(fmt(slip.tip));
    await expect(view.getByTestId('slip-total')).toContainText('1,645.00');
    for (const t of slip.taxByRate) await expect(view.getByTestId(`slip-tax-${t.name}`)).toContainText(fmt(t.tax));
    await expect(view.getByTestId('slip-method')).toHaveText(/Cash$/);
    await expect(view.getByTestId('slip-how')).toHaveText('Paid back in cash.');
    await expect(view.getByTestId('slip-by')).toHaveText(`Refunded by ${slip.refundedBy}`);
    await expect(view.getByTestId('slip-approved')).toHaveCount(0);                    // an owner needs nobody to approve
    await expect(view.getByTestId('slip-bill-total')).toContainText(fmt(bill.total + 300));      // what the bill came to, the tip included
    await expect(view.getByTestId('slip-refunded-so-far')).toContainText('1,645.00');
    // The reason is for the person who made the refund, on their own screen; it is not on the paper.
    await expect(view.getByTestId('slip-reason')).toHaveText('Why: The customer sent half of it back');

    // Print: a page holding the slip only, without the reason and without the screen around it.
    await watchPrints(page);
    await page.getByTestId('slip-print').click();
    await expect.poll(async () => (await printed(page)).length).toBe(1);
    const paper = (await printed(page))[0]!;
    expect(paper).toContain('REFUND SLIP');
    expect(paper).toContain(fmt(slip.goods));
    expect(paper).toContain('Paid back in cash.');
    expect(paper).toContain('@page { margin: 0; }');
    expect(paper).not.toContain('The customer sent half of it back');
    expect(paper).not.toContain('Why:');
    expect(paper).not.toContain('btn-primary');

    // Share: the device's share sheet gets a picture and words that carry the link, never the reason; a picture can be downloaded; the link is in the QR code and in each message.
    await page.getByTestId('slip-share-sheet').click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared.length)).toBe(1);
    const sharedWith = await page.evaluate(() => { const d = (window as unknown as { __shared: { files?: File[]; text?: string }[] }).__shared[0]!; return { file: d.files?.[0]?.name ?? null, type: d.files?.[0]?.type ?? null, text: d.text ?? '' }; });
    expect(sharedWith.file).toBe(`refund-slip-${slip.number}.png`);
    expect(sharedWith.type).toBe('image/png');
    expect(sharedWith.text).toContain('/rs/');
    expect(sharedWith.text).not.toContain('The customer sent half of it back');
    const download = page.waitForEvent('download');
    await page.getByTestId('slip-download').click();
    expect((await download).suggestedFilename()).toBe(`refund-slip-${slip.number}.png`);
    const link = (await page.getByTestId('slip-qr').getAttribute('data-link'))!;
    expect(link).toMatch(/\/rs\/[A-Za-z0-9_-]{40,}$/);
    expect(link.endsWith(slip.shareToken!)).toBe(true);
    await expect(page.getByTestId('slip-qr').locator('svg')).toBeVisible();
    const encoded = encodeURIComponent(link);
    expect(await page.getByTestId('slip-whatsapp').getAttribute('href')).toContain(`https://wa.me/?text=`);
    expect(await page.getByTestId('slip-whatsapp').getAttribute('href')).toContain(encoded);
    expect(await page.getByTestId('slip-email').getAttribute('href')).toMatch(/^mailto:\?subject=/);
    expect(await page.getByTestId('slip-email').getAttribute('href')).toContain(encoded);
    expect(await page.getByTestId('slip-sms').getAttribute('href')).toContain(encoded);
    await page.getByTestId('slip-copy').click();
    await expect(page.getByTestId('slip-share-note')).toContainText(/Link copied\.|Copy this link/);
    await expect(page.getByTestId('slip-no-link')).toHaveCount(0);
    await expect(page.getByTestId('slip-switch-off')).toBeVisible();                   // the owner holds the refund right

    // The slip is found again from My Sales: the bill's row has Refund slips, and the window lists it, closed until it is opened.
    await page.getByTestId('refund-close').click();
    await expect(page.locator('[data-testid^="sale-slips-"]')).toHaveCount(1);
    await page.locator('[data-testid^="sale-slips-"]').first().click();
    await expect(page.getByTestId(`refund-slip-${slip.number}`)).toContainText(`Slip ${slip.number}:`);
    await expect(page.getByTestId(`refund-slip-${slip.number}`)).toContainText('1,645.00 refunded');
    await expect(page.getByTestId(`refund-slip-${slip.number}`).getByTestId('slip-view')).toHaveCount(0);
    await page.getByTestId(`refund-slip-toggle-${slip.number}`).click();
    await expect(page.getByTestId('slip-view')).toBeVisible();
    await expect(page.getByTestId(`refund-slip-toggle-${slip.number}`)).toHaveAttribute('aria-expanded', 'true');

    // The customer opens the link on their own phone: no sign-in, the same slip, no reason, nothing else of the business, and it fits a 390 px screen.
    const customer = await newContext(browser);
    const phone = customer.page;
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.goto(new URL(link).pathname);
    await expect(phone.getByTestId('public-refund-slip')).toContainText('Your refund slip from');
    await expect(phone.getByTestId('slip-view')).toContainText('REFUND SLIP');
    await expect(phone.getByTestId('slip-goods')).toContainText(fmt(slip.goods));
    await expect(phone.getByTestId('slip-total')).toContainText('1,645.00');
    await expect(phone.getByTestId('slip-view')).not.toContainText('The customer sent half of it back');
    await expect(phone.getByTestId('slip-reason')).toHaveCount(0);
    await expect(phone.getByTestId('main-nav')).toHaveCount(0);
    await fits(phone, 'the customer\'s slip page');
    // The customer's page is dark words on a white card whatever the company's colours: everything beside the paper can be read (the Print button takes the company's colour and is left to its own check).
    for (const selector of ['[data-testid="slip-view"] [data-testid="slip-total"]', '[data-testid="slip-qr"] + p', '[data-testid="slip-download"]', '[data-testid="slip-copy"]', '[data-testid="slip-whatsapp"]'])
      expect(await contrastOf(phone, selector), `the customer's page: ${selector}`).toBeGreaterThanOrEqual(4.5);
    const open = await phone.evaluate(async (token) => { const r = await fetch(`/api/v1/public/refund-slips/${token}`); return { status: r.status, body: await r.json() }; }, slip.shareToken!);
    expect(open.status).toBe(200);
    expect(open.body.result.reason).toBeNull();                                         // the server leaves the typed reason out of what the link shows
    await phone.goto('/rs/this-is-not-a-real-slip-link-0000000000000000000000');
    await expect(phone.getByTestId('public-refund-slip-error')).toContainText('not valid');
    await customer.context.close();
    expect(who.slug).toBeTruthy();
  });

  test('a cashier refunds with a manager and the slip says who approved it; only a holder of the refund right switches its link off, for good, and the slip still prints; a colleague is given no link', async ({ page, browser }) => {
    test.setTimeout(480_000);
    const who: Registered = await ownerInApp(page);
    await seedBeans(page);
    const adaCode = await addPinStaff(page, 'Ada Cashier', 'cashier', '4826');
    const gmCode = await addPinStaff(page, 'Gideon Manager', 'general-manager', '5937');
    const walCode = await addPinStaff(page, 'Wale Waiter', 'waiter', '4826');

    const ada = await newContext(browser);
    const a = ada.page;
    await pinSignIn(a, who.slug, adaCode, '4826');
    await sellBeans(a, 'Ada slip', 2);                                                   // 1,800 in cash
    await openRefund(a, 'Ada slip');
    await a.getByTestId('refund-open-0').click();
    await a.getByTestId('refund-amount').fill('500');
    await a.getByTestId('refund-reason').fill('Wrong order taken');
    await a.getByTestId('auth-code').fill(gmCode);
    await a.getByTestId('auth-pin').fill('5937');
    const answered = refundAnswer(a);
    await a.getByTestId('refund-submit').click();
    const answer = await answered;
    const slip = answer.refundSlip!;
    const route = `/api/v1/orders/${answer.id}/refunds/${slip.refundId}/slip/switch-off-link`;

    // The slip names both people. A cashier took the payment, so she holds the link; she does not hold the refund right, so she is not offered the switch.
    const view = a.getByTestId(`refund-slip-${slip.number}`);
    await expect(view.getByTestId('slip-by')).toHaveText('Refunded by Ada Cashier');
    await expect(view.getByTestId('slip-approved')).toHaveText('Approved by Gideon Manager');
    await expect(view.getByTestId('slip-qr')).toBeVisible();
    await expect(view.getByTestId('slip-switch-off')).toHaveCount(0);
    const refusedSwitch = await api(a, 'POST', route, {});
    expect(refusedSwitch.status).toBe(403);                                              // the server does not rely on the screen
    const still = await api(a, 'GET', `/api/v1/orders/${answer.id}`);
    expect((still.body.result as RefundAnswer).refundSlips[0]!.shareToken).toBe(slip.shareToken);

    // A colleague who may read the bill but is not among the people who hold its slips is given the slip without its link or its reason: the server's own answer for the person
    // (Wale, who takes no payments, is refused outright), shown as the page shows an answer without a link.
    const wale = await newContext(browser);
    await pinSignIn(wale.page, who.slug, walCode, '4826');
    const waleSlip = await api(wale.page, 'GET', `/api/v1/orders/${answer.id}/refunds/${slip.refundId}/slip`);
    expect(waleSlip.status).toBe(403);
    await wale.context.close();
    await a.route('**/api/v1/orders/*', async (r) => {
      if (r.request().method() !== 'GET') { await r.continue(); return; }
      const real = await r.fetch();
      const body = await real.json();
      for (const s of body.result.refundSlips ?? []) { s.shareToken = null; s.reason = null; }
      await r.fulfill({ response: real, json: body });
    });
    await openRefund(a, 'Ada slip');
    await a.getByTestId(`refund-slip-toggle-${slip.number}`).click();
    await expect(a.getByTestId('slip-no-link')).toContainText('You are not given the web link of this slip');
    await expect(a.getByTestId('slip-qr')).toHaveCount(0);
    await expect(a.getByTestId('slip-print')).toBeVisible();                              // printing, sharing a picture and downloading are still there
    await expect(a.getByTestId('slip-download')).toBeVisible();
    await expect(a.getByTestId('slip-reason')).toHaveCount(0);
    await a.unroute('**/api/v1/orders/*');
    await a.getByTestId('refund-close').click();

    // The link works until a manager switches it off.
    const customer = await newContext(browser);
    const before = await customer.page.goto(`/api/v1/public/refund-slips/${slip.shareToken}`);
    expect(before!.status()).toBe(200);

    // The owner holds the refund right: he finds the slip under Ada's bills, is asked to be sure, and switches the link off.
    await openRefund(page, 'Ada slip', 'Ada Cashier');
    await page.getByTestId(`refund-slip-toggle-${slip.number}`).click();
    await expect(page.getByTestId('slip-switch-off')).toBeVisible();
    await page.getByTestId('slip-switch-off').click();
    await expect(page.getByTestId('slip-switch-off-ask')).toContainText('Anyone who holds this link will no longer be able to open the slip');
    await page.getByTestId('slip-switch-off-cancel').click();
    await expect(page.getByTestId('slip-switch-off-ask')).toHaveCount(0);
    await expect(page.getByTestId('slip-qr')).toBeVisible();                              // "No, keep it" changed nothing
    await page.getByTestId('slip-switch-off').click();
    await page.getByTestId('slip-switch-off-confirm').click();
    await expect(page.getByTestId('refund-slip-notice')).toContainText(`The link to slip ${slip.number} is switched off.`);
    await expect(page.getByTestId('slip-no-link')).toContainText('switched off by a manager');
    await expect(page.getByTestId('slip-qr')).toHaveCount(0);
    await expect(page.getByTestId('slip-switch-off')).toHaveCount(0);

    // For good: the customer's link is no longer valid, and the page says so; the slip still prints for people who are signed in.
    const after = await customer.page.goto(`/api/v1/public/refund-slips/${slip.shareToken}`);
    expect(after!.status()).toBe(404);
    await customer.page.goto(`/rs/${slip.shareToken}`);
    await expect(customer.page.getByTestId('public-refund-slip-error')).toContainText('not valid');
    await customer.context.close();
    await watchPrints(page);
    await page.getByTestId('slip-print').click();
    await expect.poll(async () => (await printed(page)).length).toBe(1);
    expect((await printed(page))[0]).toContain('REFUND SLIP');
    const reread = await api(a, 'GET', `/api/v1/orders/${answer.id}`);
    const kept = (reread.body.result as RefundAnswer).refundSlips[0]!;
    expect(kept.shareToken).toBeNull();
    expect(kept.linkSwitchedOff).toBe(true);

    // It is on the activity log, under Refunds.
    await page.goto('/app/staff');
    await page.getByTestId('tab-activity').click();
    await page.getByTestId('audit-filter').selectOption('pos.refund');
    await expect(page.getByTestId('audit-table')).toContainText('pos.refund.slip_link_switched_off');
    await expect(page.getByTestId('audit-table')).toContainText('pos.refund.processed');
    await ada.context.close();
  });

  test('the slip is readable in a dark and a light company and fits a 390 px phone', async ({ page, browser }) => {
    test.setTimeout(480_000);
    const look = async (p: Page, theme: 'dark' | 'light', label: string): Promise<void> => {
      await makeItem(p, 'Tin', 1000);
      await openShift(p);
      const bill = await paidBill(p, label, [['Tin', 2]], 0);
      const refunded = await api(p, 'POST', `/api/v1/orders/${bill.id}/payments/${bill.payment}/refunds/authorised`, { amount: 700, reason: 'Looking at the colours', idempotencyKey: `look-${randomUUID()}` });
      expect(refunded.status, JSON.stringify(refunded.body).slice(0, 200)).toBeLessThan(300);
      await openRefund(p, label);
      const n = (refunded.body.result as RefundAnswer).refundSlip!.number;
      await p.getByTestId(`refund-slip-toggle-${n}`).click();
      const luminance = await p.evaluate(() => {
        const c = getComputedStyle(document.querySelector('[role="dialog"]')!).backgroundColor.match(/\d+/g)!.map(Number);
        return (0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!) / 255;
      });
      expect(luminance < 0.5 ? 'dark' : 'light').toBe(theme);
      for (const selector of ['[data-testid="refund-slips"] h3', `[data-testid="refund-slip-${n}"] > div > p`, `[data-testid="refund-slip-toggle-${n}"]`, '[data-testid="slip-print"]', '[data-testid="slip-download"]',
        '[data-testid="slip-copy"]', '[data-testid="slip-switch-off"]', '[data-testid="slip-qr"] + p', '[data-testid="slip-total"]', '[data-testid="slip-goods"]', '[data-testid="slip-how"]'])
        expect(await contrastOf(p, selector), `${theme}: ${selector}`).toBeGreaterThanOrEqual(4.5);
      await p.setViewportSize({ width: 390, height: 844 });
      await fits(p, `the slip window of the ${theme} company at 390 px`);
      const frame = (await p.getByRole('dialog').boundingBox())!;
      expect(frame.x).toBeGreaterThanOrEqual(0);
      expect(frame.x + frame.width).toBeLessThanOrEqual(390);
      for (const id of ['slip-print', 'slip-download', 'slip-copy']) {
        const b = (await p.getByTestId(id).boundingBox())!;
        expect(b.height, id).toBeGreaterThanOrEqual(44);
        expect(b.x + b.width, id).toBeLessThanOrEqual(390);
      }
    };
    await ownerInApp(page);                                                              // a bar is dark
    await look(page, 'dark', 'Dark slip');
    const light = await newContext(browser);
    await ownerInApp(light.page, 'Restaurant');
    await look(light.page, 'light', 'Light slip');
    await light.context.close();
  });
});

test.describe('Cash refunds need an open shift', () => {
  test('the switch is in Settings, is remembered and is on the activity log; with it on, a cash refund by someone with no shift running is told so first, the server\'s sentence is shown with the way to start a shift, and the refund goes through once a shift is running', async ({ page, browser }) => {
    test.setTimeout(480_000);
    const who = await ownerInApp(page);
    await seedBeans(page);
    const adaCode = await addPinStaff(page, 'Ada Cashier', 'cashier', '4826');
    const ada = await newContext(browser);
    await pinSignIn(ada.page, who.slug, adaCode, '4826');
    await sellBeans(ada.page, 'Ada cash', 1);                                           // 900 in cash, in Ada's drawer

    // The switch: off by default, then on; it is still on after a reload.
    await page.goto('/app/settings/operations');
    await expect(page.getByTestId('require-shift-refund')).not.toBeChecked();
    await page.getByTestId('require-shift-refund').check();
    await page.getByTestId('settings-save').click();
    await expect(page.getByTestId('settings-msg')).toHaveText('Saved.');
    await page.reload();
    await expect(page.getByTestId('require-shift-refund')).toBeChecked();
    const read = await api(page, 'GET', '/api/v1/settings/operations');
    expect(read.body.result.requireOpenShiftToRefundCash).toBe(true);
    await page.goto('/app/staff');
    await page.getByTestId('tab-activity').click();
    await page.getByTestId('audit-filter').selectOption('settings.');
    await expect(page.getByTestId('audit-table')).toContainText('settings.refund_cash_shift.changed');

    // The owner has no shift running and refunds cash from Ada's bill: told before trying, refused by the server in its own words, and shown the way out.
    await openRefund(page, 'Ada cash', 'Ada Cashier');
    await page.getByTestId('refund-open-0').click();
    await expect(page.getByTestId('refund-shift-required')).toContainText('Your company does not let cash go back without a shift running');
    await expect(page.getByTestId('refund-shift-warning')).toHaveCount(0);
    await expect(page.getByTestId('refund-shift-link')).toBeVisible();
    await page.getByTestId('refund-amount').fill('400');
    await page.getByTestId('refund-reason').fill('A tin was dented');
    await page.getByTestId('refund-submit').click();
    await expect(page.getByTestId('refund-problem')).toContainText('Start your shift (Start / End of Day) before refunding cash');
    await expect(page.getByTestId('refund-problem-link')).toHaveText('Open Start / End of Day');
    await expect(page.getByTestId('refund-amount')).toHaveValue('400');                  // what was typed is kept
    const untouched = await api(page, 'GET', '/api/v1/orders?search=Ada%20cash&pageSize=5');
    const billId = (untouched.body.result.items as { id: string }[])[0]!.id;
    expect(((await api(page, 'GET', `/api/v1/orders/${billId}`)).body.result as { payments: { refunded: number }[] }).payments[0]!.refunded).toBe(0);

    // The link takes the person to Start / End of Day; with a shift running the same refund goes through, and its slip says so.
    await page.getByTestId('refund-problem-link').click();
    await expect(page).toHaveURL(/\/app\/pos\/day-management/);
    await page.getByTestId('day-float-confirm').check();
    await page.getByTestId('day-start-btn').click();
    await expect(page.getByTestId('day-cash')).toBeVisible();
    await openRefund(page, 'Ada cash', 'Ada Cashier');
    await page.getByTestId('refund-open-0').click();
    await expect(page.getByTestId('refund-shift-required')).toHaveCount(0);
    await expect(page.getByTestId('refund-shift-warning')).toHaveCount(0);
    await page.getByTestId('refund-amount').fill('400');
    await page.getByTestId('refund-reason').fill('A tin was dented');
    await page.getByTestId('refund-submit').click();
    await expect(page.getByTestId('refund-done')).toContainText(/Refund of .*400\.00 recorded\./);
    await expect(page.getByTestId('slip-how')).toHaveText('Paid back in cash.');
    await ada.context.close();
  });
});
