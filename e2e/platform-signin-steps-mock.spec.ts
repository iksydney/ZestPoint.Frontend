import { expect, test, Page } from '@playwright/test';
import { ApiMock, ok, refuse, securityDto, session, expectNoSidewaysScroll } from './console-mock-helpers';

/**
 * The sign-in's new steps (operator security programme, batch C; backend architecture.md section 91), against a MOCKED API (e2e/console-mock-helpers.ts): the one-time set-up code an administrator
 * gives after resetting a second step, the e-mailed code as a second step, and the refusal because of the address the browser comes from. The real server's answers to the same calls are held by the
 * Strict-stack specs; here the point is what the SCREEN draws for each answer, what it sends, and what it does not do (loop, forget a ticket, show a raw error).
 */
const BASE = '/api/v1/platform/auth';
const LOGIN = `POST ${BASE}/login`;
const ENROLMENT = `POST ${BASE}/enrolment-code`;
const ENROL_BEGIN = `POST ${BASE}/enrol/totp/begin`;
const SECOND_BEGIN = `POST ${BASE}/second-factor/begin`;
const SECOND_VERIFY = `POST ${BASE}/second-factor/verify`;
const REFRESH = `POST ${BASE}/refresh`;
const REFUSED_WORDS = 'Sign-in from this address is not allowed.';

const SECOND_STEP = {
  step: 'second_factor',
  ticket: 'TICKET-SECOND',
  factors: [{ kind: 'totp', label: 'Mock phone' }, { kind: 'email', label: 'E-mailed code', emailHint: 'o***@m***.invalid' }],
  allowedKinds: ['totp', 'recovery', 'email']
};

async function atTheFirstStep(page: Page, mock: ApiMock, firstAnswer: unknown): Promise<void> {
  mock.on(REFRESH, refuse(401, 'Sign in to continue.', 'unauthorized'));
  mock.on(LOGIN, ok(firstAnswer));
  await mock.install(page);
  await page.goto('/platform/login');
  await page.getByTestId('platform-email').fill('operator@mock.invalid');
  await page.getByTestId('platform-password').fill('Mock-Passw0rd-123!');
  await page.getByTestId('platform-submit').click();
}

const inOneMinute = () => new Date(Date.now() + 10 * 60_000).toISOString();

test.describe('The set-up code step (after an administrator reset the second step)', () => {
  test('it says where the code comes from, takes eight characters typed as the person likes, sends them as typed, empties the box and goes on to the app set-up with the next ticket', async ({ page }) => {
    const mock = new ApiMock()
      .on(ENROLMENT, { ...ok({ step: 'enrol_factor', ticket: 'TICKET-TWO', allowedKinds: ['totp'] }), delayMs: 1200 })
      .on(ENROL_BEGIN, ok({ step: 'enrol_factor', ticket: 'TICKET-THREE', secret: 'JBSWY3DPEHPK3PXP', otpauthUri: 'otpauth://totp/ZestPoint:mock?secret=JBSWY3DPEHPK3PXP' }));
    await atTheFirstStep(page, mock, { step: 'enrolment_code', ticket: 'TICKET-ONE' });
    const step = page.getByTestId('signin-enrolment-code');
    await expect(step).toBeVisible();
    await expect(step).toContainText('in person or by phone');
    await expect(step).toContainText('not the code in an e-mail');
    await expect(page.getByTestId('platform-enrolment-submit')).toBeDisabled();
    await page.getByTestId('platform-enrolment-code').fill('abcd-23');
    await expect(page.getByTestId('platform-enrolment-submit')).toBeDisabled();       // seven characters
    await page.getByTestId('platform-enrolment-code').fill('abcd - 2345');
    await expect(page.getByTestId('platform-enrolment-submit')).toBeEnabled();        // eight, whatever the spaces and dashes
    await page.getByTestId('platform-enrolment-submit').click();
    await expect(page.getByTestId('platform-enrolment-code')).toHaveValue('');         // gone from the box while the call is on its way
    await expect(page.getByTestId('signin-enrol')).toBeVisible();
    await expect(page.getByTestId('totp-secret')).toBeVisible();
    expect(mock.to(ENROLMENT).map((c) => c.body)).toEqual([{ ticket: 'TICKET-ONE', code: 'abcd - 2345' }]);
    expect(mock.to(ENROL_BEGIN).map((c) => c.body)).toEqual([{ ticket: 'TICKET-TWO' }]);
  });

  test('a wrong code says so and the step is asked again, with the same ticket', async ({ page }) => {
    let n = 0;
    const mock = new ApiMock().on(ENROLMENT, () => (++n === 1 ? refuse(401, 'That code is not right.', 'unauthorized') : ok({ step: 'enrol_factor', ticket: 'TICKET-TWO', allowedKinds: ['totp'] })))
      .on(ENROL_BEGIN, ok({ step: 'enrol_factor', ticket: 'TICKET-THREE', secret: 'JBSWY3DPEHPK3PXP', otpauthUri: 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP' }));
    await atTheFirstStep(page, mock, { step: 'enrolment_code', ticket: 'TICKET-ONE' });
    await page.getByTestId('platform-enrolment-code').fill('ABCD2345');
    await page.getByTestId('platform-enrolment-submit').click();
    await expect(page.getByTestId('platform-error')).toHaveText('That code is not right.');
    await expect(page.getByTestId('signin-enrolment-code')).toBeVisible();
    await expect(page.getByTestId('platform-enrolment-code')).toHaveValue('');
    await page.getByTestId('platform-enrolment-code').fill('WXYZ6789');
    await page.getByTestId('platform-enrolment-submit').click();
    await expect(page.getByTestId('signin-enrol')).toBeVisible();
    expect(mock.to(ENROLMENT).map((c) => c.body.ticket)).toEqual(['TICKET-ONE', 'TICKET-ONE']);
  });

  test('a code that is used up says to ask an administrator for a new one, and the step stays (no way to try again here)', async ({ page }) => {
    const words = 'That code has been used up. Ask an administrator for a new one.';
    const mock = new ApiMock().on(ENROLMENT, refuse(401, words, 'unauthorized'));
    await atTheFirstStep(page, mock, { step: 'enrolment_code', ticket: 'TICKET-ONE' });
    await page.getByTestId('platform-enrolment-code').fill('ABCD2345');
    await page.getByTestId('platform-enrolment-submit').click();
    await expect(page.getByTestId('platform-error')).toHaveText(words);
    await expect(page.getByTestId('signin-enrolment-code')).toBeVisible();
    await expect(page.getByTestId('platform-enrolment-code')).toBeDisabled();
    await expect(page.getByTestId('platform-enrolment-submit')).toBeDisabled();
    await expect(page.getByTestId('platform-start-over')).toBeVisible();
    expect(mock.to(ENROLMENT)).toHaveLength(1);
    // Starting again and signing in once more is asked the same step (the server goes on asking until an administrator gives a new code).
    await page.getByTestId('platform-start-over').click();
    await page.getByTestId('platform-email').fill('operator@mock.invalid');
    await page.getByTestId('platform-password').fill('Mock-Passw0rd-123!');
    await page.getByTestId('platform-submit').click();
    await expect(page.getByTestId('platform-enrolment-code')).toBeEnabled();
    await expect(page.getByTestId('platform-error')).toHaveCount(0);
  });

  test('a sign-in that has run out (401) or a lock (423) say the server\'s words: the first starts again, the second stays', async ({ page }) => {
    const dead = 'This sign-in has expired. Start again.';
    const locked = 'Too many failed attempts. Try again in a few minutes.';
    let n = 0;
    const mock = new ApiMock().on(ENROLMENT, () => (++n === 1 ? refuse(423, locked, 'locked') : refuse(401, dead, 'unauthorized')));
    await atTheFirstStep(page, mock, { step: 'enrolment_code', ticket: 'TICKET-ONE' });
    await page.getByTestId('platform-enrolment-code').fill('ABCD2345');
    await page.getByTestId('platform-enrolment-submit').click();
    await expect(page.getByTestId('platform-error')).toHaveText(locked);
    await expect(page.getByTestId('signin-enrolment-code')).toBeVisible();
    await page.getByTestId('platform-enrolment-code').fill('ABCD2345');
    await page.getByTestId('platform-enrolment-submit').click();
    await expect(page.getByTestId('platform-email')).toBeVisible();
    await expect(page.getByTestId('platform-error')).toHaveText(dead);
  });
});

test.describe('The e-mailed code as a second step', () => {
  test('it is offered only when the server lists it for this sign-in AND allows it', async ({ page }) => {
    const mock = new ApiMock();
    await atTheFirstStep(page, mock, SECOND_STEP);
    await expect(page.getByTestId('signin-second')).toBeVisible();
    await expect(page.getByTestId('platform-use-email')).toBeVisible();
    await expect(page.getByTestId('signin-second')).toContainText('Mock phone');
    await expect(page.getByTestId('signin-second')).not.toContainText('E-mailed code');   // no device to name
    await page.getByTestId('platform-start-over').click();

    mock.on(LOGIN, ok({ ...SECOND_STEP, allowedKinds: ['totp', 'recovery'] }));
    await page.getByTestId('platform-email').fill('operator@mock.invalid');
    await page.getByTestId('platform-password').fill('Mock-Passw0rd-123!');
    await page.getByTestId('platform-submit').click();
    await expect(page.getByTestId('signin-second')).toBeVisible();
    await expect(page.getByTestId('platform-use-email')).toHaveCount(0);                  // listed but not allowed
    await page.getByTestId('platform-start-over').click();

    mock.on(LOGIN, ok({ ...SECOND_STEP, factors: [{ kind: 'totp', label: 'Mock phone' }] }));
    await page.getByTestId('platform-email').fill('operator@mock.invalid');
    await page.getByTestId('platform-password').fill('Mock-Passw0rd-123!');
    await page.getByTestId('platform-submit').click();
    await expect(page.getByTestId('signin-second')).toBeVisible();
    await expect(page.getByTestId('platform-use-email')).toHaveCount(0);                  // allowed but not set up
  });

  test('choosing it asks the server for a code (the ticket is kept), says "A code is on its way.", waits to send again, and signs in with the six digits', async ({ page }) => {
    const mock = new ApiMock()
      .on(SECOND_BEGIN, () => ok({ emailHint: 'o***@m***.invalid', expiresAtUtc: inOneMinute(), resendAfterUtc: new Date(Date.now() + 4000).toISOString() }, 'A code is on its way.'))
      .on(SECOND_VERIFY, ok({ ...session(), step: 'signed_in' }));
    await atTheFirstStep(page, mock, SECOND_STEP);
    await page.getByTestId('platform-use-email').click();
    await expect(page.getByTestId('platform-email-sent')).toHaveText('A code is on its way.');
    await expect(page.getByTestId('signin-second')).toContainText('o***@m***.invalid');
    expect(mock.to(SECOND_BEGIN).map((c) => c.body)).toEqual([{ ticket: 'TICKET-SECOND', kind: 'email' }]);
    await expect(page.getByTestId('platform-email-resend')).toBeDisabled();
    await expect(page.getByTestId('platform-email-resend')).toBeEnabled({ timeout: 10_000 });   // from the moment the server named
    await page.getByTestId('platform-second-code').fill('123 456');
    await page.getByTestId('platform-second-submit').click();
    await expect(page).toHaveURL(/\/platform\/overview$/);
    expect(mock.to(SECOND_VERIFY).map((c) => c.body)).toEqual([{ ticket: 'TICKET-SECOND', kind: 'email', code: '123456' }]);
  });

  test('"Send again" before the minute is up shows the server\'s words as given, and the box for the code stays', async ({ page }) => {
    const wait = 'A code was sent a moment ago. Wait a minute before asking for another.';
    let n = 0;
    const mock = new ApiMock().on(SECOND_BEGIN, () => (++n === 1
      ? ok({ emailHint: 'o***@m***.invalid', expiresAtUtc: inOneMinute(), resendAfterUtc: new Date(Date.now() + 1000).toISOString() }, 'A code is on its way.')
      : refuse(400, wait, 'validation')));
    await atTheFirstStep(page, mock, SECOND_STEP);
    await page.getByTestId('platform-use-email').click();
    await expect(page.getByTestId('platform-email-resend')).toBeEnabled({ timeout: 10_000 });
    await page.getByTestId('platform-email-resend').click();
    await expect(page.getByTestId('platform-error')).toHaveText(wait);
    await expect(page.getByTestId('platform-second-code')).toBeVisible();
    await expect(page.getByTestId('platform-email-resend')).toBeDisabled();
    expect(mock.to(SECOND_BEGIN)).toHaveLength(2);
    expect(mock.to(SECOND_BEGIN).map((c) => c.body.ticket)).toEqual(['TICKET-SECOND', 'TICKET-SECOND']);
  });

  test('"That second step is not available." takes the person back to the app and the recovery code, with those words, and the e-mailed code is no longer offered', async ({ page }) => {
    const mock = new ApiMock().on(SECOND_BEGIN, refuse(400, 'That second step is not available.', 'validation', { kind: ['That second step is not available.'] }));
    await atTheFirstStep(page, mock, SECOND_STEP);
    await page.getByTestId('platform-use-email').click();
    await expect(page.getByTestId('platform-error')).toHaveText('That second step is not available.');
    await expect(page.getByTestId('platform-use-email')).toHaveCount(0);
    await expect(page.getByTestId('platform-use-recovery')).toBeVisible();
    await expect(page.getByTestId('signin-second')).toContainText('Open your authenticator app');
  });

  test('a lock (423), an address that is refused (403) and a ticket that has run out (401) each say the server\'s words: the first two stay, the third starts again', async ({ page }) => {
    const answers = [refuse(423, 'Too many failed attempts. Try again in a few minutes.', 'locked'), refuse(403, REFUSED_WORDS, 'address_not_allowed'), refuse(401, 'This sign-in has expired. Start again.', 'unauthorized')];
    let n = 0;
    const mock = new ApiMock().on(SECOND_BEGIN, () => answers[n++]!);
    await atTheFirstStep(page, mock, SECOND_STEP);
    await page.getByTestId('platform-use-email').click();
    await expect(page.getByTestId('platform-error')).toHaveText('Too many failed attempts. Try again in a few minutes.');
    await expect(page.getByTestId('signin-second')).toBeVisible();
    await page.getByTestId('platform-use-email').click();
    await expect(page.getByTestId('platform-error')).toHaveText(REFUSED_WORDS);
    await expect(page.getByTestId('signin-second')).toBeVisible();
    await page.getByTestId('platform-use-email').click();
    await expect(page.getByTestId('platform-email')).toBeVisible();
    await expect(page.getByTestId('platform-error')).toHaveText('This sign-in has expired. Start again.');
  });

  test('a wrong e-mailed code says so and stays on the e-mailed code, with the box emptied', async ({ page }) => {
    const mock = new ApiMock()
      .on(SECOND_BEGIN, ok({ emailHint: 'o***@m***.invalid', expiresAtUtc: inOneMinute(), resendAfterUtc: inOneMinute() }, 'A code is on its way.'))
      .on(SECOND_VERIFY, refuse(401, 'That code is not right.', 'unauthorized'));
    await atTheFirstStep(page, mock, SECOND_STEP);
    await page.getByTestId('platform-use-email').click();
    await page.getByTestId('platform-second-code').fill('000000');
    await page.getByTestId('platform-second-submit').click();
    await expect(page.getByTestId('platform-error')).toHaveText('That code is not right.');
    await expect(page.getByTestId('platform-second-code')).toHaveValue('');
    await expect(page.getByTestId('platform-email-resend')).toBeVisible();
    // The app and the recovery code are still on offer from here.
    await page.getByTestId('platform-use-app').click();
    await expect(page.getByTestId('signin-second')).toContainText('Open your authenticator app');
    await expect(page.getByTestId('platform-use-email')).toBeVisible();
  });

  test.describe('at the width of a phone (390 px)', () => {
    test.use({ viewport: { width: 390, height: 800 } });

    test('the set-up code step and the e-mailed code step do not scroll sideways', async ({ page }) => {
      const mock = new ApiMock().on(SECOND_BEGIN, ok({ emailHint: 'o***@m***.invalid', expiresAtUtc: inOneMinute(), resendAfterUtc: inOneMinute() }, 'A code is on its way.'));
      await atTheFirstStep(page, mock, { step: 'enrolment_code', ticket: 'TICKET-ONE' });
      await expect(page.getByTestId('signin-enrolment-code')).toBeVisible();
      await expectNoSidewaysScroll(page);
      await page.getByTestId('platform-start-over').click();
      mock.on(LOGIN, ok(SECOND_STEP));
      await page.getByTestId('platform-email').fill('operator@mock.invalid');
      await page.getByTestId('platform-password').fill('Mock-Passw0rd-123!');
      await page.getByTestId('platform-submit').click();
      await page.getByTestId('platform-use-email').click();
      await expect(page.getByTestId('platform-email-sent')).toBeVisible();
      await expectNoSidewaysScroll(page);
    });
  });
});

test.describe('A refusal because of the address the browser comes from (403 address_not_allowed)', () => {
  test('at the first step the server\'s words are shown, as they are, and nothing else happens', async ({ page }) => {
    const mock = new ApiMock().on(REFRESH, refuse(401, 'Sign in to continue.', 'unauthorized')).on(LOGIN, refuse(403, REFUSED_WORDS, 'address_not_allowed'));
    await mock.install(page);
    await page.goto('/platform/login');
    await page.getByTestId('platform-email').fill('operator@mock.invalid');
    await page.getByTestId('platform-password').fill('Mock-Passw0rd-123!');
    await page.getByTestId('platform-submit').click();
    await expect(page.getByTestId('platform-error')).toHaveText(REFUSED_WORDS);
    await expect(page).toHaveURL(/\/platform\/login$/);
    expect(mock.to(LOGIN)).toHaveLength(1);
  });

  test('a session that cannot be restored from this address sends the person to the sign-in with the server\'s words, and asks only once (no loop)', async ({ page }) => {
    const mock = new ApiMock().on(REFRESH, refuse(403, REFUSED_WORDS, 'address_not_allowed'));
    await mock.install(page);
    await page.goto('/platform/overview');
    await expect(page).toHaveURL(/\/platform\/login$/);
    await expect(page.getByTestId('platform-address-refused')).toHaveText(REFUSED_WORDS);
    await page.waitForTimeout(3000);
    expect(mock.to(REFRESH), 'the refusal made the page ask again').toHaveLength(1);
    await expect(page.getByTestId('platform-address-refused')).toHaveText(REFUSED_WORDS);
  });

  test('a call from a signed-in console that is refused for the address shows the words on its screen, does not ask for a new token, does not sign the person out and does not loop', async ({ page }) => {
    const mock = new ApiMock()
      .on(REFRESH, ok(session()))
      .on('GET /api/v1/platform/security', refuse(403, REFUSED_WORDS, 'address_not_allowed'));
    await mock.install(page);
    await page.goto('/platform/security');
    await expect(page.getByTestId('sec-error')).toHaveText(REFUSED_WORDS);
    await page.waitForTimeout(2500);
    await expect(page).toHaveURL(/\/platform\/security$/);
    expect(mock.to(REFRESH), 'the refusal was treated as an expired token').toHaveLength(1);       // the one that restored the session on opening
    expect(mock.to('GET /api/v1/platform/security').length, 'the call was repeated without end').toBeLessThanOrEqual(3);   // the shell reads it once and the screen once (plus a reload at most)
  });

  test('a renewal that the clock calls for and the server refuses for the address does not sign the person out, is not tried again by itself, and the console goes on working', async ({ page }) => {
    await page.clock.install();
    const runsOut = new Date(Date.now() + 2 * 60_000).toISOString();   // the session is renewed a minute before it runs out
    let renewals = 0;
    const mock = new ApiMock()
      .on(REFRESH, () => (renewals++ === 0 ? ok(session({ accessTokenExpiresAtUtc: runsOut })) : refuse(403, REFUSED_WORDS, 'address_not_allowed')))
      .on('GET /api/v1/platform/security', ok(securityDto()));
    await mock.install(page);
    await page.goto('/platform/security');
    await expect(page.getByTestId('sec-factors')).toBeVisible();
    await page.clock.fastForward('01:30');
    await expect.poll(() => mock.to(REFRESH).length, { message: 'the renewal was never asked for' }).toBe(2);
    await page.clock.fastForward('10:00');
    await page.waitForTimeout(1500);
    expect(mock.to(REFRESH), 'the refusal made the console ask again by itself').toHaveLength(2);
    // Still signed in: the session, and the rights that come with it, are the person's own; another screen opens and it is not the sign-in.
    await expect(page.getByTestId('operator-name')).toHaveText('Mock Operator');
    await expect(page.getByTestId('nav-audit')).toBeVisible();
    await page.getByTestId('nav-guide').click();
    await expect(page).toHaveURL(/\/platform\/guide$/);
    await expect(page.getByTestId('guide-title')).toBeVisible();
  });
});

test.describe('The step-up dialog', () => {
  test('never offers the e-mailed code, even if the server lists it', async ({ page }) => {
    let refused = 0;
    const mock = new ApiMock()
      .on(REFRESH, ok(session()))
      .on('GET /api/v1/platform/security', ok(securityDto()))
      .on('POST /api/v1/platform/security/totp/begin', () => (refused++ === 0
        ? refuse(403, 'Confirm it is you first.', 'step_up_required')
        : ok({ ticket: 'SETUP', secret: 'JBSWY3DPEHPK3PXP', otpauthUri: 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP' })))
      .on('POST /api/v1/platform/security/step-up/begin', ok({ kinds: ['totp', 'recovery', 'email', 'password'] }));
    await mock.install(page);
    await page.goto('/platform/security');
    await page.getByTestId('sec-add-totp').click();
    await expect(page.getByTestId('stepup-dialog')).toBeVisible();
    await expect(page.getByTestId('stepup-kind-totp')).toBeVisible();
    await expect(page.getByTestId('stepup-kind-recovery')).toBeVisible();
    await expect(page.getByTestId('stepup-kind-email')).toHaveCount(0);
  });
});
