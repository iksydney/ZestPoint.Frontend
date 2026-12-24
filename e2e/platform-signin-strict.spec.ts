import { Page, expect, test } from '@playwright/test';
import { newContext } from './helpers';
import { expectQrPicture } from './qr-picture';
import { STRICT_ADMIN_PASSWORD, newOperator, readyOperator } from './platform-strict-helpers';
import { STRICT_BOOTSTRAP } from './strict-e2e-stack';
import { TotpPhone } from './totp';

/**
 * The operator console's sign-in on a server set the way it is by default (Strict), end to end in a real browser (operator security programme, work packages 8 and 11; stack: playwright.strict.config.ts).
 * A new operator is handed a password and must, on the first sign-in, choose their own, set up an authenticator app (the picture and the key as text) and keep ten recovery codes; every sign-in after that
 * asks for a code from the app, or one recovery code. The phone is played by e2e/totp.ts. Each test makes its own operator, so none depends on another; wrong attempts are kept few, because the server
 * locks an address after twenty failures in fifteen minutes.
 */

async function typeCredentials(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/platform/login');
  await page.getByTestId('platform-email').fill(email);
  await page.getByTestId('platform-password').fill(password);
  await page.getByTestId('platform-submit').click();
}

/** The second step with a code from the phone. */
async function giveCode(page: Page, phone: TotpPhone): Promise<void> {
  await expect(page.getByTestId('signin-second')).toBeVisible();
  await page.getByTestId('platform-second-code').fill(await phone.next());
  await page.getByTestId('platform-second-submit').click();
}

test.describe('The operator console sign-in on a Strict server', () => {
  test('an operator who was handed a password chooses their own, sets up an authenticator app with its picture and key, keeps the recovery codes and is signed in; the next sign-in asks for a code', async ({ browser }) => {
    test.setTimeout(180_000);
    const op = await newOperator('wizard');
    const emailName = op.email.split('@')[0]!;
    const { context, page } = await newContext(browser);

    await typeCredentials(page, op.email, op.password);

    // Step 1: their own password. The button waits for twelve characters that match; the server's refusals are shown in its own words and the sign-in stays where it is.
    await expect(page.getByTestId('signin-change-password')).toBeVisible();
    await expect(page.getByTestId('signin-change-password')).toContainText('Choose your own password');       // the names the operator guide puts in bold
    await expect(page.getByTestId('platform-start-over')).toHaveText('Start again');
    await expect(page).toHaveURL(/\/platform\/login$/);
    await page.getByTestId('platform-new-password').fill('short');
    await expect(page.getByTestId('platform-password-hint')).toHaveText('5 of at least 12 characters.');
    await expect(page.getByTestId('platform-change-submit')).toBeDisabled();
    await page.getByTestId('platform-new-password').fill('A-long-enough-Passw0rd!');
    await page.getByTestId('platform-new-password2').fill('A-long-enough-Passw0rd?');
    await expect(page.getByTestId('platform-password-hint')).toHaveText('The two passwords are not the same yet.');
    await expect(page.getByTestId('platform-change-submit')).toBeDisabled();

    // The password they were given is refused, and so is one that holds their e-mail name.
    await page.getByTestId('platform-new-password').fill(op.password);
    await page.getByTestId('platform-new-password2').fill(op.password);
    await page.getByTestId('platform-change-submit').click();
    await expect(page.getByTestId('platform-error')).toContainText('different from the one you have now');
    await page.getByTestId('platform-new-password').fill(`${emailName}-Passw0rd!`);
    await page.getByTestId('platform-new-password2').fill(`${emailName}-Passw0rd!`);
    await page.getByTestId('platform-change-submit').click();
    await expect(page.getByTestId('platform-error')).toContainText('e-mail name');
    await expect(page.getByTestId('signin-change-password')).toBeVisible();   // the ticket is still good

    const own = 'My-Own-Strong-Passw0rd-42!';
    await page.getByTestId('platform-new-password').fill(own);
    await page.getByTestId('platform-new-password2').fill(own);
    await page.getByTestId('platform-change-submit').click();

    // Step 2: the authenticator app. The picture is drawn on this device from the server's address; the key is shown as text for an app that cannot read it.
    await expect(page.getByTestId('signin-enrol')).toContainText('Protect your account');
    await expect(page.getByTestId('totp-confirm')).toHaveText('Confirm the app');
    await expectQrPicture(page);
    const secretText = (await page.getByTestId('totp-secret').innerText()).replace(/\s+/g, '');
    expect(secretText).toMatch(/^[A-Z2-7]{16,}$/);
    const phone = new TotpPhone(secretText);
    await expect(page.getByTestId('totp-confirm')).toBeDisabled();            // a name and six digits first
    await page.getByTestId('totp-label').fill('Wizard phone');
    await page.getByTestId('totp-code').fill(phone.wrong());
    await page.getByTestId('totp-confirm').click();
    await expect(page.getByTestId('totp-error')).toHaveText('That code is not right.');
    await expect(page.getByTestId('totp-qr')).toBeVisible();                  // the same key is still on screen: they try again
    await page.getByTestId('totp-code').fill(await phone.next());
    await page.getByTestId('totp-confirm').click();

    // Step 3: the ten recovery codes, once. Going on needs the box ticked.
    await expect(page.getByTestId('signin-recovery')).toContainText('Your recovery codes');
    await expect(page.getByTestId('recovery-code')).toHaveCount(10);
    const codes = await page.getByTestId('recovery-code').allInnerTexts();
    expect(new Set(codes).size, 'ten different codes').toBe(10);
    await expect(page.getByTestId('recovery-continue')).toBeDisabled();
    await expect(page.getByTestId('recovery-continue')).toHaveText('Finish signing in');
    await page.getByTestId('recovery-stored').check();
    await page.getByTestId('recovery-continue').click();
    await expect(page).toHaveURL(/\/platform\/overview$/);
    await expect(page.getByTestId('operator-name')).toBeVisible();

    // The password they gave and the codes are nowhere in the page, the address or the browser's storage.
    const leftovers = await page.evaluate(() => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage }, url: location.href }));
    for (const secret of [own, op.password, secretText, ...codes]) expect(leftovers.includes(secret), 'a secret was left in the browser').toBe(false);

    // Signing out and in again: the password, then a code from the phone (never the same code twice).
    await page.getByTestId('platform-signout').click();
    await expect(page).toHaveURL(/\/platform\/login$/);
    await typeCredentials(page, op.email, own);
    await expect(page.getByTestId('signin-second')).toBeVisible();
    await expect(page.getByTestId('signin-second')).toContainText('Wizard phone');       // which device to open
    await giveCode(page, phone);
    await expect(page).toHaveURL(/\/platform\/overview$/);
    await context.close();
  });

  test('a wrong code is told so and tried again; a recovery code works once, and is refused the second time', async ({ browser }) => {
    test.setTimeout(150_000);
    const op = await readyOperator('recovery');
    const { context, page } = await newContext(browser);

    await typeCredentials(page, op.email, op.ownPassword);
    await expect(page.getByTestId('signin-second')).toContainText('Your second step');
    await expect(page.getByTestId('platform-use-recovery')).toHaveText('Use a recovery code instead');
    await expect(page.getByTestId('platform-second-submit')).toBeDisabled();
    await page.getByTestId('platform-second-code').fill(op.phone.wrong());
    await page.getByTestId('platform-second-submit').click();
    await expect(page.getByTestId('platform-error')).toHaveText('That code is not right.');
    await expect(page.getByTestId('platform-second-code')).toHaveValue('');
    await expect(page).toHaveURL(/\/platform\/login$/);

    // The phone is "lost": a recovery code instead. It is typed the way it is shown.
    await page.getByTestId('platform-use-recovery').click();
    await expect(page.getByTestId('signin-second')).toContainText('Use a recovery code');
    const [first] = op.recoveryCodes;
    await page.getByTestId('platform-second-code').fill(first!);
    await page.getByTestId('platform-second-submit').click();
    await expect(page).toHaveURL(/\/platform\/overview$/);

    // The same code again is refused. (A fresh sign-in is needed for it: the server drops the first one's ticket.)
    await page.getByTestId('platform-signout').click();
    await expect(page).toHaveURL(/\/platform\/login$/);                          // signed out for good before the form is opened again, or the cookie would still sign them in
    await typeCredentials(page, op.email, op.ownPassword);
    await page.getByTestId('platform-use-recovery').click();
    await page.getByTestId('platform-second-code').fill(first!);
    await page.getByTestId('platform-second-submit').click();
    await expect(page.getByTestId('platform-error')).toHaveText('That code is not right.');
    // The next one works, and the way back to the app is there.
    await page.getByTestId('platform-use-app').click();
    await expect(page.getByTestId('platform-second-code')).toHaveAttribute('inputmode', 'numeric');
    await page.getByTestId('platform-use-recovery').click();
    await page.getByTestId('platform-second-code').fill(op.recoveryCodes[1]!);
    await page.getByTestId('platform-second-submit').click();
    await expect(page).toHaveURL(/\/platform\/overview$/);
    await context.close();
  });

  test('five wrong codes at the set-up end that sign-in: the operator is sent back to the first step with the server\'s words, and a new sign-in starts the set-up again', async ({ browser }) => {
    test.setTimeout(150_000);
    const op = await newOperator('tries');
    const { context, page } = await newContext(browser);
    await typeCredentials(page, op.email, op.password);
    await page.getByTestId('platform-new-password').fill('Another-Strong-Passw0rd-7!');
    await page.getByTestId('platform-new-password2').fill('Another-Strong-Passw0rd-7!');
    await page.getByTestId('platform-change-submit').click();
    await expect(page.getByTestId('signin-enrol')).toBeVisible();
    await expect(page.getByTestId('totp-qr')).toBeVisible();
    const phone = new TotpPhone((await page.getByTestId('totp-secret').innerText()).replace(/\s+/g, ''));
    await page.getByTestId('totp-label').fill('Tries phone');

    for (let attempt = 1; attempt <= 4; attempt++) {
      await page.getByTestId('totp-code').fill(phone.wrong());
      await page.getByTestId('totp-confirm').click();
      await expect(page.getByTestId('totp-error'), `wrong code ${attempt}`).toHaveText('That code is not right.');
    }
    await page.getByTestId('totp-code').fill(phone.wrong());
    await page.getByTestId('totp-confirm').click();
    // The fifth ends it: the first step is back, with the reason, and nothing of the set-up is left on screen.
    await expect(page.getByTestId('platform-error')).toHaveText('Too many wrong codes. Sign in again.');
    await expect(page.getByTestId('platform-email')).toBeVisible();
    await expect(page.getByTestId('totp-qr')).toHaveCount(0);

    // Signing in again goes on from where the operator was: their own password is already chosen, so it is the set-up that comes (with a new key).
    await page.getByTestId('platform-email').fill(op.email);
    await page.getByTestId('platform-password').fill('Another-Strong-Passw0rd-7!');
    await page.getByTestId('platform-submit').click();
    await expect(page.getByTestId('signin-enrol')).toBeVisible();
    await expect(page.getByTestId('totp-secret')).toBeVisible();
    await context.close();
  });

  test('a wrong password says so in one line, and Start again goes back from any later step', async ({ browser }) => {
    test.setTimeout(120_000);
    const op = await newOperator('startover');
    const { context, page } = await newContext(browser);
    await typeCredentials(page, op.email, 'Not-The-Right-Passw0rd!');
    await expect(page.getByTestId('platform-error')).toHaveText('Email or password is incorrect.');
    await expect(page.getByTestId('platform-start-over')).toHaveCount(0);

    await page.getByTestId('platform-password').fill(op.password);
    await page.getByTestId('platform-submit').click();
    await expect(page.getByTestId('signin-change-password')).toBeVisible();
    await expect(page.getByTestId('platform-error')).toHaveCount(0);
    await page.getByTestId('platform-start-over').click();
    await expect(page.getByTestId('platform-email')).toBeVisible();
    await expect(page.getByTestId('platform-password')).toHaveValue('');      // the password is not kept
    await context.close();
  });

  test('the Administrator the server made from its settings is held to the same rules: their first password is their own now, and the settings\' password no longer signs in', async ({ browser }) => {
    test.setTimeout(120_000);
    const { context, page } = await newContext(browser);
    await typeCredentials(page, STRICT_BOOTSTRAP.email, STRICT_BOOTSTRAP.password);
    await expect(page.getByTestId('platform-error')).toHaveText('Email or password is incorrect.');
    await page.getByTestId('platform-password').fill(STRICT_ADMIN_PASSWORD);
    await page.getByTestId('platform-submit').click();
    await expect(page.getByTestId('signin-second')).toBeVisible();            // a second step, not the console
    await expect(page).toHaveURL(/\/platform\/login$/);
    await context.close();
  });
});
