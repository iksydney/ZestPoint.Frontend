import { Locator, Page, expect, test } from '@playwright/test';
import { openPos, registerViaUi } from './helpers';

/**
 * A cashier who taps a product twice and then Pay must never lose a tap (FND-180, FND-181, and the same race in FND-158 and FND-106).
 *
 * The cause (found 2026-11-24): the till applies every tap to the bill on the device at once and tells the server a moment later, and each time
 * the server confirms a change the till reads the bill again and takes the server's version. A read that was started BEFORE a later tap came
 * back AFTER it, and replaced the bill on screen with the older one: the second tap vanished from the screen (and, when the next tap was made
 * on that older bill, from the bill for good). Under load the answer can be slow enough for that to happen; here it is made to happen on
 * purpose, by holding the answer to one read until what was tapped meanwhile has been sent.
 *
 *  - a late answer to an earlier read of the bill is thrown away (the next one, which follows the tap, shows the truth);
 *  - choosing the bill that is already open reads it again, and a tap made while that read is on its way is kept;
 *  - the guard that already held: two taps and then Pay quickly, or two taps and then Send, on a slow connection, lose nothing.
 */

const PRODUCT = 'Race Cola';
/** One bill, read by its id: `GET /api/v1/orders/<guid>` (the list of bills has a query and does not match). */
const ONE_BILL = /\/api\/v1\/orders\/[0-9a-f-]{36}$/;

async function ownerWithCola(page: Page): Promise<void> {
  await registerViaUi(page);
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
  await page.goto('/app/inventory/items');
  await page.getByTestId('item-new').click();
  await page.getByTestId('item-name').fill(PRODUCT);
  await page.getByTestId('item-price').fill('1000');
  await page.getByTestId('item-save').click();
  await expect(page.getByTestId(`item-${PRODUCT}`)).toBeVisible();
}

/** A new bill, and the till at rest: the server has the bill, the device has taken the server's version, nothing is waiting. */
async function restingBill(page: Page, label: string): Promise<void> {
  await openPos(page);
  await expect(page.getByTestId('product-grid')).toContainText(PRODUCT);
  await page.getByTestId('new-bill').click();
  await page.getByTestId('nb-label').fill(label);
  await page.getByTestId('nb-create').click();
  await expect(page.getByTestId('current-bill')).toContainText(label);
  await expect(page.getByTestId('sync-pending')).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByTestId(`bill-${label}`)).not.toContainText('pending');           // the bill on the list is the server's own again
}

interface HeldReads {
  /** The server has answered the first read, and the page has not been given the answer yet. */
  readonly reached: Promise<void>;
  /** The second read's answer has been given to the page. */
  readonly secondGiven: Promise<void>;
  /** Gives the page the first read's answer, now much older than the bill. */
  release(): void;
}

/** Holds the answer to the FIRST read of a bill: the server answers at once (with the bill as it is then), the page is given the answer when `release` is called. */
async function holdFirstRead(page: Page): Promise<HeldReads> {
  let reads = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let reached!: () => void;
  const reachedPromise = new Promise<void>((resolve) => { reached = resolve; });
  let secondGiven!: () => void;
  const secondPromise = new Promise<void>((resolve) => { secondGiven = resolve; });
  await page.route(ONE_BILL, async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const mine = ++reads;
    const response = await route.fetch();
    if (mine === 1) { reached(); await gate; }
    await route.fulfill({ response });
    if (mine === 2) secondGiven();
  });
  return { reached: reachedPromise, secondGiven: secondPromise, release };
}

/** A late answer changes nothing: the figure is looked at for a while after it, and one that turns wrong and stays wrong is caught. */
async function staysAt(page: Page, box: Locator, value: string): Promise<void> {
  const until = Date.now() + 1500;
  while (Date.now() < until) {
    await expect(box).toHaveValue(value, { timeout: 500 });
    await page.waitForTimeout(100);
  }
}

test.describe('A tap is never lost to an older answer from the server', () => {
  test('FND-180: a late answer to an earlier read of the bill does not undo the second tap, and Pay takes both', async ({ page }) => {
    test.slow();
    await ownerWithCola(page);
    await restingBill(page, 'Race tab');
    const held = await holdFirstRead(page);
    const cola = page.getByTestId(`product-${PRODUCT}`);
    const row = page.getByTestId(`line-${PRODUCT}`);

    await cola.click();                                                                       // the first tap is told to the server, which confirms it, and the page reads the bill again
    await held.reached;                                                                       // the server has answered that read (one cola); the page has not been given the answer
    await cola.click();                                                                       // the second tap
    await expect(row.getByTestId('line-qty')).toHaveValue('2');
    await expect(page.getByTestId('sync-pending')).toHaveCount(0, { timeout: 30_000 });      // the server has both taps
    await held.secondGiven;                                                                   // and the page has read the bill again since, and shows both
    await expect(page.getByTestId('bill-Race tab')).not.toContainText('pending');

    held.release();                                                                           // now the OLD answer (one cola) reaches the page
    await staysAt(page, row.getByTestId('line-qty'), '2');
    await expect(page.getByTestId('bill-total')).toContainText('2,000.00');

    await page.getByTestId('pay').click();
    await expect(page.getByTestId('pay-due')).toContainText('2,000.00');
    await expect(page.getByTestId('pay-amount')).toHaveValue('2000');
    await page.getByTestId('pay-confirm').click();
    await expect(page.getByTestId('bill-status')).toHaveText('Paid');                          // not PartiallyPaid with one cola's worth taken
  });

  test('FND-180: choosing the bill that is already open reads it again, and a tap made while that read is on its way is kept', async ({ page }) => {
    test.slow();
    await ownerWithCola(page);
    await restingBill(page, 'Open tab');
    const held = await holdFirstRead(page);
    const row = page.getByTestId(`line-${PRODUCT}`);

    // What is tapped stays on the device (the sync is held), so only the page's own copy of the bill can lose it.
    let letSyncGo!: () => void;
    const syncGate = new Promise<void>((resolve) => { letSyncGo = resolve; });
    await page.route('**/api/v1/sync', async (route) => { await syncGate; await route.continue(); });

    await page.getByTestId('bill-Open tab').click();                                          // the bill is read from the server again
    await held.reached;                                                                       // answered (an empty bill), not yet given to the page
    await page.getByTestId(`product-${PRODUCT}`).click();                                     // a tap while that answer is on its way
    await expect(row).toBeVisible();
    held.release();                                                                           // the empty bill reaches the page: the tap must still be there
    await staysAt(page, row.getByTestId('line-qty'), '1');
    await expect(page.getByTestId('bill-total')).toContainText('1,000.00');
    await expect(page.getByTestId('sync-pending')).toBeVisible();                             // it is still waiting on the device, as it should be

    letSyncGo();
    await expect(page.getByTestId('sync-pending')).toHaveCount(0, { timeout: 30_000 });
    await expect(row.getByTestId('line-qty')).toHaveValue('1');
    await expect(page.getByTestId('bill-total')).toContainText('1,000.00');
  });

  test('FND-180 FND-181: two taps and then Pay, or two taps and then Send, straight away on a slow connection, lose nothing', async ({ page }) => {
    test.slow();
    await ownerWithCola(page);
    // Every change takes more than half a second to reach the server, so the page has nothing confirmed when Pay and Send are pressed.
    await page.route('**/api/v1/sync', async (route) => { await new Promise((resolve) => setTimeout(resolve, 700)); await route.continue(); });

    await restingBill(page, 'Quick pay');
    const cola = page.getByTestId(`product-${PRODUCT}`);
    await cola.click();
    await cola.click();
    await page.getByTestId('pay').click();                                                    // no wait for anything
    await expect(page.getByTestId('pay-due')).toContainText('2,000.00');
    await expect(page.getByTestId('pay-amount')).toHaveValue('2000');
    await page.getByTestId('pay-confirm').click();
    await expect(page.getByTestId('bill-status')).toHaveText('Paid');
    await expect(page.getByTestId('sync-pending')).toHaveCount(0, { timeout: 30_000 });

    await page.getByTestId('new-bill').click();
    await page.getByTestId('nb-label').fill('Quick send');
    await page.getByTestId('nb-create').click();
    await expect(page.getByTestId('current-bill')).toContainText('Quick send');
    await cola.click();
    await cola.click();
    await page.getByTestId('send-order').click();                                             // waits only for the button to be enabled, as a person's tap does
    const row = page.getByTestId(`line-${PRODUCT}`);
    await expect(row.getByTestId('line-qty')).toHaveValue('2');                                // both are on the bill, and both were sent
    await expect(row.getByTestId(`sent-${PRODUCT}`)).toHaveText('sent');
    await expect(page.getByTestId('sync-pending')).toHaveCount(0, { timeout: 30_000 });
    await expect(row.getByTestId(`sent-${PRODUCT}`)).toHaveText('sent');
    await expect(row.getByTestId('line-qty')).toHaveValue('2');
  });
});
