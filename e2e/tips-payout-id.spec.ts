import { Page, expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { choose } from './helpers';
import { headBranch, makeBill, openShift } from './price-difference-helpers';
import { api, makeItem, ownerInApp } from './till-tax-helpers';

/**
 * A tips payout carries an id (FND-244 / FND-271, a breaking change of the backend's batch B1b-2b): the Tips screen and the ledger's Pay out tips form send a new Guid for each payout, keep it
 * across a lost answer, and renew it only when the server says it knows the id for a different payout. A repeat is recorded once, and the server's "That payout was already recorded." is a
 * success. Without an id the server answers 400, which is why both forms must send one.
 */

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A paid bill whose tip is held for the owner (made through the API; the till has its own specs). */
async function heldTip(page: Page, tip: number): Promise<void> {
  await makeItem(page, 'Lunch', 5000);
  await openShift(page);
  const bill = await makeBill(page, 'Tipped', [['Lunch', 1]]);
  const total = ((await api(page, 'GET', `/api/v1/orders/${bill}`)).body.result as { total: number }).total;
  const paid = await api(page, 'POST', `/api/v1/orders/${bill}/payments`, { method: 'Cash', amount: total + tip, tip, cashTendered: total + tip, token: null, idempotencyKey: `pay-${randomUUID()}`, rowVersion: null });
  expect(paid.status, JSON.stringify(paid.body).slice(0, 200)).toBeLessThan(300);
}

/** Every request body that reaches the server for a payout, in order. */
function payoutBodies(page: Page, path: RegExp): { id?: string; amount?: number }[] {
  const bodies: { id?: string; amount?: number }[] = [];
  page.on('request', (r) => { if (r.method() === 'POST' && path.test(r.url())) bodies.push(r.postDataJSON() as { id?: string; amount?: number }); });
  return bodies;
}

/** The first request for the path reaches the server and is recorded there; its answer never gets back to the page. */
async function loseTheFirstAnswer(page: Page, glob: string): Promise<void> {
  let lost = true;
  await page.route(glob, async (route) => {
    if (route.request().method() === 'POST' && lost) { lost = false; await route.fetch(); await route.abort('failed'); } else await route.continue();
  });
}

test.describe('A tips payout carries an id (FND-244)', () => {
  test('the Tips screen sends an id, a lost answer is repeated with the same id and recorded once, and the id is renewed only after the server says it knows it for another payout', async ({ page }) => {
    test.setTimeout(300_000);
    await ownerInApp(page);
    await heldTip(page, 1000);

    // Without an id the server refuses: that is why the form has to send one.
    const branch = await headBranch(page);
    const me = ((await api(page, 'GET', '/api/v1/me/colleagues')).body.result as { id: string }[])[0]!.id;
    const bare = await api(page, 'POST', '/api/v1/tips/payouts', { branchId: branch, kind: 'Staff', membershipId: me, amount: 100, paidOn: new Date().toISOString().slice(0, 10), method: 'Cash' });
    expect(bare.status).toBe(400);
    expect(bare.body.errors?.['id']?.[0], JSON.stringify(bare.body)).toBeTruthy();

    await page.goto('/app/pos/tips');
    await expect(page.getByTestId('tips-held')).toContainText('1,000.00');
    const bodies = payoutBodies(page, /\/api\/v1\/tips\/payouts$/);
    await loseTheFirstAnswer(page, '**/api/v1/tips/payouts');

    // First payout, 300: the answer is lost, the form says trying again is safe and keeps what was typed; the same press again sends the same id and is recorded once.
    await page.getByTestId('tip-pay-Ada Obi').click();
    await page.getByTestId('tip-amount').fill('300');
    await page.getByTestId('tip-save').click();
    await expect(page.getByTestId('tip-form-error')).toContainText('Trying again is safe: the payout is recorded once.');
    await expect(page.getByTestId('tip-amount')).toHaveValue('300');
    await page.getByTestId('tip-save').click();
    await expect(page.getByText('That payout was already recorded.')).toBeVisible();
    await expect(page.getByTestId('tips-paid')).toContainText('300.00');
    await expect(page.getByTestId('tips-held')).toContainText('700.00');
    await expect(page.getByTestId('tips-entry-1')).toBeVisible();
    await expect(page.getByTestId('tips-entry-2')).toHaveCount(0);                            // one payout, not two
    expect(bodies).toHaveLength(2);
    expect(bodies[0]!.id).toMatch(GUID);
    expect(bodies[1]!.id).toBe(bodies[0]!.id);

    // The next payout is a new payout: a new id, recorded at once, with the plain sentence.
    await page.getByTestId('tips-staff').locator('tbody tr').first().getByRole('button', { name: 'Pay out' }).click();
    await page.getByTestId('tip-amount').fill('100');
    await page.getByTestId('tip-save').click();
    await expect(page.getByTestId('tips-entry-2')).toBeVisible();
    await expect(page.getByTestId('tips-entry-3')).toHaveCount(0);
    expect(bodies).toHaveLength(3);
    expect(bodies[2]!.id).toMatch(GUID);
    expect(bodies[2]!.id).not.toBe(bodies[0]!.id);

    // The server knows an id for a payout whose answer was lost and which was then changed on screen: it says so (409), the form says to look in the list first and sends a new id.
    await page.unroute('**/api/v1/tips/payouts');
    await loseTheFirstAnswer(page, '**/api/v1/tips/payouts');
    await page.getByTestId('tips-staff').locator('tbody tr').first().getByRole('button', { name: 'Pay out' }).click();
    await page.getByTestId('tip-amount').fill('50');
    await page.getByTestId('tip-save').click();
    await expect(page.getByTestId('tip-form-error')).toContainText('Trying again is safe');
    await page.getByTestId('tip-amount').fill('60');                                           // changed after the first try was recorded
    await page.getByTestId('tip-save').click();
    await expect(page.getByTestId('tip-form-error')).toContainText('already used for a different payout');
    await expect(page.getByTestId('tip-form-error')).toContainText('look there before you record it again');
    expect(bodies).toHaveLength(5);
    expect(bodies[4]!.id).toBe(bodies[3]!.id);                                                 // the 409 was answered for the same id
    await page.getByTestId('tip-save').click();                                                // a new id for what is on screen: the 60 is a payout of its own
    await expect(page.getByTestId('tips-entry-3')).toBeVisible();                              // the 50 whose answer was lost
    await expect(page.getByTestId('tips-entry-4')).toBeVisible();                              // the 60
    await expect(page.getByTestId('tips-entry-5')).toHaveCount(0);
    expect(bodies).toHaveLength(6);
    expect(bodies[5]!.id).not.toBe(bodies[3]!.id);
    await expect(page.getByTestId('tips-paid')).toContainText('510.00');                       // 300 + 100 + 50 + 60, each once
  });

  test('the ledger\'s Pay out tips form sends an id too: a lost answer is repeated safely, the server\'s sentence is shown, and the register holds one payout', async ({ page }) => {
    test.setTimeout(300_000);
    await ownerInApp(page);
    await heldTip(page, 800);
    await page.goto('/app/ledger/entries');
    const bodies = payoutBodies(page, /\/api\/v1\/ledger\/entries\/tip-payout$/);
    await loseTheFirstAnswer(page, '**/api/v1/ledger/entries/tip-payout');

    await page.getByTestId('entry-new-tips').click();
    await expect(page.getByTestId('tip-payout-form')).toBeVisible();
    await choose(page, 'tip-payout-staff', 'Ada Obi');
    await page.getByTestId('tip-payout-amount').fill('200');
    await page.getByTestId('tip-payout-submit').click();
    // The answer was lost: the form says that trying again is safe, stays open and can be pressed again (it used to refuse a repeat and send the person to the Tips screen).
    await expect(page.getByTestId('tip-payout-problem')).toContainText('Trying again is safe: the payout is recorded once.');
    await expect(page.getByTestId('tip-payout-uncertain')).toHaveCount(0);
    await expect(page.getByTestId('tip-payout-submit')).toBeEnabled();
    await page.getByTestId('tip-payout-submit').click();
    await expect(page.getByTestId('entries-notice')).toContainText('That payout was already recorded.');
    await expect(page.getByTestId('entries-notice')).toContainText('Payout 1 of 200.00');
    expect(bodies).toHaveLength(2);
    expect(bodies[0]!.id).toMatch(GUID);
    expect(bodies[1]!.id).toBe(bodies[0]!.id);

    // Another payout from the same form: a new id, and the plain notice.
    await page.getByTestId('entry-new-tips').click();
    await choose(page, 'tip-payout-staff', 'Ada Obi');
    await page.getByTestId('tip-payout-amount').fill('100');
    await page.getByTestId('tip-payout-submit').click();
    await expect(page.getByTestId('entries-notice')).toContainText('Payout 2 of 100.00');
    await expect(page.getByTestId('entries-notice')).not.toContainText('already recorded');
    expect(bodies).toHaveLength(3);
    expect(bodies[2]!.id).not.toBe(bodies[0]!.id);

    // The register has each payout once.
    await page.goto('/app/pos/tips');
    await expect(page.getByTestId('tips-paid')).toContainText('300.00');
    await expect(page.getByTestId('tips-entry-1')).toBeVisible();
    await expect(page.getByTestId('tips-entry-2')).toBeVisible();
    await expect(page.getByTestId('tips-entry-3')).toHaveCount(0);
  });
});
