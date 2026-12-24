import { Page, expect, test } from '@playwright/test';
import { newContext } from './helpers';
import { expectQrPicture } from './qr-picture';
import { call, readyOperator, signInAs, signInToTheEnd, type ReadyOperator } from './platform-strict-helpers';
import { TotpPhone } from './totp';

/**
 * The operator's own Security screen (/platform/security) and the step-up dialog on a Strict server (operator security programme, work packages 8, 9 and 11; stack: playwright.strict.config.ts). Every test
 * makes its own operator who has finished the first sign-in (e2e/platform-strict-helpers.ts), signs in through the form and works on the real screen. The phone is played by e2e/totp.ts.
 * A Strict sign-in that passed the second step already holds a recent proof for ten minutes, so the dialog that asks for one is shown here by making the server's refusal come once (the refusal's exact
 * shape is the server's `step_up_required`): the dialog, the code that is checked by the real server and the repeating of the call are all real.
 */

const STEP_UP_REQUIRED = JSON.stringify({ result: null, message: 'Confirm it is you first.', code: 'step_up_required', errors: null, successful: false });

/** The first call to `urlPattern` with `method` is refused the way the server refuses one that needs a recent proof; every other call goes through. */
async function refuseOnce(page: Page, urlPattern: string, method: string): Promise<{ refused: () => number }> {
  let refused = 0;
  await page.route(urlPattern, async (route) => {
    if (route.request().method() === method && refused === 0) {
      refused++;
      await route.fulfill({ status: 403, contentType: 'application/json', body: STEP_UP_REQUIRED });
    } else await route.continue();
  });
  return { refused: () => refused };
}

async function openSecurity(page: Page, op: ReadyOperator): Promise<void> {
  await signInAs(page, op);
  await page.getByTestId('nav-security').click();
  await expect(page).toHaveURL(/\/platform\/security$/);
  await expect(page.getByTestId('sec-title')).toHaveText('Your sign-in and security');
  await expect(page.getByTestId('sec-factors')).toBeVisible();
}

test.describe('The operator\'s own Security screen on a Strict server', () => {
  test('it says how the server is set, lists the operator\'s authenticator app, recovery codes and sign-in; a second app is added and removed, and the only one cannot be removed', async ({ browser }) => {
    test.setTimeout(240_000);
    const op = await readyOperator('screen');
    const { context, page } = await newContext(browser);
    await openSecurity(page, op);

    await expect(page.getByTestId('sec-mode')).toContainText('strict');
    await expect(page.getByTestId('sec-kinds')).toContainText('An authenticator app can be set up');
    await expect(page.getByTestId('sec-stepup')).toContainText('changes on this page need no new code until');    // the sign-in just passed the second step
    await expect(page.getByTestId('sec-password-date')).toContainText('last changed on');                          // they chose their own at the first sign-in
    await expect(page.getByTestId('sec-factor-screen phone')).toContainText('authenticator app');
    await expect(page.getByTestId('sec-remove-screen phone')).toHaveText('Remove');
    await expect(page.getByTestId('sec-recovery-new')).toHaveText('Make new recovery codes');
    await expect(page.getByTestId('sec-add-totp')).toHaveText('Add an authenticator app');
    await expect(page.getByTestId('sec-no-factor')).toHaveCount(0);
    await expect(page.getByTestId('sec-recovery-left')).toContainText('10 of 10 still unused');
    // This sign-in is the one marked, how it proved who it was; the sign-in that set the operator up is the one other place.
    await expect(page.getByTestId('sec-session-current')).toContainText('Password and authenticator app');
    await expect(page.getByTestId('sec-session-this')).toHaveText('This one');
    await expect(page.getByTestId('sec-sessions').locator('tbody tr')).toHaveCount(2);
    await expect(page.getByTestId('sec-signout-others')).toBeVisible();

    // Add a second authenticator app: the picture and the key, a name, a code. It is not the first, so no recovery codes are made.
    await page.getByTestId('sec-add-totp').click();
    await expectQrPicture(page);
    const second = new TotpPhone((await page.getByTestId('totp-secret').innerText()).replace(/\s+/g, ''));
    await page.getByTestId('totp-label').fill('Second phone');
    await page.getByTestId('totp-code').fill(second.wrong());
    await page.getByTestId('totp-confirm').click();
    await expect(page.getByTestId('totp-error')).toHaveText('That code is not right.');
    await page.getByTestId('totp-code').fill(await second.next());
    await page.getByTestId('totp-confirm').click();
    await expect(page.getByTestId('sec-factor-Second phone')).toBeVisible();
    await expect(page.getByTestId('totp-setup')).toHaveCount(0);                   // the box closed by itself
    await expect(page.getByTestId('recovery-codes')).toHaveCount(0);
    await expect(page.getByTestId('sec-recovery-left')).toContainText('10 of 10 still unused');

    // Remove it again (after the question).
    await page.getByTestId('sec-remove-Second phone').click();
    await expect(page.getByRole('dialog', { name: 'Remove Second phone?' })).toBeVisible();
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId('sec-factor-Second phone')).toHaveCount(0);
    await expect(page.getByTestId('sec-factor-screen phone')).toBeVisible();

    // The only one cannot be removed on a Strict server: the server's words are shown and the app is still listed.
    await page.getByTestId('sec-remove-screen phone').click();
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId('sec-error')).toBeVisible();
    await expect(page.getByTestId('sec-factor-screen phone')).toBeVisible();
    await context.close();
  });

  test('new recovery codes are shown once in a box that asks before it closes, and replace the old ones', async ({ browser }) => {
    test.setTimeout(180_000);
    const op = await readyOperator('codes');
    const { context, page } = await newContext(browser);
    await openSecurity(page, op);
    await expect(page.getByTestId('sec-recovery-left')).toContainText('10 of 10 still unused');

    await page.getByTestId('sec-recovery-new').click();
    await expect(page.getByRole('dialog', { name: 'Make new recovery codes?' })).toBeVisible();
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId('recovery-code')).toHaveCount(10);
    const fresh = await page.getByTestId('recovery-code').allInnerTexts();
    expect(fresh.some((c) => op.recoveryCodes.includes(c)), 'new codes, not the old ones again').toBe(false);

    // Closing before the codes are stored asks first, and "Cancel" keeps them on screen.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Close without storing the codes?' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByTestId('recovery-code')).toHaveCount(10);
    await expect(page.getByTestId('recovery-continue')).toBeDisabled();
    await page.getByTestId('recovery-stored').check();
    await page.getByTestId('recovery-continue').click();
    await expect(page.getByTestId('recovery-codes')).toHaveCount(0);
    await expect(page.getByTestId('sec-recovery-left')).toContainText('10 of 10 still unused');
    // Once the box is closed the codes are nowhere on the page.
    expect(await page.locator('body').innerText()).not.toContain(fresh[0]!);
    await context.close();
  });

  test('a change the server wants a recent proof for opens the dialog: a wrong code is refused in its words, a recovery code is accepted, and the change goes through; Cancel leaves it undone with the reason', async ({ browser }) => {
    test.setTimeout(240_000);
    const op = await readyOperator('stepup');
    const { context, page } = await newContext(browser);
    await openSecurity(page, op);
    const gate = await refuseOnce(page, '**/api/v1/platform/security/recovery-codes', 'POST');

    await page.getByTestId('sec-recovery-new').click();
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId('stepup-dialog')).toBeVisible();
    expect(gate.refused()).toBe(1);
    // A Strict server offers the authenticator app and a recovery code, not the password.
    await expect(page.getByTestId('stepup-kind-totp')).toBeVisible();
    await expect(page.getByTestId('stepup-kind-recovery')).toBeVisible();
    await expect(page.getByTestId('stepup-kind-password')).toHaveCount(0);
    await page.getByTestId('stepup-code').fill(op.phone.wrong());
    await page.getByTestId('stepup-submit').click();
    await expect(page.getByTestId('stepup-error')).toBeVisible();
    await expect(page.getByTestId('stepup-code')).toHaveValue('');                // the box does not keep what was typed
    // A recovery code does as well (it is used up by it).
    await page.getByTestId('stepup-kind-recovery').check();
    await page.getByTestId('stepup-code').fill(op.recoveryCodes[0]!);
    await page.getByTestId('stepup-submit').click();
    await expect(page.getByTestId('stepup-dialog')).toHaveCount(0);
    await expect(page.getByTestId('recovery-code')).toHaveCount(10);             // the change that was asked for was made, without pressing anything again
    await page.getByTestId('recovery-stored').check();
    await page.getByTestId('recovery-continue').click();

    // Cancel: the change is not made, and the screen says why.
    await page.unroute('**/api/v1/platform/security/recovery-codes');
    await refuseOnce(page, '**/api/v1/platform/security/recovery-codes', 'POST');
    await page.getByTestId('sec-recovery-new').click();
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId('stepup-dialog')).toBeVisible();
    await page.getByTestId('stepup-cancel').click();
    await expect(page.getByTestId('stepup-dialog')).toHaveCount(0);
    await expect(page.getByTestId('sec-error')).toContainText('Confirm it is you first.');
    await expect(page.getByTestId('recovery-code')).toHaveCount(0);
    await context.close();
  });

  test('changing the password: a wrong current one is refused in the server\'s words, the right one is accepted, the other sign-ins end and the new password is the one that works', async ({ browser }) => {
    test.setTimeout(240_000);
    const op = await readyOperator('password');
    const { context, page } = await newContext(browser);
    await openSecurity(page, op);
    const newPassword = 'Brand-New-Strong-Passw0rd-9!';

    await page.getByTestId('sec-pw-current').fill('Not-My-Current-Passw0rd!');
    await page.getByTestId('sec-pw-new').fill(newPassword);
    await page.getByTestId('sec-pw-new2').fill(newPassword + 'x');
    await expect(page.getByTestId('sec-pw-save')).toBeDisabled();                  // the two must match
    await page.getByTestId('sec-pw-new2').fill(newPassword);
    await page.getByTestId('sec-pw-save').click();
    await expect(page.getByTestId('sec-pw-error')).toBeVisible();

    await page.getByTestId('sec-pw-current').fill(op.ownPassword);
    await page.getByTestId('sec-pw-save').click();
    await expect(page.getByTestId('sec-pw-error')).toHaveCount(0);
    await expect(page.getByTestId('sec-pw-current')).toHaveValue('');
    await expect(page.getByTestId('sec-pw-new')).toHaveValue('');

    // This sign-in goes on working (the answer carried a new token for it): after a reload the operator is still in.
    await page.reload();
    await expect(page.getByTestId('sec-title')).toBeVisible();
    await expect(page).toHaveURL(/\/platform\/security$/);

    // The old password no longer opens the front door; the new one does (with a code from the phone).
    expect((await call('POST', '/api/v1/platform/auth/login', { email: op.email, password: op.ownPassword })).status).toBe(401);
    const again = await signInToTheEnd(op.email, newPassword, { phone: op.phone });
    expect(again.token.length).toBeGreaterThan(20);
    await context.close();
  });

  test('sign-ins: each place the operator is signed in is listed and can be ended alone or all together, and an ended sign-in stops working at once', async ({ browser }) => {
    test.setTimeout(300_000);
    const op = await readyOperator('sessions');
    const { context, page } = await newContext(browser);
    await openSecurity(page, op);
    const other1 = await signInToTheEnd(op.email, op.ownPassword, { phone: op.phone });
    const other2 = await signInToTheEnd(op.email, op.ownPassword, { phone: op.phone });
    const others = [op.setupToken, other1.token, other2.token];                       // three other places: the sign-in that set the operator up, and two more
    await page.reload();

    const rows = page.getByTestId('sec-sessions').locator('tbody tr');
    await expect(rows).toHaveCount(4);
    await expect(page.getByTestId('sec-signout-others')).toHaveText('Sign out everywhere else');
    await expect(page.locator('[data-testid^="sec-signout-"]:not([data-testid="sec-signout-others"])').first()).toHaveText('Sign out');
    await expect(page.getByTestId('sec-session-this')).toHaveCount(1);
    const alive = async (): Promise<number[]> => (await Promise.all(others.map((t) => call('GET', '/api/v1/platform/security', undefined, t)))).map((r) => r.status);
    expect(await alive()).toEqual([200, 200, 200]);

    // End one place: the question, then it is gone from the list and exactly one of the three other tokens stops working.
    await page.locator('[data-testid^="sec-signout-"]:not([data-testid="sec-signout-others"])').first().click();
    await expect(page.getByRole('dialog', { name: 'Sign out this sign-in?' })).toBeVisible();
    await page.getByTestId('confirm-ok').click();
    await expect(rows).toHaveCount(3);
    expect((await alive()).sort()).toEqual([200, 200, 401]);

    // End all the others at once: only this one is left, and it still works.
    await page.getByTestId('sec-signout-others').click();
    await page.getByTestId('confirm-ok').click();
    await expect(rows).toHaveCount(1);
    await expect(page.getByTestId('sec-signout-others')).toHaveCount(0);
    expect(await alive()).toEqual([401, 401, 401]);
    await page.reload();
    await expect(page.getByTestId('sec-title')).toBeVisible();
    await context.close();
  });
});
