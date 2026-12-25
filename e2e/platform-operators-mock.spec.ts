import { expect, test, Page } from '@playwright/test';
import { ApiMock, expectNoSidewaysScroll, factor, emailFactor, ok, refuse, securityDto, session, watchConsole, whereIs } from './console-mock-helpers';

/**
 * The Operators screen (operator security programme, batch C; backend architecture.md section 91): how a new operator gets in (an e-mailed link, or a typed password as always), the row actions
 * "Send reset link" and "Reset second step" with the one-time set-up code shown once, and the marks that say a link or a code is waiting. Against a MOCKED API (e2e/console-mock-helpers.ts): what the
 * SCREEN draws for each answer, what it sends (the typed password's call is unchanged to the letter), and what it keeps (the code lives in the open box only). The real server's answers are held by
 * the Strict-stack specs.
 */
const REFRESH = 'POST /api/v1/platform/auth/refresh';
const SECURITY = 'GET /api/v1/platform/security';
const LIST = 'GET /api/v1/platform/operators';
const CREATE = 'POST /api/v1/platform/operators';
const ME = '11111111-1111-1111-1111-111111111111';
const CODE = 'K7M2QX9R';
const IN_A_DAY = '2026-12-26T12:00:00.000Z';

const row = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 'op-1', displayName: 'Ada Agent', email: 'ada@mock.invalid', role: 'SupportAgent', isActive: true, lastLoginAtUtc: new Date().toISOString(),
  mustChangePassword: false, locked: false, waitingForFirstSignIn: false, factors: [factor({ label: 'ada phone' })],
  initialPasswordExpiresAtUtc: null, resetPending: false, factorsResetPending: false, ...over
});
const me = row({ id: ME, displayName: 'Mock Operator', email: 'operator@mock.invalid', role: 'Admin' });

async function open(page: Page, mock: ApiMock, rows: Record<string, unknown>[], security: Record<string, unknown> = {}): Promise<void> {
  mock.on(REFRESH, ok(session())).on(SECURITY, ok(securityDto(security))).on(LIST, ok([me, ...rows]));
  await mock.install(page);
  await page.goto('/platform/operators');
  await expect(page.getByTestId('op-table')).toBeVisible();
  await expect(page.getByTestId('op-operator@mock.invalid')).toBeVisible();
}

test.describe('Adding an operator', () => {
  test('with an e-mail server the link is the first choice: no password box, the call carries no password, and the server\'s sentence is the confirmation', async ({ page }) => {
    const words = 'Operator added. A link to choose their password was e-mailed to them; it works once and stops working in 24 hours.';
    const mock = new ApiMock().on(CREATE, ok({ id: 'op-9', displayName: 'New Person', email: 'new@mock.invalid', role: 'SupportAgent', isActive: true, lastLoginAtUtc: null }, words));
    await open(page, mock, [row()]);
    await page.getByTestId('op-new').click();
    await expect(page.getByTestId('op-delivery-link')).toBeChecked();
    await expect(page.getByTestId('op-delivery-link')).toBeEnabled();
    await expect(page.getByTestId('op-password')).toHaveCount(0);
    await expect(page.getByTestId('op-delivery-note')).toHaveCount(0);
    await page.getByTestId('op-name').fill('New Person');
    await page.getByTestId('op-email').fill('new@mock.invalid');
    await expect(page.getByTestId('op-create')).toBeEnabled();
    await page.getByTestId('op-create').click();
    await expect(page.getByText(words).first()).toBeVisible();
    expect(mock.to(CREATE).map((c) => c.body)).toEqual([{ displayName: 'New Person', email: 'new@mock.invalid', role: 'SupportAgent', delivery: 'link' }]);
  });

  test('"a typed password" is the call it always was: the password in the call and no delivery word; on a strict server the three days and the first-sign-in change are said', async ({ page }) => {
    const mock = new ApiMock().on(CREATE, ok({ id: 'op-9', displayName: 'New Person', email: 'new@mock.invalid', role: 'SupportAgent', isActive: true, lastLoginAtUtc: null }, 'Operator added. Give them the initial password in person; it is not shown again.'));
    await open(page, mock, [row()]);
    await page.getByTestId('op-new').click();
    await page.getByTestId('op-delivery-password').check();
    await expect(page.getByTestId('op-password')).toBeVisible();
    await expect(page.getByTestId('op-password-note')).toContainText('after three days');
    await expect(page.getByTestId('op-password-note')).toContainText('choose their own password at their first sign-in');
    await page.getByTestId('op-name').fill('New Person');
    await page.getByTestId('op-email').fill('new@mock.invalid');
    await expect(page.getByTestId('op-create')).toBeDisabled();                       // a password is needed on this choice
    await page.getByTestId('op-password').fill('Handed-Over-Passw0rd!');
    await page.getByTestId('op-create').click();
    await expect(page.getByText('Operator added. Give them the initial password in person.').first()).toBeVisible();
    expect(mock.to(CREATE).map((c) => c.body)).toEqual([{ displayName: 'New Person', email: 'new@mock.invalid', role: 'SupportAgent', initialPassword: 'Handed-Over-Passw0rd!' }]);
  });

  test('on a relaxed server the typed password\'s note does not promise three days', async ({ page }) => {
    const mock = new ApiMock();
    await open(page, mock, [row()], { mode: 'relaxed', emailDelivers: false });
    await page.getByTestId('op-new').click();
    await expect(page.getByTestId('op-password')).toBeVisible();
    await expect(page.getByTestId('op-password-note')).not.toContainText('three days');
    await expect(page.getByTestId('op-password-note')).toContainText('On a strict server');
  });

  test('a server that cannot send e-mail starts on the typed password, says why the link is not offered, and the link cannot be chosen', async ({ page }) => {
    const mock = new ApiMock();
    await open(page, mock, [row()], { emailDelivers: false });
    await page.getByTestId('op-new').click();
    await expect(page.getByTestId('op-delivery-password')).toBeChecked();
    await expect(page.getByTestId('op-delivery-link')).toBeDisabled();
    await expect(page.getByTestId('op-delivery-note')).toContainText('cannot send e-mail now');
    await expect(page.getByTestId('op-password')).toBeVisible();
  });

  test('a link the server cannot send is refused in its words, in the box, and nothing is added', async ({ page }) => {
    const words = 'The address of the operator screens (App:BaseUrl) is not set on this server, so a link cannot be made. Ask the person who runs the server.';
    const mock = new ApiMock().on(CREATE, refuse(409, words, 'conflict'));
    await open(page, mock, [row()]);
    await page.getByTestId('op-new').click();
    await page.getByTestId('op-name').fill('New Person');
    await page.getByTestId('op-email').fill('new@mock.invalid');
    await page.getByTestId('op-create').click();
    await expect(page.getByTestId('op-create-error')).toHaveText(words);
    await expect(page.getByTestId('op-create')).toBeVisible();
  });
});

test.describe('What the rows say is waiting', () => {
  const waiting = [
    row({ id: 'op-2', displayName: 'Link Waiting', email: 'link@mock.invalid', resetPending: true }),
    row({ id: 'op-3', displayName: 'Code Waiting', email: 'code@mock.invalid', factorsResetPending: true, factors: [] }),
    row({ id: 'op-4', displayName: 'Password Waiting', email: 'pw@mock.invalid', mustChangePassword: true, waitingForFirstSignIn: true, factors: [], initialPasswordExpiresAtUtc: '2036-01-02T12:00:00.000Z' }),
    row({ id: 'op-5', displayName: 'Plain Row', email: 'plain@mock.invalid' }),
    row({ id: 'op-6', displayName: 'Mail Code', email: 'mail@mock.invalid', factors: [factor({ label: 'mail phone' }), emailFactor()] })
  ];

  test('"Reset link waiting", "Second step reset, waiting for the person" and the handed-over password\'s last day (strict) are on the rows they belong to, and on no other', async ({ page }) => {
    const mock = new ApiMock();
    await open(page, mock, waiting);
    await expect(page.getByTestId('op-status-link@mock.invalid').getByTestId('op-chip-reset')).toHaveText('Reset link waiting');
    await expect(page.getByTestId('op-status-code@mock.invalid').getByTestId('op-chip-factors-reset')).toHaveText('Second step reset, waiting for the person');
    await expect(page.getByTestId('op-status-pw@mock.invalid').getByTestId('op-chip-expiry')).toContainText('Handed-over password works until');
    await expect(page.getByTestId('op-status-pw@mock.invalid').getByTestId('op-chip-expiry')).toContainText('2036');
    await expect(page.getByTestId('op-status-plain@mock.invalid').locator('[data-testid^="op-chip-"]')).toHaveCount(0);
    await expect(page.getByTestId('op-chip-reset')).toHaveCount(1);
    await expect(page.getByTestId('op-chip-factors-reset')).toHaveCount(1);
    await expect(page.getByTestId('op-chip-expiry')).toHaveCount(1);
    await expect(page.getByTestId('op-factors-mail@mock.invalid')).toContainText('Authenticator app');
    await expect(page.getByTestId('op-email-code-mail@mock.invalid')).toHaveText('E-mailed code');
    await expect(page.getByTestId('op-email-code-plain@mock.invalid')).toHaveCount(0);
  });

  test('a handed-over password that has run out says so; on a relaxed server (which does not enforce it) nothing is said about it', async ({ page }) => {
    const mock = new ApiMock();
    const expired = row({ id: 'op-4', displayName: 'Password Waiting', email: 'pw@mock.invalid', mustChangePassword: true, factors: [], initialPasswordExpiresAtUtc: '2020-01-02T12:00:00.000Z' });
    await open(page, mock, [expired]);
    await expect(page.getByTestId('op-chip-expiry')).toHaveText('Handed-over password has run out');
    mock.on(SECURITY, ok(securityDto({ mode: 'relaxed' })));
    await page.reload();
    await expect(page.getByTestId('op-table')).toBeVisible();
    await expect(page.getByTestId('op-status-pw@mock.invalid')).toBeVisible();
    await expect(page.getByTestId('op-chip-expiry')).toHaveCount(0);
  });

  test('the new row actions are on the rows of other operators who are switched on, never on your own and never on a switched-off one', async ({ page }) => {
    const mock = new ApiMock();
    await open(page, mock, [row(), row({ id: 'op-7', displayName: 'Off Person', email: 'off@mock.invalid', isActive: false })]);
    await expect(page.getByTestId('op-sendreset-ada@mock.invalid')).toHaveText('Send reset link');
    await expect(page.getByTestId('op-resetfactors-ada@mock.invalid')).toHaveText('Reset second step');
    await expect(page.getByTestId('op-sendreset-operator@mock.invalid')).toHaveCount(0);
    await expect(page.getByTestId('op-resetfactors-operator@mock.invalid')).toHaveCount(0);
    await expect(page.getByTestId('op-sendreset-off@mock.invalid')).toHaveCount(0);
    await expect(page.getByTestId('op-resetfactors-off@mock.invalid')).toHaveCount(0);
  });
});

test.describe('Send reset link', () => {
  test('it asks first, says what the link is, and shows the server\'s sentence; the link itself is never on the screen', async ({ page }) => {
    const words = 'A link was e-mailed to the operator. It works once and stops working in 24 hours.';
    const mock = new ApiMock().on('POST /api/v1/platform/operators/op-1/send-reset', ok(row({ resetPending: true }), words));
    await open(page, mock, [row()]);
    await page.getByTestId('op-sendreset-ada@mock.invalid').click();
    const dialog = page.locator('zp-confirm-host');
    await expect(dialog).toContainText('Send Ada Agent a link?');
    await expect(dialog).toContainText('works once and stops working in 24 hours');
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByText(words).first()).toBeVisible();
    expect(mock.to('POST /api/v1/platform/operators/op-1/send-reset')).toHaveLength(1);
  });

  test('a refusal (switched off, no way to send) is shown in the server\'s words at the top of the list', async ({ page }) => {
    const words = 'E-mail is not set up on this server, so a link cannot be sent. Set up an e-mail provider first.';
    const mock = new ApiMock().on('POST /api/v1/platform/operators/op-1/send-reset', refuse(409, words, 'conflict'));
    await open(page, mock, [row()]);
    await page.getByTestId('op-sendreset-ada@mock.invalid').click();
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId('op-error')).toHaveText(words);
  });
});

test.describe('Reset second step', () => {
  const RESET = 'POST /api/v1/platform/operators/op-1/reset-factors';

  test('a reason of 5 to 500 characters is needed, counted as it is typed, and sent trimmed; nothing is sent before', async ({ page }) => {
    const mock = new ApiMock().on(RESET, ok({ enrolmentCode: CODE, expiresAtUtc: IN_A_DAY, operator: row({ factors: [], factorsResetPending: true }) }));
    await open(page, mock, [row()]);
    await page.getByTestId('op-resetfactors-ada@mock.invalid').click();
    await expect(page.getByTestId('op-reset-explain')).toContainText('removes every second step and recovery code of Ada Agent');
    await expect(page.getByTestId('op-reset-explain')).toContainText('signs them out everywhere');
    await expect(page.getByTestId('op-reset-submit')).toBeDisabled();
    await page.getByTestId('op-reset-reason').fill('lost');
    await expect(page.getByTestId('op-reset-count')).toHaveText('4 of 500 (at least 5)');
    await expect(page.getByTestId('op-reset-submit')).toBeDisabled();
    await page.getByTestId('op-reset-reason').fill('   lost their phone   ');
    await expect(page.getByTestId('op-reset-count')).toHaveText('16 of 500');
    await expect(page.getByTestId('op-reset-submit')).toBeEnabled();
    expect(mock.to(RESET)).toHaveLength(0);
    await page.getByTestId('op-reset-submit').click();
    await expect(page.getByTestId('op-reset-result')).toBeVisible();
    expect(mock.to(RESET).map((c) => c.body)).toEqual([{ reason: 'lost their phone' }]);
  });

  test('the one-time code is shown large with the check-who-you-are-speaking-to warning, its end on the operator\'s own clock, and a Copy button; it is gone when the box is closed and was never kept', async ({ page }) => {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    const mock = new ApiMock().on(RESET, ok({ enrolmentCode: CODE, expiresAtUtc: IN_A_DAY, operator: row({ factors: [], factorsResetPending: true }) }));
    const consoleLines = watchConsole(page);
    await open(page, mock, [row()]);
    await page.getByTestId('op-resetfactors-ada@mock.invalid').click();
    await page.getByTestId('op-reset-reason').fill('lost their phone');
    await page.getByTestId('op-reset-submit').click();
    await expect(page.getByTestId('op-reset-code')).toHaveText(CODE);
    expect(await page.getByTestId('op-reset-code').evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(24);
    await expect(page.getByTestId('op-reset-warning')).toHaveText('Check you are speaking to the person before you read this code out. Do not send it in a message or an e-mail next to the link.');
    await expect(page.getByTestId('op-reset-expiry')).toContainText('Dec 26, 2026');
    await expect(page.getByTestId('op-reset-expiry')).toContainText('works once');
    await page.getByTestId('op-reset-copy').click();
    await expect(page.getByTestId('op-reset-copy')).toHaveText('Copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(CODE);
    // The list behind the box knows only that a code is waiting, not what it is.
    expect(await page.locator('table').innerText()).not.toContain(CODE);
    await page.getByTestId('op-reset-done').click();
    await expect(page.getByTestId('op-reset-result')).toHaveCount(0);
    expect(await whereIs(page, [CODE], consoleLines)).toEqual([]);
    // Nor does the screen keep it in its own memory once the box is closed (this build is not minified: the component can be looked at).
    const inMemory = await page.evaluate(() => {
      const look = (window as unknown as { ng?: { getComponent(element: Element): { issued(): unknown } } }).ng;
      const host = document.querySelector('zp-platform-operators');
      if (!look || !host) return 'there is no way to look';
      return look.getComponent(host).issued() === null ? 'dropped' : 'kept';
    });
    expect(inMemory, 'the one-time code stays in the screen after its box is closed').toBe('dropped');
    // Opening the box again for the same person starts from the reason, with no code.
    await page.getByTestId('op-resetfactors-ada@mock.invalid').click();
    await expect(page.getByTestId('op-reset-form')).toBeVisible();
    await expect(page.getByTestId('op-reset-code')).toHaveCount(0);
    await expect(page.getByTestId('op-reset-reason')).toHaveValue('');
  });

  test('leaving the box with the code on show asks first; cancelling keeps the code, confirming drops it', async ({ page }) => {
    const mock = new ApiMock().on(RESET, ok({ enrolmentCode: CODE, expiresAtUtc: IN_A_DAY, operator: row({ factors: [], factorsResetPending: true }) }));
    await open(page, mock, [row()]);
    await page.getByTestId('op-resetfactors-ada@mock.invalid').click();
    await page.getByTestId('op-reset-reason').fill('lost their phone');
    await page.getByTestId('op-reset-submit').click();
    await expect(page.getByTestId('op-reset-code')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('zp-confirm-host')).toContainText('Close without noting the code?');
    await page.locator('zp-confirm-host').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByTestId('op-reset-code')).toHaveText(CODE);
    await page.keyboard.press('Escape');
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId('op-reset-code')).toHaveCount(0);
  });

  test('a refusal (own account, a switched-off operator, no way to send the link) is shown in the server\'s words and the form stays', async ({ page }) => {
    const answers = [
      refuse(400, 'Say why, in 5 to 500 characters.', 'validation', { reason: ['Say why, in 5 to 500 characters.'] }),
      refuse(409, 'E-mail is not set up on this server, so a link cannot be sent. Set up an e-mail provider first.', 'conflict'),
      ok({ enrolmentCode: CODE, expiresAtUtc: IN_A_DAY, operator: row({ factors: [], factorsResetPending: true }) })
    ];
    let n = 0;
    const mock = new ApiMock().on(RESET, () => answers[n++]!);
    await open(page, mock, [row()]);
    await page.getByTestId('op-resetfactors-ada@mock.invalid').click();
    await page.getByTestId('op-reset-reason').fill('lost their phone');
    await page.getByTestId('op-reset-submit').click();
    await expect(page.getByTestId('op-reset-error')).toHaveText('Say why, in 5 to 500 characters.');
    await expect(page.getByTestId('op-reset-form')).toBeVisible();
    await page.getByTestId('op-reset-submit').click();
    await expect(page.getByTestId('op-reset-error')).toContainText('E-mail is not set up on this server');
    await expect(page.getByTestId('op-reset-reason')).toHaveValue('lost their phone');
    await page.getByTestId('op-reset-submit').click();
    await expect(page.getByTestId('op-reset-code')).toHaveText(CODE);
    expect(mock.to(RESET)).toHaveLength(3);
  });
});

test.describe('at the width of a phone (390 px)', () => {
  test.use({ viewport: { width: 390, height: 800 } });

  test('the add box, the reset box and the code do not scroll sideways', async ({ page }) => {
    const mock = new ApiMock().on('POST /api/v1/platform/operators/op-1/reset-factors', ok({ enrolmentCode: CODE, expiresAtUtc: IN_A_DAY, operator: row({ factors: [], factorsResetPending: true }) }));
    await open(page, mock, [row()]);
    await page.getByTestId('op-new').click();
    await expect(page.getByTestId('op-delivery')).toBeVisible();
    await expectNoSidewaysScroll(page);
    await page.keyboard.press('Escape');
    await page.getByTestId('op-resetfactors-ada@mock.invalid').click();
    await expectNoSidewaysScroll(page);
    await page.getByTestId('op-reset-reason').fill('lost their phone');
    await page.getByTestId('op-reset-submit').click();
    await expect(page.getByTestId('op-reset-code')).toBeVisible();
    await expectNoSidewaysScroll(page);
  });
});
