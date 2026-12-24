import { APIRequestContext, Page, expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { newContext } from './helpers';
import { expectQrPicture } from './qr-picture';
import { TotpPhone } from './totp';

/**
 * The operator console's Security and Audit screens on the ordinary test server, which is set to Relaxed (the password alone signs an operator in until they set up a second step; operator security
 * programme, work packages 8, 9 and 11). What a Relaxed server does differently from a Strict one is held here: the notes at the top of the console, the password as a way to confirm it is you (the
 * server then really refuses the change and the real dialog gives the proof), and a second step that is asked only once it exists. The Strict server's sign-in and screens are in the specs named
 * platform-*-strict.spec.ts. Every test makes its own operator, because the first operator of this database is used by almost every other spec.
 */

const ADMIN_EMAIL = 'operator@zestpoint.e2e';
const ADMIN_PASSWORD = 'Operat0r-E2E-Passw0rd!';
const RUN = Math.random().toString(36).slice(2, 8);
let made = 0;

interface Operator { id: string; name: string; email: string; password: string }

async function adminToken(request: APIRequestContext): Promise<string> {
  const login = await request.post('/api/v1/platform/auth/login', { data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  expect(login.status(), 'sign-in of the first administrator').toBe(200);
  return ((await login.json()) as { result: { accessToken: string } }).result.accessToken;
}

/** An operator made by the first one, with a handed-over password (a Relaxed server lets them use it as it is). */
async function newOperator(request: APIRequestContext, label: string, role: 'Admin' | 'SupportLead' | 'SupportAgent' = 'Admin'): Promise<Operator> {
  const who = { name: `Sec ${label}`, email: `sec-${label}-${RUN}-${++made}@zestpoint.e2e`, password: 'SecAdmin-Handed-Passw0rd-1!' };
  const done = await request.post('/api/v1/platform/operators', { headers: { Authorization: `Bearer ${await adminToken(request)}` }, data: { displayName: who.name, email: who.email, role, initialPassword: who.password } });
  expect(done.status(), `adding the operator ${label}`).toBe(200);
  return { ...who, id: ((await done.json()) as { result: { id: string } }).result.id };
}

async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/platform/login');
  await page.getByTestId('platform-email').fill(email);
  await page.getByTestId('platform-password').fill(password);
  await page.getByTestId('platform-submit').click();
}

test.describe('The Security screen and the console\'s notes on a Relaxed server', () => {
  test('an operator with no second step is told so, sets up an authenticator app on the Security screen (confirming with their password first), keeps the recovery codes, and is asked for a code at the next sign-in', async ({ browser, request }) => {
    test.setTimeout(240_000);
    const op = await newOperator(request, 'enrol');
    // The server this run talks to must be able to seal an authenticator's key (playwright.config.ts gives it a throw-away one).
    const token = await adminToken(request);
    expect((await (await request.get('/api/v1/platform/security', { headers: { Authorization: `Bearer ${token}` } })).json() as { result: { offeredKinds: { totp: boolean } } }).result.offeredKinds.totp,
      'the server cannot set up an authenticator app: it needs Platform__FactorSecretKey (playwright.config.ts sets it)').toBe(true);

    const { context, page } = await newContext(browser);
    await signIn(page, op.email, op.password);
    await expect(page).toHaveURL(/\/platform\/overview$/);                          // the password alone is enough: this server is Relaxed

    // The notes: no second step for this operator, the server is relaxed, the first password is still in the settings (this test server holds it there). Not the one about others: this operator has no second step themself.
    await expect(page.getByTestId('banner-own-second-step')).toContainText('You have no second step yet');
    await expect(page.getByTestId('banner-relaxed')).toContainText('relaxed');
    await expect(page.getByTestId('banner-bootstrap-password')).toContainText('Platform__BootstrapPassword');
    await expect(page.getByTestId('banner-others-second-step')).toHaveCount(0);
    await page.getByTestId('banner-link-own-second-step').click();
    await expect(page).toHaveURL(/\/platform\/security$/);

    await expect(page.getByTestId('sec-mode')).toContainText('relaxed');
    await expect(page.getByTestId('sec-no-factor')).toContainText('Your password alone signs you in on this server');
    await expect(page.getByTestId('sec-recovery-left')).toContainText('None yet');
    await expect(page.getByTestId('sec-stepup')).toContainText('or your password, as you have no authenticator yet');
    await expect(page.getByTestId('sec-password-date')).toContainText('never changed from the one you were given');
    await expect(page.getByTestId('sec-recovery-new')).toHaveCount(0);

    // Adding one needs a recent proof, which this server has not been given: the server refuses, the dialog asks, and the only thing it can use is the password.
    await page.getByTestId('sec-add-totp').click();
    await expect(page.getByTestId('stepup-dialog')).toBeVisible();
    await expect(page.getByTestId('stepup-password')).toBeVisible();
    await expect(page.getByTestId('stepup-kind-totp')).toHaveCount(0);
    await page.getByTestId('stepup-password').fill('Not-My-Passw0rd-At-All!');
    await page.getByTestId('stepup-submit').click();
    await expect(page.getByTestId('stepup-error')).toHaveText('That password is not right.');
    await expect(page.getByTestId('stepup-password')).toHaveValue('');
    await page.getByTestId('stepup-password').fill(op.password);
    await page.getByTestId('stepup-submit').click();

    // The set-up that was asked for opens by itself, without pressing the button again.
    await expect(page.getByTestId('stepup-dialog')).toHaveCount(0);
    await expectQrPicture(page);
    const phone = new TotpPhone((await page.getByTestId('totp-secret').innerText()).replace(/\s+/g, ''));
    await page.getByTestId('totp-label').fill('Relaxed phone');
    await page.getByTestId('totp-code').fill(await phone.next());
    await page.getByTestId('totp-confirm').click();

    // The first app comes with the ten recovery codes, shown once; closing the box before they are stored asks first.
    await expect(page.getByTestId('sec-add-done')).toBeVisible();
    await expect(page.getByTestId('recovery-code')).toHaveCount(10);
    await expect(page.getByTestId('recovery-continue')).toHaveText('Done');
    await expect(page.getByTestId('recovery-continue')).toBeDisabled();
    await page.getByTestId('recovery-stored').check();
    await page.getByTestId('recovery-continue').click();
    await expect(page.getByTestId('sec-add-done')).toHaveCount(0);
    await expect(page.getByTestId('sec-factor-Relaxed phone')).toBeVisible();
    await expect(page.getByTestId('sec-no-factor')).toHaveCount(0);
    await expect(page.getByTestId('sec-recovery-left')).toContainText('10 of 10 still unused');
    await expect(page.getByTestId('banner-own-second-step')).toHaveCount(0);          // the note goes away by itself
    await expect(page.getByTestId('banner-relaxed')).toBeVisible();                   // the server is still relaxed

    // From now on this operator is asked for a code, though the server is Relaxed.
    await page.getByTestId('platform-signout').click();
    await signIn(page, op.email, op.password);
    await expect(page.getByTestId('signin-second')).toBeVisible();
    await expect(page).toHaveURL(/\/platform\/login$/);
    await page.getByTestId('platform-second-code').fill(await phone.next());
    await page.getByTestId('platform-second-submit').click();
    await expect(page).toHaveURL(/\/platform\/overview$/);
    await expect(page.getByTestId('banner-own-second-step')).toHaveCount(0);
    await context.close();
  });

  test('changing the password asks to confirm it is you with the password first, and the new password is the one that works', async ({ browser, request }) => {
    test.setTimeout(180_000);
    const op = await newOperator(request, 'pw');
    const { context, page } = await newContext(browser);
    await signIn(page, op.email, op.password);
    await page.getByTestId('nav-security').click();
    await expect(page.getByTestId('sec-title')).toBeVisible();
    const fresh = 'Fresh-Relaxed-Passw0rd-77!';
    await page.getByTestId('sec-pw-current').fill(op.password);
    await page.getByTestId('sec-pw-new').fill(fresh);
    await page.getByTestId('sec-pw-new2').fill(fresh);
    await page.getByTestId('sec-pw-save').click();
    await expect(page.getByTestId('stepup-dialog')).toBeVisible();
    await page.getByTestId('stepup-password').fill(op.password);
    await page.getByTestId('stepup-submit').click();
    await expect(page.getByTestId('stepup-dialog')).toHaveCount(0);
    await expect(page.getByTestId('sec-password-date')).toContainText('last changed on');
    await expect(page.getByTestId('sec-pw-current')).toHaveValue('');

    expect((await request.post('/api/v1/platform/auth/login', { data: { email: op.email, password: op.password } })).status(), 'the old password').toBe(401);
    const again = await request.post('/api/v1/platform/auth/login', { data: { email: op.email, password: fresh } });
    expect(again.status(), 'the new password').toBe(200);
    await context.close();
  });

  test('a support agent is not offered the Operators and Audit screens, and sees no note about the server', async ({ browser, request }) => {
    test.setTimeout(150_000);
    const agent = await newOperator(request, 'agent', 'SupportAgent');
    const { context, page } = await newContext(browser);
    await signIn(page, agent.email, agent.password);
    await expect(page.getByTestId('operator-name')).toBeVisible();
    await expect(page.getByTestId('nav-audit')).toHaveCount(0);
    await expect(page.getByTestId('nav-operators')).toHaveCount(0);
    await expect(page.getByTestId('nav-security')).toBeVisible();                     // their own account is theirs whatever their role
    await expect(page.getByTestId('banner-own-second-step')).toBeVisible();
    await expect(page.getByTestId('banner-relaxed')).toHaveCount(0);                  // the server's own settings are for an Administrator
    await expect(page.getByTestId('banner-bootstrap-password')).toHaveCount(0);
    await page.goto('/platform/audit');
    await expect(page.getByTestId('operator-name')).toBeVisible();
    await expect(page.getByTestId('audit-title')).toHaveCount(0);
    await context.close();
  });
});

test.describe('The Audit trail and the Operators screen on a Relaxed server', () => {
  test('the audit trail opens, narrows by kind, and the CSV export asks to confirm it is you with the password and then comes', async ({ browser, request }, testInfo) => {
    test.setTimeout(180_000);
    const op = await newOperator(request, 'audit');
    const { context, page } = await newContext(browser);
    await signIn(page, op.email, op.password);
    await page.getByTestId('nav-audit').click();
    await expect(page).toHaveURL(/\/platform\/audit$/);
    await expect(page.getByTestId('audit-title')).toHaveText('Audit trail');
    await expect(page.getByTestId('audit-row').first()).toBeVisible();

    // This operator's own sign-in is in the trail already (found by who it was).
    const value = await page.getByTestId('audit-operator').locator('option', { hasText: op.name }).first().getAttribute('value');
    expect(value, `${op.name} is offered under Who`).toBeTruthy();
    await page.getByTestId('audit-operator').selectOption(value!);
    await page.getByTestId('audit-group').selectOption({ label: 'Sign-in' });
    await page.getByTestId('audit-apply').click();
    await expect(page.getByTestId('audit-row').first()).toHaveAttribute('data-action', 'platform.signin.succeeded');
    await page.getByTestId('audit-reset').click();

    // The export: this sign-in passed no second step, so the server asks for a proof; the dialog takes the password; the file comes.
    const [download] = await Promise.all([page.waitForEvent('download'), (async () => {
      await page.getByTestId('audit-export').click();
      await expect(page.getByTestId('stepup-dialog')).toBeVisible();
      await page.getByTestId('stepup-password').fill(op.password);
      await page.getByTestId('stepup-submit').click();
    })()]);
    expect(download.suggestedFilename()).toMatch(/^zestpoint-audit-\d{8}-\d{8}\.csv$/);
    const path = testInfo.outputPath('audit.csv');
    await download.saveAs(path);
    const csv = readFileSync(path, 'utf8');
    expect(csv).toContain('platform.signin.succeeded');
    for (const secret of [op.password, ADMIN_PASSWORD, 'Bearer ']) expect(csv.includes(secret), 'a secret is in the export').toBe(false);
    await context.close();
  });

  test('the Security, Audit and Operators screens fit a phone without the page scrolling sideways, and the audit asks for the operator\'s own days', async ({ browser, request }) => {
    test.setTimeout(180_000);
    const admin = await newOperator(request, 'phone');
    // An operator behind UTC (Chicago), on a phone: their day does not begin or end at midnight UTC.
    const context = await browser.newContext({ timezoneId: 'America/Chicago', viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const overflow = (): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await signIn(page, admin.email, admin.password);
    await expect(page.getByTestId('platform-signout')).toBeVisible();
    expect(await overflow(), 'the console\'s first screen scrolls sideways on a phone').toBeLessThanOrEqual(1);

    const asked = page.waitForRequest((r) => /\/api\/v1\/platform\/audit\?/.test(r.url()));
    await page.getByTestId('nav-audit').click();
    const query = new URL((await asked).url()).searchParams;
    await expect(page.getByTestId('audit-row').first()).toBeVisible();
    const mine = await page.evaluate(() => {
      const n = new Date();
      return { from: new Date(n.getFullYear(), n.getMonth(), n.getDate() - 6).toISOString(), to: new Date(new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1).getTime() - 1).toISOString() };
    });
    expect(query.get('from'), 'the first day begins at its start on the operator\'s own clock').toBe(mine.from);
    expect(query.get('to'), 'the last day ends at its end on the operator\'s own clock').toBe(mine.to);
    expect(mine.from, 'the day is not a day of UTC').toMatch(/T0[56]:00:00\.000Z$/);
    expect(await overflow(), 'the Audit screen scrolls sideways on a phone').toBeLessThanOrEqual(1);

    await page.getByTestId('nav-operators').click();
    await expect(page.getByTestId(`op-factors-${admin.email}`)).toBeVisible();
    expect(await overflow(), 'the Operators screen scrolls sideways on a phone').toBeLessThanOrEqual(1);

    await page.getByTestId('nav-security').click();
    await expect(page.getByTestId('sec-title')).toBeVisible();
    expect(await overflow(), 'the Security screen scrolls sideways on a phone').toBeLessThanOrEqual(1);
    await context.close();
  });

  test('the Operators screen shows each operator\'s second step and state, and "Sign out everywhere" asks to confirm it is you', async ({ browser, request }) => {
    test.setTimeout(180_000);
    const admin = await newOperator(request, 'ops');
    const other = await newOperator(request, 'other', 'SupportAgent');
    const { context, page } = await newContext(browser);
    await signIn(page, admin.email, admin.password);
    await page.getByTestId('nav-operators').click();
    await expect(page.getByTestId(`op-factors-${other.email}`)).toHaveText('None yet');
    await expect(page.getByTestId(`op-status-${other.email}`)).toContainText('Waiting for first sign-in');
    await expect(page.getByTestId(`op-status-${other.email}`)).toContainText('Must choose a new password');    // asked at their next sign-in on a Strict server; a Relaxed one does not make them
    // Their own row has no buttons that act on themself.
    await expect(page.getByTestId(`op-signout-${admin.email}`)).toHaveCount(0);

    await page.getByTestId(`op-signout-${other.email}`).click();
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId('stepup-dialog')).toBeVisible();                    // this sign-in has given no proof yet
    await page.getByTestId('stepup-password').fill(admin.password);
    await page.getByTestId('stepup-submit').click();
    await expect(page.getByTestId('stepup-dialog')).toHaveCount(0);
    await context.close();
  });
});
