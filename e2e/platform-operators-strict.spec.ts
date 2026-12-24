import { expect, test } from '@playwright/test';
import { newContext } from './helpers';
import { adminCode, call, newOperator, readyOperator, signInAs, signInAsAdmin, signInToTheEnd } from './platform-strict-helpers';
import { STRICT_BOOTSTRAP } from './strict-e2e-stack';

/**
 * The Operators screen and the console's banners on a Strict server (operator security programme, work packages 8, 9 and 11; stack: playwright.strict.config.ts). The Administrator of the stack signs in
 * through the form (password, then a code from their phone, e2e/platform-strict-helpers.ts) and works on the real screen; the operators it looks at are made through the API in the state each test needs
 * (brand new, or ready with an authenticator app and recovery codes). Wrong passwords are kept to the few that a lock needs.
 */

const WRONG_PASSWORDS_THAT_LOCK = 5;

test.describe('The Operators screen on a Strict server', () => {
  test('each operator\'s second step and state are shown: waiting for a first sign-in and a password to choose, or an authenticator app', async ({ browser }) => {
    test.setTimeout(240_000);
    const waiting = await newOperator('waiting');
    const ready = await readyOperator('listed');
    const { context, page } = await newContext(browser);
    await signInAsAdmin(page);
    await page.getByTestId('nav-operators').click();
    await expect(page).toHaveURL(/\/platform\/operators$/);

    const w = page.getByTestId(`op-${waiting.email}`);
    await expect(w).toBeVisible();
    await expect(page.getByTestId(`op-factors-${waiting.email}`)).toHaveText('None yet');
    await expect(page.getByTestId(`op-status-${waiting.email}`)).toContainText('Waiting for first sign-in');
    await expect(page.getByTestId(`op-status-${waiting.email}`)).toContainText('Must choose a new password');

    await expect(page.getByTestId(`op-factors-${ready.email}`)).toHaveText('Authenticator app');
    await expect(page.getByTestId(`op-factors-${ready.email}`).locator('span')).toHaveAttribute('title', /listed phone: (last used|not used yet)/);
    await expect(page.getByTestId(`op-status-${ready.email}`)).toContainText('Active');
    await expect(page.getByTestId(`op-status-${ready.email}`)).not.toContainText('Waiting for first sign-in');
    await expect(page.getByTestId(`op-status-${ready.email}`)).not.toContainText('Must choose a new password');

    // The Administrator's own row has no buttons that act on them.
    await expect(page.getByTestId(`op-toggle-${STRICT_BOOTSTRAP.email}`)).toHaveCount(0);
    await expect(page.getByTestId(`op-signout-${STRICT_BOOTSTRAP.email}`)).toHaveCount(0);
    await context.close();
  });

  test('a locked operator is marked and unlocked from the screen, and can sign in again at once', async ({ browser }) => {
    test.setTimeout(240_000);
    const op = await readyOperator('locked');
    for (let i = 0; i < WRONG_PASSWORDS_THAT_LOCK; i++) await call('POST', '/api/v1/platform/auth/login', { email: op.email, password: 'Wrong-Passw0rd-On-Purpose!' });
    const refused = await call('POST', '/api/v1/platform/auth/login', { email: op.email, password: op.ownPassword });
    expect(refused.status, 'the lock holds even for the right password').toBe(423);

    const { context, page } = await newContext(browser);
    await signInAsAdmin(page);
    await page.getByTestId('nav-operators').click();
    await expect(page.getByTestId(`op-chip-locked`)).toHaveCount(1);
    await expect(page.getByTestId(`op-status-${op.email}`)).toContainText('Locked');
    await expect(page.getByTestId(`op-unlock-${op.email}`)).toHaveText('Unlock');
    await expect(page.getByTestId(`op-signout-${op.email}`)).toHaveText('Sign out everywhere');
    await page.getByTestId(`op-unlock-${op.email}`).click();
    await expect(page.getByRole('dialog', { name: `Unlock ${op.name}?` })).toBeVisible();
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId(`op-status-${op.email}`)).not.toContainText('Locked');
    await expect(page.getByTestId(`op-unlock-${op.email}`)).toHaveCount(0);

    const again = await signInToTheEnd(op.email, op.ownPassword, { phone: op.phone });
    expect(again.token.length).toBeGreaterThan(20);
    await context.close();
  });

  test('"Sign out everywhere" ends every sign-in of another operator at once', async ({ browser }) => {
    test.setTimeout(240_000);
    const op = await readyOperator('kicked');
    const live = await signInToTheEnd(op.email, op.ownPassword, { phone: op.phone });
    expect((await call('GET', '/api/v1/platform/security', undefined, live.token)).status).toBe(200);

    const { context, page } = await newContext(browser);
    await signInAsAdmin(page);
    await page.getByTestId('nav-operators').click();
    await page.getByTestId(`op-signout-${op.email}`).click();
    await expect(page.getByRole('dialog', { name: `Sign out ${op.name} everywhere?` })).toBeVisible();
    await page.getByTestId('confirm-ok').click();
    await expect.poll(async () => (await call('GET', '/api/v1/platform/security', undefined, live.token)).status).toBe(401);
    // They are not switched off: they can sign in again.
    await expect(page.getByTestId(`op-status-${op.email}`)).toContainText('Active');
    await context.close();
  });
});

test.describe('Adding an operator on a Strict server', () => {
  test('the server asks to confirm it is you first: the dialog takes a code from the Administrator\'s phone, the operator is added, and the new operator is told to choose their own password', async ({ browser }) => {
    test.setTimeout(240_000);
    const { context, page } = await newContext(browser);
    await signInAsAdmin(page);
    await page.getByTestId('nav-operators').click();
    let refused = 0;
    await page.route('**/api/v1/platform/operators', async (route) => {
      if (route.request().method() === 'POST' && refused++ === 0) {
        await route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ result: null, message: 'Confirm it is you first.', code: 'step_up_required', errors: null, successful: false }) });
      } else await route.continue();
    });
    const email = `added-${Date.now().toString(36)}@zestpoint.e2e`;
    await page.getByTestId('op-new').click();
    await page.getByTestId('op-name').fill('Added On Strict');
    await page.getByTestId('op-email').fill(email);
    await page.getByTestId('op-password').fill('Handed-Over-Passw0rd-777!');
    await page.getByTestId('op-create').click();
    await expect(page.getByTestId('stepup-dialog')).toBeVisible();
    await page.getByTestId('stepup-code').fill(await adminCode());
    await page.getByTestId('stepup-submit').click();
    await expect(page.getByTestId('stepup-dialog')).toHaveCount(0);
    expect(refused).toBe(2);
    await expect(page.getByTestId(`op-${email}`)).toBeVisible();
    await expect(page.getByTestId(`op-status-${email}`)).toContainText('Must choose a new password');
    await context.close();
  });
});

test.describe('The console\'s banners on a Strict server', () => {
  test('an Administrator is told that the first password is still in the server\'s settings and that an operator has no second step yet; another operator is told nothing', async ({ browser }) => {
    test.setTimeout(240_000);
    await newOperator('nosecond');                                  // an active operator who has no second step yet
    const agent = await readyOperator('quiet');
    const admin = await newContext(browser);
    await signInAsAdmin(admin.page);
    await expect(admin.page.getByTestId('platform-banners')).toBeVisible();
    await expect(admin.page.getByTestId('banner-bootstrap-password')).toContainText('Platform__BootstrapPassword');
    await expect(admin.page.getByTestId('banner-others-second-step')).toContainText('has no second step yet');
    await expect(admin.page.getByTestId('banner-relaxed')).toHaveCount(0);            // this server is strict
    await expect(admin.page.getByTestId('banner-own-second-step')).toHaveCount(0);    // and this Administrator has theirs
    await admin.page.getByTestId('banner-link-others-second-step').click();
    await expect(admin.page).toHaveURL(/\/platform\/operators$/);
    await admin.context.close();

    // Someone who is not an Administrator is shown none of it (the server does not even send it).
    const other = await newContext(browser);
    await signInAs(other.page, agent);
    await expect(other.page.getByTestId('operator-name')).toBeVisible();
    await expect(other.page.getByTestId('platform-banners')).toHaveCount(0);
    await other.context.close();
  });
});
