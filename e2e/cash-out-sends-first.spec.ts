import { Page, expect, test } from '@playwright/test';
import { openPos } from './helpers';
import { addPinStaff, expectNoCredentials, personOnTheirOwnScreen, roleIdOf, setLimits } from './controls-helpers';
import { ownerInApp } from './till-tax-helpers';

/**
 * Start / End of Day, two small things that belong together (FND-318, FND-319).
 *  - FND-319: the screen where cash is moved and a shift is closed had no Online / Offline badge and no count of what waits to be sent; the till, Stock and Purchase Orders had. It has the same badge beside the
 *    branch picker now.
 *  - FND-318: a cash out above the company's limit, by a person who may not approve it, needs a supervisor's details, and details are never sent while earlier changes of the same shift still wait in the
 *    queue (the order of a shift's changes must not break). The screen used to say "cannot be checked" at once, even when the till was online and the queue was only a moment from empty, and the cash out was
 *    then flagged as one nobody approved. It now asks the queue to send first and waits (as the discount does), and the supervisor's box appears; only a queue that cannot be sent leaves the note.
 */

async function addCash(page: Page, kind: 'CashIn' | 'CashOut', amount: string, reason: string): Promise<void> {
  await page.getByTestId('move-kind').selectOption(kind);
  await page.getByTestId('move-reason').fill(reason);
  await page.getByTestId('move-amount').fill(amount);
}

/** A held request: the page's call waits at the route until `release()` is called, or after 90 seconds so that a failing test never leaves it hanging. */
function hold(): { gate: Promise<void>; release: () => void } {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  setTimeout(release, 90_000).unref();
  return { gate, release };
}

test.describe('Start / End of Day: the sync badge and a cash out that sends what waits first', () => {
  test('the screen has the Online / Offline badge and the count of changes waiting, as the till does (FND-319)', async ({ page }) => {
    test.setTimeout(240_000);
    await ownerInApp(page);
    await openPos(page, '100');
    await page.goto('/app/pos/day-management');
    await expect(page.getByTestId('day-expected')).toContainText('100.00');
    const badge = page.getByTestId('sync-status');
    await expect(badge).toBeVisible();
    await expect(badge.locator('[data-state="online"]')).toBeVisible();
    await expect(page.getByTestId('sync-pending')).toHaveCount(0);

    // With no signal the badge says so, and a cash movement kept on the device is counted.
    await page.context().setOffline(true);
    await expect(badge.locator('[data-state="offline"]')).toBeVisible();
    await addCash(page, 'CashIn', '25', 'Float top-up, no signal');
    await page.getByTestId('move-add').click();
    await expect(page.getByTestId('day-movements')).toContainText('Float top-up, no signal');
    await expect(page.getByTestId('sync-pending')).toContainText('1 waiting to sync');
    await page.context().setOffline(false);
    await expect(badge.locator('[data-state="online"]')).toBeVisible();
    await expect(page.getByTestId('sync-pending')).toHaveCount(0, { timeout: 60_000 });
  });

  test('online with an earlier change still waiting, a cash out above the limit sends the queue first and then asks for a supervisor; a queue that cannot be sent leaves the note (FND-318)', async ({ page, browser }) => {
    test.setTimeout(420_000);
    const who = await ownerInApp(page);
    await setLimits(page, { cashOut: 100 });
    const cashierCode = await addPinStaff(page, 'Cash Ier', await roleIdOf(page, 'cashier'), '7391');
    const supervisorCode = await addPinStaff(page, 'Sade Super', await roleIdOf(page, 'supervisor'), '5827');
    const cashier = await personOnTheirOwnScreen(browser, who.slug, cashierCode, '7391');
    const cp = cashier.page;
    await openPos(cp, '1000');
    await cp.goto('/app/pos/day-management');
    await expect(cp.getByTestId('day-expected')).toContainText('1,000.00');

    // A cash in is kept on the device while there is no signal (the shift now has a change that waits to be sent).
    await cashier.context.setOffline(true);
    await addCash(cp, 'CashIn', '50', 'Float top-up');
    await cp.getByTestId('move-add').click();
    await expect(cp.getByTestId('day-movements')).toContainText('Float top-up');

    // The signal comes back, but the queue is held at the server's door for a while: online, with something still waiting.
    const sent: string[] = [];
    const held = hold();
    await cp.route('**/api/v1/sync', async (route) => {
      sent.push(route.request().postData() ?? '');
      await held.gate;
      try { await route.continue(); } catch { /* the page went away */ }
    });
    await cashier.context.setOffline(false);
    await expect(cp.getByTestId('sync-status').locator('[data-state="online"]')).toBeVisible();
    await expect(cp.getByTestId('sync-pending')).toBeVisible();

    // Above the limit: the till says it is sending what waits (never that the details cannot be checked), and when the queue has gone the supervisor's box is there.
    await addCash(cp, 'CashOut', '300', 'Bank run');
    await expect(cp.getByTestId('move-sending')).toBeVisible();
    await expect(cp.getByTestId('move-offline')).toHaveCount(0);
    await expect(cp.getByTestId('move-authoriser')).toHaveCount(0);
    held.release();
    await expect(cp.getByTestId('move-authoriser')).toBeVisible({ timeout: 60_000 });
    await expect(cp.getByTestId('move-sending')).toHaveCount(0);
    await expect(cp.getByTestId('move-offline')).toHaveCount(0);
    await expect(cp.getByTestId('sync-pending')).toHaveCount(0);
    await expect(cp.getByTestId('day-expected')).toContainText('1,050.00');                // the cash in reached the server

    // The supervisor's details are typed for this cash out and it is recorded with their name, not as one nobody approved.
    await cp.getByTestId('auth-code').fill(supervisorCode);
    await cp.getByTestId('auth-pin').fill('5827');
    await cp.getByTestId('move-add').click();
    await expect(cp.getByTestId('day-movements')).toContainText('Bank run');
    await expect(cp.getByTestId('day-expected')).toContainText('750.00');
    expect(sent.join('\n')).toContain('shift.cash_movement');
    expectNoCredentials(sent);

    // A queue that nobody is sending: the till's own attempt (when the signal came back) failed and it waits for its next timer tick (every 15 seconds). The form does not wait for that tick: typing the cash out
    // makes the till send what waits at once, so a second request goes to the server within a moment, and then the supervisor's box is there.
    await cashier.context.setOffline(true);
    await addCash(cp, 'CashIn', '5', 'Third top-up');
    await cp.getByTestId('move-add').click();
    await expect(cp.getByTestId('day-movements')).toContainText('Third top-up');
    await cp.unroute('**/api/v1/sync');
    let syncCalls = 0;
    await cp.route('**/api/v1/sync', async (route) => {
      syncCalls++;
      if (syncCalls === 1) { await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ successful: false, message: 'The server is busy.', code: 'failed', result: null }) }); return; }
      await route.fallback();
    });
    await cashier.context.setOffline(false);
    await expect.poll(() => syncCalls, { message: 'the till tries when the signal is back', timeout: 20_000 }).toBe(1);
    await expect(cp.getByTestId('sync-pending')).toBeVisible();
    await addCash(cp, 'CashOut', '200', 'Bank run, third');
    await expect.poll(() => syncCalls, { message: 'typing the cash out sends what waits at once, not at the next tick', timeout: 3_000 }).toBeGreaterThanOrEqual(2);
    await expect(cp.getByTestId('move-authoriser')).toBeVisible({ timeout: 20_000 });
    await expect(cp.getByTestId('move-offline')).toHaveCount(0);
    await expect(cp.getByTestId('sync-pending')).toHaveCount(0);

    // A queue that cannot be sent (the server answers with a fault): the till still tries first and says so, then the note stays, and the cash out is kept and flagged as before.
    await cashier.context.setOffline(true);
    await addCash(cp, 'CashIn', '10', 'Second top-up');
    await cp.getByTestId('move-add').click();
    await expect(cp.getByTestId('day-movements')).toContainText('Second top-up');
    await cp.unroute('**/api/v1/sync');
    await cp.route('**/api/v1/sync', async (route) => {
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ successful: false, message: 'The server is busy.', code: 'failed', result: null }) });
    });
    await cashier.context.setOffline(false);
    await expect(cp.getByTestId('sync-status').locator('[data-state="online"]')).toBeVisible();
    await addCash(cp, 'CashOut', '400', 'Bank run, again');
    await expect(cp.getByTestId('move-offline')).toContainText('what was waiting could not be sent just now', { timeout: 60_000 });
    await expect(cp.getByTestId('move-authoriser')).toHaveCount(0);
    await expect(cp.getByTestId('move-sending')).toHaveCount(0);
    await expect(cp.getByTestId('move-offline')).toContainText('nobody approved it');
    await cashier.context.close();
  });
});
