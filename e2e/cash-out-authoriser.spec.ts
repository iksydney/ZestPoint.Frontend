import { Page, expect, test } from '@playwright/test';
import { PASSWORD, openPos } from './helpers';
import { addPinStaff, expectNoCredentials, openActivityLog, personOnTheirOwnScreen, putSettings, readSettings, recordSyncBodies, roleIdOf, setLimits } from './controls-helpers';
import { ownerInApp } from './till-tax-helpers';

/**
 * A cash out above the company's limit (FND-127 item 3, backend batch B3b, the website's half): the person who takes more than the limit out of a drawer and may not approve it is asked for a
 * supervisor's details, typed for that one cash out; the limit itself is not asked about (exactly the limit, a cash in, a cash out of up to the limit, and a person who may approve it need nobody);
 * the drawer's own refusal comes first, so nobody is asked for a code for cash the drawer cannot cover; offline the cash is already out of the drawer, so it is kept, sent later, and the
 * server records that nobody approved it and tells the managers (a notice with a link to this screen, a Loss Prevention alert, the Activity log in plain words).
 */

async function addCash(page: Page, kind: 'CashIn' | 'CashOut', amount: string, reason: string): Promise<void> {
  await page.getByTestId('move-kind').selectOption(kind);
  await page.getByTestId('move-reason').fill(reason);
  await page.getByTestId('move-amount').fill(amount);
}

test.describe('A cash out above the company limit', () => {
  test('a person who may not approve is asked for a supervisor above the limit and never at or below it; wrong details, the drawer\'s own refusal and the administrator are each walked; the owner is never asked', async ({ page, browser }) => {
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

    // Cash put in is never asked about, however large; a cash out of exactly the limit and of less asks nobody either.
    await addCash(cp, 'CashIn', '500', 'Float top-up');
    await expect(cp.getByTestId('move-authoriser')).toHaveCount(0);
    await cp.getByTestId('move-add').click();
    await expect(cp.getByTestId('day-movements')).toContainText('Float top-up');
    await expect(cp.getByTestId('day-expected')).toContainText('1,500.00');
    await addCash(cp, 'CashOut', '100', 'Bank run, first part');
    await expect(cp.getByTestId('move-authoriser')).toHaveCount(0);
    await cp.getByTestId('move-add').click();
    await expect(cp.getByTestId('day-movements')).toContainText('Bank run, first part');
    await expect(cp.getByTestId('day-expected')).toContainText('1,400.00');

    // One hundredth more is above the limit: the box appears and Add stays off until details are typed.
    await addCash(cp, 'CashOut', '100.01', 'Bank run, second part');
    await expect(cp.getByTestId('move-authoriser')).toBeVisible();
    await expect(cp.getByTestId('move-authoriser-note')).toContainText('The limit is');
    await expect(cp.getByTestId('move-authoriser-note')).toContainText('100.00');
    await expect(cp.getByTestId('move-add')).toBeDisabled();
    await expect(cp.getByTestId('auth-code')).toHaveValue('');
    await cp.getByTestId('move-amount').fill('100');
    await expect(cp.getByTestId('move-authoriser')).toHaveCount(0);
    await cp.getByTestId('move-kind').selectOption('CashIn');                              // the kind decides it: the same amount put in asks nobody
    await cp.getByTestId('move-amount').fill('900');
    await expect(cp.getByTestId('move-authoriser')).toHaveCount(0);
    await addCash(cp, 'CashOut', '300', 'Bank run, second part');
    await expect(cp.getByTestId('move-authoriser')).toBeVisible();

    // The cashier's own details are real, but a cashier may not approve; a wrong PIN says nothing about which part was wrong. The PIN is wiped each time.
    await cp.getByTestId('auth-code').fill(cashierCode);
    await cp.getByTestId('auth-pin').fill('7391');
    await cp.getByTestId('move-add').click();
    await expect(cp.getByTestId('move-error')).toContainText('Cash Ier is not allowed');
    await expect(cp.getByTestId('auth-pin')).toHaveValue('');
    await cp.getByTestId('auth-code').fill(supervisorCode);
    await cp.getByTestId('auth-pin').fill('0000');
    await cp.getByTestId('move-add').click();
    await expect(cp.getByTestId('move-error')).toContainText('Those details are not right');
    await expect(cp.getByTestId('auth-pin')).toHaveValue('');
    await expect(cp.getByTestId('day-expected')).toContainText('1,400.00');                // nothing was recorded

    // The drawer's own refusal comes first: nobody is asked to approve cash the drawer does not hold, and the supervisor's PIN is not used up by it.
    await cp.getByTestId('move-amount').fill('5000');
    await cp.getByTestId('auth-code').fill(supervisorCode);
    await cp.getByTestId('auth-pin').fill('5827');
    await cp.getByTestId('move-add').click();
    await expect(cp.getByTestId('move-error')).toContainText('Only 1400.00 is expected in the till');
    await expect(cp.getByTestId('day-expected')).toContainText('1,400.00');

    // The supervisor types their own PIN on the cashier's screen: recorded, and nobody was signed in or out.
    await cp.getByTestId('move-amount').fill('300');
    await cp.getByTestId('auth-code').fill(supervisorCode);
    await cp.getByTestId('auth-pin').fill('5827');
    await cp.getByTestId('move-add').click();
    await expect(cp.getByTestId('day-movements')).toContainText('Bank run, second part');
    await expect(cp.getByTestId('day-expected')).toContainText('1,100.00');
    await expect(cp.getByTestId('move-authoriser')).toHaveCount(0);                        // the form is empty again, and asks again only for the next one
    await expect(cp.getByTestId('user-name')).toHaveText('Cash Ier');

    // An administrator proves it with an e-mail and a password.
    await addCash(cp, 'CashOut', '200', 'Supplier paid in cash');
    await cp.getByTestId('auth-mode-password').click();
    await cp.getByTestId('auth-email').fill(who.email);
    await cp.getByTestId('auth-password').fill(PASSWORD);
    await cp.getByTestId('move-add').click();
    await expect(cp.getByTestId('day-movements')).toContainText('Supplier paid in cash');
    await expect(cp.getByTestId('day-expected')).toContainText('900.00');

    // A limit of 0 asks for every cash out, and a limit that was taken away asks for none (the till reads it again when its screen is opened).
    await setLimits(page, { cashOut: 0 });
    await cp.reload();
    await addCash(cp, 'CashOut', '1', 'Petty cash');
    await expect(cp.getByTestId('move-authoriser')).toBeVisible();
    await setLimits(page, { cashOut: null });
    await cp.reload();
    await addCash(cp, 'CashOut', '800', 'Petty cash');
    await expect(cp.getByTestId('move-authoriser')).toHaveCount(0);
    await cashier.context.close();

    // The owner holds the approve right: a note instead of a box, and the cash out is theirs.
    await setLimits(page, { cashOut: 100 });
    await openPos(page, '1000');
    await page.goto('/app/pos/day-management');
    await addCash(page, 'CashOut', '400', 'Owner banking');
    await expect(page.getByTestId('move-holder-note')).toContainText('You may approve it yourself');
    await expect(page.getByTestId('move-authoriser')).toHaveCount(0);
    await page.getByTestId('move-add').click();
    await expect(page.getByTestId('day-movements')).toContainText('Owner banking');

    // The Activity log names the supervisor who authorised, and files the refusals under Shifts and cash in plain words.
    await openActivityLog(page, 'pos.shift');
    const table = page.getByTestId('audit-table');
    await expect(table).toContainText('pos.shift.cash_out_authorisation_refused');
    await expect(table.getByTestId('audit-words').first()).toHaveText('A supervisor\'s approval of a cash out was refused');
    await expect(table).toContainText('Sade Super');
    expect((await putSettings(page, {})).status).toBe(200);                                // the limit survives a save that did not touch it
    expect((await readSettings(page))['cashOutSupervisorLimit']).toBe(100);
  });

  test('offline a cash out above the limit is kept and sent; the server records that nobody approved it, the owner is told with a link to the screen, an alert is found and the Activity log says it in plain words', async ({ page, browser }) => {
    test.setTimeout(360_000);
    const who = await ownerInApp(page);
    await setLimits(page, { cashOut: 100 });
    const cashierCode = await addPinStaff(page, 'Cash Ier', await roleIdOf(page, 'cashier'), '7391');
    const cashier = await personOnTheirOwnScreen(browser, who.slug, cashierCode, '7391');
    const cp = cashier.page;
    const sent = await recordSyncBodies(cp);
    await openPos(cp, '1000');
    await cp.goto('/app/pos/day-management');
    await expect(cp.getByTestId('day-expected')).toContainText('1,000.00');

    await cashier.context.setOffline(true);                                                // this screen has no sync badge: the form says when the page knows it is offline
    await addCash(cp, 'CashOut', '250', 'Taken with no signal');
    await expect(cp.getByTestId('move-offline')).toContainText('can only be checked with a connection');
    await expect(cp.getByTestId('move-authoriser')).toHaveCount(0);                        // details cannot be checked here
    await expect(cp.getByTestId('move-offline')).toContainText('nobody approved it');
    await expect(cp.getByTestId('move-add')).toBeEnabled();
    await cp.getByTestId('move-add').click();                                              // the money has already left the drawer: it is kept on this device
    await expect(cp.getByTestId('day-movements')).toContainText('Taken with no signal');
    const reached = cp.waitForResponse((r) => r.url().includes('/api/v1/sync') && (r.request().postData() ?? '').includes('shift.cash_movement'), { timeout: 60_000 });
    await cashier.context.setOffline(false);
    expect((await reached).status()).toBe(200);                                            // the till sends its queue when the signal returns
    await cashier.context.close();

    // The owner is told, and the notice leads to the screen it is about.
    const notice = page.getByTestId('notice-A large cash out had nobody\'s approval');
    await expect(async () => {                                                             // it is written when the till's queue reaches the server
      await page.goto('/app/dashboard');
      await page.getByTestId('notices-bell').click();
      await expect(notice).toBeVisible({ timeout: 3000 });
    }).toPass({ timeout: 40_000 });
    await expect(notice).toContainText('Cash Ier took 250.00');
    await notice.click();
    await expect(page).toHaveURL(/\/app\/pos\/day-management$/);
    expect(sent.join('\n')).toContain('shift.cash_movement');                                // it went by the till's queue, and what was queued holds no details of anybody's
    expectNoCredentials(sent);

    // The alert is found by the rule that looks for it, with the server's own words for the rule.
    await page.goto('/app/head-office/loss-prevention');
    await page.getByTestId('lp-tab-rules').click();
    await expect(page.getByTestId('lp-rule-cash_out_unauthorised')).toContainText('A cash out above the limit with nobody\'s approval');
    await page.getByTestId('lp-check-now').click();
    await expect(page.getByTestId('lp-rules-note')).toContainText('new alert');
    await page.getByTestId('lp-tab-alerts').click();
    const alert = page.getByTestId('lp-alert-cash_out_unauthorised');
    await expect(alert).toContainText('Cash Ier');
    await expect(alert).toContainText('A cash out above the limit with nobody\'s approval');

    // The Activity log says it in plain words, with the code beneath.
    await openActivityLog(page, 'pos.shift');
    await expect(page.getByTestId('audit-table')).toContainText('pos.shift.cash_out_unauthorised');
    await expect(page.getByTestId('audit-table').getByTestId('audit-words').first()).toHaveText('A cash out above the limit was recorded with nobody\'s approval');
  });
});
