import { expect, test, Page } from '@playwright/test';
import { ApiMock, emailFactor, expectNoSidewaysScroll, factor, ok, refuse, securityDto, session, watchConsole, whereIs } from './console-mock-helpers';

/**
 * The operator's own Security screen and the console's frame: the e-mailed code as an extra second step, the address list, a second step the server keeps but does not use, and the notes for an
 * Administrator (operator security programme, batch C; backend architecture.md section 91). Against a MOCKED API (e2e/console-mock-helpers.ts): what the SCREEN draws for each answer `GET security`
 * can give, what it sends, and what it keeps (nothing: the one-use ticket and the code live in memory and the code is emptied as it is sent). The real server's own answers are held by the Strict-stack specs.
 */
const REFRESH = 'POST /api/v1/platform/auth/refresh';
const SECURITY = 'GET /api/v1/platform/security';
const EMAIL_BEGIN = 'POST /api/v1/platform/security/email/begin';
const EMAIL_CONFIRM = 'POST /api/v1/platform/security/email/confirm';
const STEPUP_BEGIN = 'POST /api/v1/platform/security/step-up/begin';
const STEPUP_VERIFY = 'POST /api/v1/platform/security/step-up/verify';
const NOW = () => new Date().toISOString();
const IN_TEN_MINUTES = () => new Date(Date.now() + 10 * 60_000).toISOString();
const LEAD = { role: 'SupportLead', permissions: ['platform.tickets.view'] };   // not an Administrator
const TICKET = 'SETUP-TICKET-MOCK-0001';
const CODE = '654321';

async function open(page: Page, mock: ApiMock, dto: Record<string, unknown>, who: Record<string, unknown> = LEAD): Promise<void> {
  mock.on(REFRESH, ok(session(who))).on(SECURITY, ok(dto));
  await mock.install(page);
  await page.goto('/platform/security');
  await expect(page.getByTestId('sec-factors')).toBeVisible();
}

const ALREADY = { offered: false, reason: 'already_set_up', message: 'You already have an e-mailed code set up.', emailHint: 'o***@m***.invalid' };

test.describe('Setting up and removing the e-mailed code', () => {
  test('the set-up asks for a recent proof in the middle, e-mails a code, shows where it went, and finishes with the six digits; the ticket and code go nowhere else', async ({ page }) => {
    let begun = 0;
    let added = false;
    const mock = new ApiMock()
      .on(EMAIL_BEGIN, () => (begun++ === 0 ? refuse(403, 'Confirm it is you first.', 'step_up_required') : ok({ ticket: TICKET, emailHint: 'o***@m***.invalid', expiresAtUtc: IN_TEN_MINUTES() }, 'A code is on its way.')))
      .on(STEPUP_BEGIN, ok({ kinds: ['totp'] }))
      .on(STEPUP_VERIFY, ok({ stepUpUntilUtc: IN_TEN_MINUTES() }))
      .on(EMAIL_CONFIRM, () => { added = true; return { ...ok({ accessToken: 'NEW-ACCESS-TOKEN-MOCK', accessTokenExpiresAtUtc: IN_TEN_MINUTES() }, 'E-mailed code added.'), delayMs: 1200 }; });
    const consoleLines = watchConsole(page);
    mock.on(REFRESH, ok(session(LEAD))).on(SECURITY, () => ok(added ? securityDto({ factors: [factor(), emailFactor()], emailOffer: ALREADY }) : securityDto()));
    await mock.install(page);
    await page.goto('/platform/security');
    await expect(page.getByTestId('sec-email')).toContainText('o***@m***.invalid');
    await page.getByTestId('sec-add-email').click();
    // The server wants a recent proof first: the dialog asks, the call is sent again.
    await expect(page.getByTestId('stepup-dialog')).toBeVisible();
    await page.getByTestId('stepup-code').fill('123456');
    await page.getByTestId('stepup-submit').click();
    await expect(page.getByTestId('sec-email-sent')).toHaveText('A code is on its way.');
    await expect(page.getByTestId('sec-email-hint')).toContainText('o***@m***.invalid');
    expect(mock.to(EMAIL_BEGIN)).toHaveLength(2);
    await expect(page.getByTestId('sec-email-confirm')).toBeDisabled();
    await page.getByTestId('sec-email-code').fill(CODE);
    await page.getByTestId('sec-email-confirm').click();
    await expect(page.getByTestId('sec-email-code')).toHaveValue('');    // emptied as it is sent
    await expect(page.getByTestId('sec-email-state')).toHaveText('It is set up. You can remove it in the list above.');
    expect(mock.to(EMAIL_CONFIRM).map((c) => c.body)).toEqual([{ ticket: TICKET, code: CODE }]);
    await expect(page.getByTestId('sec-email-dialog')).toHaveCount(0);
    await expect(page.getByTestId('sec-factor-E-mailed code')).toContainText('sent to o***@m***.invalid');
    // The new token of the same sign-in is the one used from now on.
    expect(mock.to(SECURITY).at(-1)!.headers['authorization']).toBe('Bearer NEW-ACCESS-TOKEN-MOCK');
    expect(await whereIs(page, [TICKET, CODE, 'NEW-ACCESS-TOKEN-MOCK'], consoleLines)).toEqual([]);
  });

  test('a wrong code says so and the box stays; a set-up that ran out starts again with a new code; the server\'s words are shown as given', async ({ page }) => {
    const answers = [
      ok({ ticket: TICKET, emailHint: 'o***@m***.invalid', expiresAtUtc: IN_TEN_MINUTES() }, 'A code is on its way.'),
      ok({ ticket: TICKET + '2', emailHint: 'o***@m***.invalid', expiresAtUtc: IN_TEN_MINUTES() }, 'A code is on its way.')
    ];
    let began = 0;
    const confirms = [refuse(400, 'That code is not right.', 'validation', { code: ['That code is not right.'] }), refuse(400, 'This set-up has expired. Start again.', 'validation')];
    let confirmed = 0;
    const mock = new ApiMock().on(EMAIL_BEGIN, () => answers[began++]!).on(EMAIL_CONFIRM, () => confirms[confirmed++]!);
    await open(page, mock, securityDto());
    await page.getByTestId('sec-add-email').click();
    await expect(page.getByTestId('sec-email-sent')).toBeVisible();
    await page.getByTestId('sec-email-code').fill('111111');
    await page.getByTestId('sec-email-confirm').click();
    await expect(page.getByTestId('sec-email-error')).toHaveText('That code is not right.');
    await expect(page.getByTestId('sec-email-code')).toBeVisible();
    await expect(page.getByTestId('sec-email-code')).toHaveValue('');
    await page.getByTestId('sec-email-code').fill('222222');
    await page.getByTestId('sec-email-confirm').click();
    await expect(page.getByTestId('sec-email-error')).toHaveText('This set-up has expired. Start again.');
    await expect(page.getByTestId('sec-email-code')).toHaveCount(0);           // nothing to type a code into until a new one is sent
    await expect(page.getByTestId('sec-email-confirm')).toHaveCount(0);
    await page.getByTestId('sec-email-resend').click();
    await expect(page.getByTestId('sec-email-sent')).toBeVisible();
    expect(mock.to(EMAIL_CONFIRM).map((c) => c.body.ticket)).toEqual([TICKET, TICKET]);
    await page.getByTestId('sec-email-code').fill('333333');
    expect(mock.to(EMAIL_BEGIN)).toHaveLength(2);
  });

  test('a refusal of the first call (the server cannot send, a pause, too many codes) is shown as the server words it, with a way to try again and to leave', async ({ page }) => {
    const words = 'A code was sent a moment ago. Wait a minute before asking for another.';
    const mock = new ApiMock().on(EMAIL_BEGIN, refuse(400, words, 'validation'));
    await open(page, mock, securityDto());
    await page.getByTestId('sec-add-email').click();
    await expect(page.getByTestId('sec-email-error')).toHaveText(words);
    await expect(page.getByTestId('sec-email-confirm')).toHaveCount(0);
    await expect(page.getByTestId('sec-email-resend')).toHaveText('Try again');
    await page.getByTestId('sec-email-cancel').click();
    await expect(page.getByTestId('sec-email-dialog')).toHaveCount(0);
  });

  test('removing it says what happens to the e-mailed code only, and the server\'s "E-mailed code removed." is shown; removing an authenticator app keeps its own warning', async ({ page }) => {
    const mock = new ApiMock().on('DELETE /api/v1/platform/security/factors/f2', ok({ accessToken: 'T2', accessTokenExpiresAtUtc: IN_TEN_MINUTES() }, 'E-mailed code removed.'))
      .on('DELETE /api/v1/platform/security/factors/f1', ok({ accessToken: 'T3', accessTokenExpiresAtUtc: IN_TEN_MINUTES() }, 'Authenticator removed.'));
    await open(page, mock, securityDto({ factors: [factor(), emailFactor()], emailOffer: ALREADY }));
    await page.getByTestId('sec-remove-E-mailed code').click();
    const dialog = page.locator('zp-confirm-host');
    await expect(dialog).toContainText('Remove E-mailed code?');
    await expect(dialog).toContainText('Your authenticator apps and recovery codes are not changed');
    await expect(dialog).not.toContainText('only one on a strict server');
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByText('E-mailed code removed.').first()).toBeVisible();
    expect(mock.to('DELETE /api/v1/platform/security/factors/f2')).toHaveLength(1);

    await page.getByTestId('sec-remove-Mock phone').click();
    await expect(dialog).toContainText('Remove Mock phone?');
    await expect(dialog).toContainText('If it is your only one on a strict server');
    await expect(dialog).not.toContainText('not changed');
    await page.locator('zp-confirm-host').getByRole('button', { name: 'Cancel' }).click();
    expect(mock.to('DELETE /api/v1/platform/security/factors/f1')).toHaveLength(0);
  });
});

test.describe('Why the e-mailed code cannot be set up now', () => {
  const cases: { name: string; reason: string; message: string; admin?: boolean; until?: boolean }[] = [
    { name: 'an Administrator', reason: 'administrator', message: 'An e-mailed code is not available for an administrator account.', admin: true },
    { name: 'no authenticator app yet', reason: 'no_authenticator', message: 'Add an authenticator app first.' },
    { name: 'paused after a password reset', reason: 'blocked', message: 'An e-mailed code is paused for 24 hours after a password reset.', until: true },
    { name: 'the server cannot send e-mail', reason: 'not_delivering', message: 'E-mail is not set up on this server, so a code cannot be sent.' },
    { name: 'one is already set up', reason: 'already_set_up', message: 'You already have an e-mailed code set up.' }
  ];
  for (const c of cases) {
    test(`${c.name}: the server's own sentence is shown and no set-up button is offered${c.until ? ', with the end of the pause on the operator\'s own clock' : ''}`, async ({ page }) => {
      const until = '2026-12-26T12:00:00.000Z';
      const mock = new ApiMock();
      await open(page, mock, securityDto({ emailOffer: { offered: false, reason: c.reason, message: c.message, emailHint: 'o***@m***.invalid', ...(c.until ? { blockedUntilUtc: until } : {}) } }),
        c.admin ? { role: 'Admin' } : LEAD);
      await expect(page.getByTestId('sec-email-why')).toHaveText(c.message);
      await expect(page.getByTestId('sec-add-email')).toHaveCount(0);
      if (c.until) {
        await expect(page.getByTestId('sec-email-until')).toContainText('It can be set up again from');
        await expect(page.getByTestId('sec-email-until')).toContainText('Dec 26, 2026');
      } else await expect(page.getByTestId('sec-email-until')).toHaveCount(0);
    });
  }

  test('offered by the server but this server has no key to seal it with: a plain sentence, no button', async ({ page }) => {
    const mock = new ApiMock();
    await open(page, mock, securityDto({ offeredKinds: { totp: true, passkey: false, email: false } }));
    await expect(page.getByTestId('sec-email-why')).toContainText('cannot set up an e-mailed code right now');
    await expect(page.getByTestId('sec-add-email')).toHaveCount(0);
  });
});

test.describe('A second step the server keeps but does not use', () => {
  test('each reason is said in plain words beside the step, and a step in use says nothing', async ({ page }) => {
    const mock = new ApiMock();
    await open(page, mock, securityDto({
      factors: [
        factor({ id: 'a', label: 'Fine phone' }),
        factor({ id: 'b', label: 'Broken phone', effective: false, notInUseReason: 'cannot_be_read' }),
        emailFactor({ id: 'c', effective: false, notInUseReason: 'no_authenticator' })
      ]
    }));
    await expect(page.getByTestId('sec-notinuse-Fine phone')).toHaveCount(0);
    await expect(page.getByTestId('sec-notinuse-why-Fine phone')).toHaveCount(0);
    await expect(page.getByTestId('sec-notinuse-Broken phone')).toHaveText('Not in use');
    await expect(page.getByTestId('sec-notinuse-why-Broken phone')).toContainText('cannot read this authenticator app');
    await expect(page.getByTestId('sec-notinuse-why-E-mailed code')).toContainText('only goes with an authenticator app');
  });

  test('for an Administrator the e-mailed code is kept and not asked for, and the screen says so', async ({ page }) => {
    const mock = new ApiMock();
    await open(page, mock, securityDto({ factors: [factor(), emailFactor({ effective: false, notInUseReason: 'administrator' })] }), { role: 'Admin' });
    await expect(page.getByTestId('sec-notinuse-E-mailed code')).toHaveText('Not in use');
    await expect(page.getByTestId('sec-notinuse-why-E-mailed code')).toContainText('Administrators do not use the e-mailed code');
  });

  test('a sign-in made with the e-mailed code is described as that in the list of sign-ins', async ({ page }) => {
    const mock = new ApiMock();
    await open(page, mock, securityDto({ sessions: [{ id: 's1', ipAddress: '127.0.0.1', userAgent: 'Mozilla/5.0 (Windows NT 10.0) Edg/120.0', amr: 'pwd,mail', signedInAtUtc: NOW(), lastSeenAtUtc: NOW(), current: true }] }));
    await expect(page.getByTestId('sec-session-current')).toContainText('Password and an e-mailed code');
  });
});

test.describe('The address list as the Security screen says it', () => {
  test('off, report only and enforcing are said in plain words; the screen never offers to change the list or shows it', async ({ page }) => {
    const mock = new ApiMock();
    await open(page, mock, securityDto());
    await expect(page.getByTestId('sec-allowlist-mode')).toHaveText('This server does not limit the addresses operators can sign in from.');
    await expect(page.getByTestId('sec-allowlist-yours')).toHaveCount(0);

    for (const [list, mode, yours, size] of [
      [{ mode: 'report_only', yourAddress: '203.0.113.7', yourAddressAllowed: false, entries: 3 }, 'only reports for now: a sign-in from an address that is not on the list is written down and still allowed', 'Your address now is 203.0.113.7: it is not on the list.', 'The list holds 3 entries. It is not shown here.'],
      [{ mode: 'enforcing', yourAddress: '203.0.113.8', yourAddressAllowed: true, entries: 1 }, 'only accepts operator sign-ins from the addresses on its list', 'Your address now is 203.0.113.8: it is on the list.', 'The list holds 1 entry. It is not shown here.']
    ] as const) {
      mock.on(SECURITY, ok(securityDto({ allowList: list })));
      await page.reload();
      await expect(page.getByTestId('sec-allowlist-mode')).toContainText(mode);
      await expect(page.getByTestId('sec-allowlist-yours')).toHaveText(yours);
      await expect(page.getByTestId('sec-allowlist-size')).toHaveText(size);
      await expect(page.getByTestId('sec-allowlist-setting')).toContainText('cannot be changed on this screen');
      await expect(page.getByTestId('sec-allowlist').locator('button, input, select, textarea, a')).toHaveCount(0);
      await expect(page.getByTestId('sec-allowlist')).not.toContainText('203.0.113.0/24');
    }
  });
});

test.describe('The console\'s notes for an Administrator about the server\'s own settings', () => {
  test('an Administrator is told when the address list only reports and when the server cannot send e-mail; each links to where it is seen', async ({ page }) => {
    const mock = new ApiMock();
    await open(page, mock, securityDto({ emailDelivers: false, allowListReportOnly: true, allowList: { mode: 'report_only', yourAddress: '203.0.113.7', yourAddressAllowed: true, entries: 2 }, emailOffer: { offered: false, reason: 'not_delivering', message: 'E-mail is not set up on this server, so a code cannot be sent.', emailHint: 'o***@m***.invalid' } }),
      { role: 'Admin' });
    await expect(page.getByTestId('banner-allow-list-report-only')).toContainText('only reports for now');
    await expect(page.getByTestId('banner-email-not-delivering')).toContainText('cannot send e-mail now');
    await expect(page.getByTestId('banner-link-allow-list-report-only')).toHaveAttribute('href', '/platform/security');
    await expect(page.getByTestId('banner-link-email-not-delivering')).toHaveAttribute('href', '/platform/email');
  });

  test('not for an operator who is not an Administrator, even if the server cannot send e-mail', async ({ page }) => {
    const mock = new ApiMock();
    await open(page, mock, securityDto({ emailDelivers: false }), LEAD);
    await expect(page.getByTestId('platform-banners')).toHaveCount(0);
  });

  test('not for an operator who is not an Administrator, even if an answer said the address list only reports', async ({ page }) => {
    const mock = new ApiMock();
    await open(page, mock, securityDto({ allowListReportOnly: true, allowList: { mode: 'report_only', yourAddress: '203.0.113.7', yourAddressAllowed: true, entries: 2 } }), LEAD);
    await expect(page.getByTestId('platform-banners')).toHaveCount(0);
  });

  test('not when all is in order: an Administrator on a server that sends e-mail and has no report-only list sees no note about them', async ({ page }) => {
    const mock = new ApiMock();
    await open(page, mock, securityDto({ allowListReportOnly: false, noSecondStepYet: false, bootstrapPasswordStillSet: false }), { role: 'Admin' });
    await expect(page.getByTestId('platform-banners')).toHaveCount(0);
  });
});

test.describe('at the width of a phone (390 px)', () => {
  test.use({ viewport: { width: 390, height: 800 } });

  test('the Security screen with the e-mailed code, the address list and the dialog does not scroll sideways', async ({ page }) => {
    const mock = new ApiMock().on(EMAIL_BEGIN, ok({ ticket: TICKET, emailHint: 'o***@m***.invalid', expiresAtUtc: IN_TEN_MINUTES() }, 'A code is on its way.'));
    await open(page, mock, securityDto({ allowList: { mode: 'report_only', yourAddress: '2001:db8:85a3:0:0:8a2e:370:7334', yourAddressAllowed: false, entries: 12 } }));
    await expectNoSidewaysScroll(page);
    await page.getByTestId('sec-add-email').click();
    await expect(page.getByTestId('sec-email-sent')).toBeVisible();
    await expectNoSidewaysScroll(page);
  });
});
