import { expect, test } from '@playwright/test';
import { PASSWORD } from './helpers';
import { addPinStaff, expectNoCredentials, openActivityLog, personOnTheirOwnScreen, putSettings, recordSyncBodies, roleIdOf, sellerRole, setLimits } from './controls-helpers';
import { goOffline, makeItem, newBill, openTill, ownerInApp, serverBill, tap, waitForSync } from './till-tax-helpers';

/**
 * A discount above the company's limit at the till (FND-125 item 2, backend batch B3b, the website's half): a person who may give discounts but may not approve one is asked for a supervisor's
 * details, typed for that one discount (a staff code and PIN, or an administrator's e-mail and password) and sent with it, never kept and never queued; a person who may approve it is never asked;
 * exactly the limit is within it (money in whole hundredths, no float); a refusal keeps the box open with the server's sentence and wipes what was typed; five wrong PINs lock it; offline the box says
 * the check needs a connection. The server is the judge in every case: these steps read its answer, not the screen's.
 */
test.describe('A discount above the company limit', () => {
  test('the person who may not approve is asked for a supervisor: wrong details, a locked PIN, the administrator and the supervisor each tried; exactly the limit asks nobody; the owner is never asked', async ({ page, browser }) => {
    test.setTimeout(420_000);
    const who = await ownerInApp(page);
    await makeItem(page, 'Soda', 1000);
    await setLimits(page, { discountPercent: 10 });
    const sellerCode = await addPinStaff(page, 'Dee Seller', await sellerRole(page, 'Discount giver', ['pos.discount.apply']), '7391');
    const supervisor = await roleIdOf(page, 'supervisor');
    const supervisorCode = await addPinStaff(page, 'Sade Super', supervisor, '5827');
    const lockedCode = await addPinStaff(page, 'Lock Me', supervisor, '4826');

    const seller = await personOnTheirOwnScreen(browser, who.slug, sellerCode, '7391');
    const sp = seller.page;
    const sent = await recordSyncBodies(sp);
    await openTill(sp);
    await newBill(sp, 'Seller bill');
    await tap(sp, 'Soda');
    await expect(sp.getByTestId('bill-total')).toContainText('1,000.00');

    // The reason is always needed; within the limit nobody else is asked, and the limit is said in the window.
    await sp.getByTestId('discount').click();
    await expect(sp.getByTestId('discount-limit-note')).toHaveText('Discounts above 10% need a manager\'s approval.');
    await sp.getByTestId('discount-percent').fill('5');
    await expect(sp.getByTestId('discount-apply')).toBeDisabled();
    await expect(sp.getByTestId('discount-authoriser')).toHaveCount(0);
    await sp.getByTestId('discount-reason').fill('Regular customer');
    await expect(sp.getByTestId('discount-apply')).toBeEnabled();

    // Exactly the limit is within it: 10 percent, and 100.00 of 1,000.00, need nobody.
    await sp.getByTestId('discount-percent').fill('10');
    await expect(sp.getByTestId('discount-authoriser')).toHaveCount(0);
    await sp.getByTestId('discount-apply').click();
    await expect(sp.getByTestId('discount-dialog')).toHaveCount(0);
    await expect(sp.getByTestId('bill-total')).toContainText('900.00');
    await sp.getByTestId('discount').click();                                            // the window starts empty each time it is opened
    await expect(sp.getByTestId('discount-percent')).toHaveValue('0');
    await expect(sp.getByTestId('discount-reason')).toHaveValue('');
    await sp.getByTestId('discount-percent').fill('0');
    await sp.getByTestId('discount-amount').fill('100');
    await sp.getByTestId('discount-reason').fill('Same, by amount');
    await expect(sp.getByTestId('discount-authoriser')).toHaveCount(0);
    // One hundredth more is more than the limit, and the person is asked: the comparison is exact.
    await sp.getByTestId('discount-amount').fill('100.01');
    await expect(sp.getByTestId('discount-authoriser')).toBeVisible();
    await sp.getByTestId('discount-amount').fill('100.00');
    await expect(sp.getByTestId('discount-authoriser')).toHaveCount(0);
    await sp.getByTestId('discount-apply').click();
    await expect(sp.getByTestId('discount-dialog')).toHaveCount(0);

    // Above the limit the box appears, the button stays off until details are typed, and what is typed is kept nowhere.
    await sp.getByTestId('discount').click();
    await sp.getByTestId('discount-percent').fill('11');
    await sp.getByTestId('discount-reason').fill('Complaint about the wait');
    await expect(sp.getByTestId('discount-authoriser-note')).toContainText('A supervisor or an administrator types their own details for it');
    await expect(sp.getByTestId('discount-apply')).toBeDisabled();
    await expect(sp.getByTestId('auth-code')).toHaveValue('');                             // nothing is pre-filled from the signed-in person
    await expect(sp.getByTestId('auth-pin')).toHaveAttribute('autocomplete', 'one-time-code');

    // The seller's own details are real, but the seller may not approve: the server's sentence is shown and the PIN is wiped.
    await sp.getByTestId('auth-code').fill(sellerCode);
    await sp.getByTestId('auth-pin').fill('7391');
    await sp.getByTestId('discount-apply').click();
    await expect(sp.getByTestId('discount-error')).toContainText('Dee Seller is not allowed');
    await expect(sp.getByTestId('auth-pin')).toHaveValue('');
    await expect(sp.getByTestId('discount-dialog')).toBeVisible();

    // A wrong PIN for the supervisor says nothing about which part was wrong; the box stays.
    await sp.getByTestId('auth-code').fill(supervisorCode);
    await sp.getByTestId('auth-pin').fill('0000');
    await sp.getByTestId('discount-apply').click();
    await expect(sp.getByTestId('discount-error')).toContainText('Those details are not right');
    await expect(sp.getByTestId('discount-authoriser')).toBeVisible();
    await expect(sp.getByTestId('bill-total')).toContainText('900.00');                    // nothing was applied

    // Five wrong tries lock a PIN (the same lock as the sign-in and a void); the next try says so even with the right PIN.
    await sp.getByTestId('auth-code').fill(lockedCode);
    for (let i = 0; i < 5; i++) {
      await sp.getByTestId('auth-pin').fill('1111');
      await sp.getByTestId('discount-apply').click();
      await expect(sp.getByTestId('discount-error')).toContainText('Those details are not right');
      await expect(sp.getByTestId('auth-pin')).toHaveValue('');
    }
    await sp.getByTestId('auth-pin').fill('4826');
    await sp.getByTestId('discount-apply').click();
    await expect(sp.getByTestId('discount-error')).toContainText('temporarily locked');
    await expect(sp.getByTestId('bill-total')).toContainText('900.00');

    // An administrator proves it with an e-mail and a password, which a locked PIN does not stop.
    await sp.getByTestId('auth-mode-password').click();
    await sp.getByTestId('auth-email').fill(who.email);
    await sp.getByTestId('auth-password').fill(PASSWORD);
    await sp.getByTestId('discount-apply').click();
    await expect(sp.getByTestId('discount-dialog')).toHaveCount(0);
    await expect(sp.getByTestId('bill-total')).toContainText('890.00');
    expect((await serverBill(page, 'Seller bill')).total).toBe(890);

    // The supervisor types their own PIN on the seller's till for a larger one: it is applied and nobody was signed in or out.
    await sp.getByTestId('discount').click();
    await sp.getByTestId('discount-percent').fill('20');
    await sp.getByTestId('discount-reason').fill('Manager\'s gesture');
    await sp.getByTestId('auth-code').fill(supervisorCode);
    await sp.getByTestId('auth-pin').fill('5827');
    await sp.getByTestId('discount-apply').click();
    await expect(sp.getByTestId('discount-dialog')).toHaveCount(0);
    await expect(sp.getByTestId('bill-total')).toContainText('800.00');
    await expect(sp.getByTestId('user-name')).toHaveText('Dee Seller');
    expect((await serverBill(page, 'Seller bill')).total).toBe(800);

    // Offline the check cannot be made: the window says so and the button stays off; a discount within the limit is still kept and sent later.
    await goOffline(sp, seller.context);
    await sp.getByTestId('discount').click();
    await sp.getByTestId('discount-percent').fill('15');
    await sp.getByTestId('discount-reason').fill('Offline try');
    await expect(sp.getByTestId('discount-offline')).toContainText('can only be checked with a connection');
    await expect(sp.getByTestId('discount-authoriser')).toHaveCount(0);
    await expect(sp.getByTestId('discount-apply')).toBeDisabled();
    await sp.getByTestId('discount-percent').fill('9');
    await expect(sp.getByTestId('discount-offline')).toHaveCount(0);
    await expect(sp.getByTestId('discount-apply')).toBeEnabled();
    await sp.getByTestId('discount-apply').click();
    await expect(sp.getByTestId('discount-dialog')).toHaveCount(0);
    await seller.context.setOffline(false);
    await waitForSync(sp);
    await expect.poll(async () => (await serverBill(page, 'Seller bill')).total).toBe(910);   // 9 percent off the 1,000.00 of goods, sent when the till was back online
    expect(sent.join('\n')).toContain('order.discount');                                   // it went by the till's queue, and what was queued holds no details of anybody's
    expectNoCredentials(sent);
    await seller.context.close();

    // The owner holds the approve right: no box, a note instead, and the discount is theirs.
    await openTill(page);
    await newBill(page, 'Owner bill');
    await tap(page, 'Soda');
    await page.getByTestId('discount').click();
    await page.getByTestId('discount-percent').fill('50');
    await page.getByTestId('discount-reason').fill('House bill');
    await expect(page.getByTestId('discount-holder-note')).toContainText('You may approve it yourself');
    await expect(page.getByTestId('discount-authoriser')).toHaveCount(0);
    await page.getByTestId('discount-apply').click();
    await expect(page.getByTestId('discount-dialog')).toHaveCount(0);
    await expect(page.getByTestId('bill-total')).toContainText('500.00');
    expect((await serverBill(page, 'Owner bill')).total).toBe(500);

    // The Activity log names who authorised it, and files each refusal under Discounts in plain words.
    await openActivityLog(page, 'pos.discount');
    const table = page.getByTestId('audit-table');
    await expect(table).toContainText('pos.discount.applied');
    await expect(table).toContainText('pos.discount.authorisation_refused');
    await expect(table.getByTestId('audit-words').first()).toHaveText('A supervisor\'s approval of a discount was refused');
    await expect(table).toContainText('Sade Super');
  });

  test('a limit of nothing never asks, the settings screen keeps a changed limit for the next bill, and a person who may approve is never asked even for a large discount', async ({ page, browser }) => {
    test.setTimeout(240_000);
    const who = await ownerInApp(page);
    await makeItem(page, 'Soda', 1000);
    await setLimits(page, { discountPercent: 0 });
    const sellerCode = await addPinStaff(page, 'Dee Seller', await sellerRole(page, 'Discount giver', ['pos.discount.apply']), '7391');
    const seller = await personOnTheirOwnScreen(browser, who.slug, sellerCode, '7391');
    const sp = seller.page;
    await openTill(sp);
    await newBill(sp, 'No limit bill');
    await tap(sp, 'Soda');
    await sp.getByTestId('discount').click();
    await sp.getByTestId('discount-percent').fill('90');
    await sp.getByTestId('discount-reason').fill('Staff meal');
    await expect(sp.getByTestId('discount-limit-note')).toHaveCount(0);                    // no limit: nothing to say
    await expect(sp.getByTestId('discount-authoriser')).toHaveCount(0);
    await sp.getByTestId('discount-apply').click();
    await expect(sp.getByTestId('bill-total')).toContainText('100.00');
    await seller.context.close();

    // The limit is changed, and the next till to open reads it: 90 percent now asks.
    expect((await putSettings(page, { discountApprovalPercent: 50 })).status).toBe(200);
    const again = await personOnTheirOwnScreen(browser, who.slug, sellerCode, '7391');
    await openTill(again.page);
    await again.page.getByTestId('bill-No limit bill').click();
    await again.page.getByTestId('discount').click();
    await again.page.getByTestId('discount-percent').fill('90');
    await again.page.getByTestId('discount-reason').fill('Staff meal again');
    await expect(again.page.getByTestId('discount-authoriser')).toBeVisible();
    await again.page.getByTestId('discount-percent').fill('50');
    await expect(again.page.getByTestId('discount-authoriser')).toHaveCount(0);
    await again.context.close();
  });
});
