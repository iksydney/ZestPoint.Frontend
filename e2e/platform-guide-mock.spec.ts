import { expect, test, Page } from '@playwright/test';
import { SECURITY_CHAPTER } from '../src/app/features/platform/guide/platform-guide.content';
import { Block } from '../src/app/features/help/manual.types';
import { ApiMock, emailFactor, factor, ok, refuse, securityDto, session } from './console-mock-helpers';

/**
 * The operator guide's chapter "Signing in and your account" after batch C (operator security programme; backend architecture.md section 91): the new sections are on the page, the host settings an
 * Administrator needs are named in them, nothing says passkeys are built, and every name the chapter puts in bold for a box, a button, a note or a mark of the NEW screens is on that screen under that
 * name, so a rename on a screen that the guide did not follow fails here. Against a MOCKED API (e2e/console-mock-helpers.ts). The names of the screens the chapter described before batch C are held by
 * e2e/platform-security-guide.spec.ts (the real Relaxed stack).
 */
const REFRESH = 'POST /api/v1/platform/auth/refresh';
const SECURITY = 'GET /api/v1/platform/security';
const LIST = 'GET /api/v1/platform/operators';
const BASE = '/api/v1/platform/auth';
const LOGIN = `POST ${BASE}/login`;
const SECOND_BEGIN = `POST ${BASE}/second-factor/begin`;
const RESET_CALL = `POST ${BASE}/reset`;
const EMAIL_BEGIN = 'POST /api/v1/platform/security/email/begin';
const LEAD = { role: 'SupportLead', permissions: ['platform.tickets.view'] };
const NEW_SECTIONS = ['security-forgot', 'security-email-code', 'security-admin-reset', 'security-admin-host'];

function textOf(b: Block): string {
  switch (b.kind) {
    case 'p':
    case 'note': return b.text;
    case 'steps':
    case 'list': return b.items.join(' ');
    case 'table': return [b.caption ?? '', ...b.head, ...b.rows.flat()].join(' ');
    default: return '';
  }
}
const GUIDE_WORDS = SECURITY_CHAPTER.sections.map((s) => s.blocks.map(textOf).join(' ')).join(' ').replace(/\*\*/g, '').replace(/\s+/g, ' ');
const flat = (text: string | null): string => (text ?? '').replace(/\s+/g, ' ');

/** The names must be in the guide, in bold, and on the screen. */
async function namedOnTheScreen(page: Page, screen: string, names: readonly string[]): Promise<void> {
  for (const name of names) {
    expect(GUIDE_WORDS, `the guide names "${name}"`).toContain(name);
    await expect(page.locator('body'), `${screen} has "${name}"`).toContainText(name, { useInnerText: true });
  }
}

test.describe('The new sections of the chapter', () => {
  test('they are on the page, under their own entries in the contents, with the words of each block', async ({ page }) => {
    const mock = new ApiMock().on(REFRESH, ok(session())).on(SECURITY, ok(securityDto()));
    await mock.install(page);
    await page.goto('/platform/guide');
    await expect(page.getByTestId('guide-chapter-security')).toBeVisible();
    expect(SECURITY_CHAPTER.sections.map((s) => s.id)).toEqual(expect.arrayContaining(NEW_SECTIONS));
    for (const section of SECURITY_CHAPTER.sections) {
      await expect(page.getByTestId(`guide-toc-${section.id}`), `contents: ${section.id}`).toHaveText(section.title);
      const text = flat(await page.getByTestId(`guide-section-${section.id}`).textContent());
      for (const block of section.blocks) {
        const probe = (block.kind === 'p' || block.kind === 'note' ? block.text : block.kind === 'steps' || block.kind === 'list' ? block.items[0] : block.kind === 'table' ? (block.caption ?? block.head[0]) : '').replace(/\*\*/g, '').slice(0, 60);
        expect(text, `${section.id}: ${probe}`).toContain(probe);
      }
    }
    expect(mock.unexpected, 'a call nobody made an answer for').toEqual([]);
  });

  test('an Administrator finds the host settings by name, and the deploy order, in the chapter', async () => {
    for (const setting of ['Platform:AllowedIps', 'Platform:AllowedIpsReportOnly', 'Platform:RecoverOperatorEmail', 'Platform:RecoverOperatorTicket', 'App:BaseUrl']) {
      expect(GUIDE_WORDS, setting).toContain(setting);
    }
    const host = SECURITY_CHAPTER.sections.find((s) => s.id === 'security-admin-host')!;
    // Each setting is a row of the table of settings, under its own name (not only mentioned in passing).
    const table = host.blocks.find((b) => b.kind === 'table');
    const names = table && table.kind === 'table' ? table.rows.map((r) => r[0]).join(' ').replace(/\*\*/g, '') : '';
    for (const setting of ['Platform:AllowedIps', 'Platform:AllowedIpsReportOnly', 'Platform:RecoverOperatorEmail', 'Platform:RecoverOperatorTicket', 'App:BaseUrl']) {
      expect(names, `the table of settings has a row for ${setting}`).toContain(setting);
    }
    const steps = host.blocks.find((b) => b.kind === 'steps');
    expect(steps && steps.kind === 'steps' ? steps.items.length : 0, 'the deploy order is a list of steps').toBeGreaterThanOrEqual(4);
  });

  test('nothing says passkeys are built: they are named once, in the notes of what is not here yet', async ({ page }) => {
    const mock = new ApiMock().on(REFRESH, ok(session())).on(SECURITY, ok(securityDto()));
    await mock.install(page);
    await page.goto('/platform/guide');
    const all = flat(await page.getByTestId('guide-chapter-security').textContent());
    expect((all.match(/passkey/gi) ?? []).length, 'mentions of passkeys').toBe(1);
    await expect(page.getByTestId('guide-section-security-limits')).toContainText('Passkeys are not built yet');
    await expect(page.getByTestId('guide-section-security-limits').getByTestId('note-limit')).toHaveCount(4);
  });
});

test.describe('The names the new sections put in bold are on the screens', () => {
  test('the sign-in: the password step, the set-up code, the e-mailed code', async ({ page }) => {
    const mock = new ApiMock().on(REFRESH, refuse(401, 'Sign in to continue.', 'unauthorized'))
      .on(LOGIN, ok({ step: 'second_factor', ticket: 'TICKET-SECOND', factors: [{ kind: 'totp', label: 'Mock phone' }, { kind: 'email', label: 'E-mailed code', emailHint: 'o***@m***.invalid' }], allowedKinds: ['totp', 'recovery', 'email'] }))
      .on(SECOND_BEGIN, ok({ emailHint: 'o***@m***.invalid', expiresAtUtc: new Date(Date.now() + 10 * 60_000).toISOString(), resendAfterUtc: new Date(Date.now() + 60_000).toISOString() }, 'A code is on its way.'));
    await mock.install(page);
    await page.goto('/platform/login');
    await namedOnTheScreen(page, 'the password step', ['Forgot your password?']);
    await page.getByTestId('platform-email').fill('operator@mock.invalid');
    await page.getByTestId('platform-password').fill('Mock-Passw0rd-123!');
    await page.getByTestId('platform-submit').click();
    await expect(page.getByTestId('signin-second')).toBeVisible();
    await namedOnTheScreen(page, 'the second step', ['Your second step', 'Use a recovery code instead', 'Send a code to my e-mail instead']);
    await page.getByTestId('platform-use-email').click();
    await expect(page.getByTestId('platform-email-sent')).toBeVisible();
    await namedOnTheScreen(page, 'the e-mailed code step', ['Send again', 'Sign in']);

    const second = new ApiMock().on(REFRESH, refuse(401, 'Sign in to continue.', 'unauthorized')).on(LOGIN, ok({ step: 'enrolment_code', ticket: 'TICKET-ONE' }));
    const other = await page.context().newPage();
    await second.install(other);
    await other.goto('/platform/login');
    await other.getByTestId('platform-email').fill('operator@mock.invalid');
    await other.getByTestId('platform-password').fill('Mock-Passw0rd-123!');
    await other.getByTestId('platform-submit').click();
    await expect(other.getByTestId('signin-enrolment-code')).toBeVisible();
    await namedOnTheScreen(other, 'the set-up code step', ['Type the set-up code', 'Set-up code']);
  });

  test('forgetting a password: the page that asks and the page the link opens', async ({ page }) => {
    const mock = new ApiMock().on(REFRESH, refuse(401, 'Sign in to continue.', 'unauthorized')).on(`POST ${BASE}/forgot`, ok({}, 'If that address belongs to an operator, a link is on its way.'))
      .on(RESET_CALL, ok({}, 'Your password is changed. Sign in with it.'));
    await mock.install(page);
    await page.goto('/platform/forgot');
    await namedOnTheScreen(page, 'the page that asks for a link', ['Forgot your password?', 'Send me a link']);
    await page.goto('/platform/reset#t=MOCKTOKEN0123456789');
    await namedOnTheScreen(page, 'the page the link opens', ['Choose a new password', 'Save my new password']);
    await page.getByTestId('reset-password').fill('Mock-New-Passw0rd-1!');
    await page.getByTestId('reset-password2').fill('Mock-New-Passw0rd-1!');
    await page.getByTestId('reset-submit').click();
    await expect(page.getByTestId('reset-done')).toBeVisible();
    await namedOnTheScreen(page, 'the page after the password is changed', ['Your password is changed. Sign in with it.', 'Go to sign in']);
    await page.goto('/platform/reset');
    await namedOnTheScreen(page, 'the page for a link that cannot be used', ['This link cannot be used', 'Ask for a new link']);
  });

  test('the Security screen: the e-mailed code, the mark of a second step not in use, and the address list', async ({ page }) => {
    const mock = new ApiMock().on(REFRESH, ok(session(LEAD)))
      .on(SECURITY, ok(securityDto({ factors: [factor(), emailFactor({ effective: false, notInUseReason: 'no_authenticator' })], allowList: { mode: 'enforcing', yourAddress: '203.0.113.8', yourAddressAllowed: true, entries: 2 }, emailOffer: { offered: false, reason: 'already_set_up', message: 'You already have an e-mailed code set up.', emailHint: 'o***@m***.invalid' } })));
    await mock.install(page);
    await page.goto('/platform/security');
    await expect(page.getByTestId('sec-email')).toBeVisible();
    await namedOnTheScreen(page, 'the Security screen', ['E-mailed code', 'Not in use', 'Remove', 'Where operators can sign in from', 'Your address now is']);

    mock.on(SECURITY, ok(securityDto({ factors: [factor()] })))
      .on(EMAIL_BEGIN, ok({ ticket: 'SETUP-TICKET-MOCK-0001', emailHint: 'o***@m***.invalid', expiresAtUtc: new Date(Date.now() + 10 * 60_000).toISOString() }, 'A code is on its way.'));
    await page.reload();
    await expect(page.getByTestId('sec-add-email')).toBeVisible();
    await namedOnTheScreen(page, 'the Security screen', ['Set up an e-mailed code']);
    await page.getByTestId('sec-add-email').click();
    await expect(page.getByTestId('sec-email-sent')).toBeVisible();
    await namedOnTheScreen(page, 'the set-up box', ['The six digits from the e-mail', 'Confirm', 'Send a new code']);
  });

  test('the Operators screen: the choice of how they get in, the two buttons, the box that shows the code once, and the marks', async ({ page }) => {
    const ada = { id: 'op-1', displayName: 'Ada Agent', email: 'ada@mock.invalid', role: 'SupportAgent', isActive: true, lastLoginAtUtc: new Date().toISOString(), mustChangePassword: false, locked: false, waitingForFirstSignIn: false, factors: [factor({ label: 'ada phone' })], initialPasswordExpiresAtUtc: null, resetPending: true, factorsResetPending: false };
    const pw = { ...ada, id: 'op-2', displayName: 'Password Waiting', email: 'pw@mock.invalid', resetPending: false, mustChangePassword: true, factors: [], initialPasswordExpiresAtUtc: '2036-01-02T12:00:00.000Z' };
    const gone = { ...pw, id: 'op-3', displayName: 'Password Gone', email: 'gone@mock.invalid', initialPasswordExpiresAtUtc: '2020-01-02T12:00:00.000Z' };
    const code = { ...ada, id: 'op-4', displayName: 'Code Waiting', email: 'code@mock.invalid', resetPending: false, factorsResetPending: true, factors: [] };
    const me = { ...ada, id: '11111111-1111-1111-1111-111111111111', displayName: 'Mock Operator', email: 'operator@mock.invalid', role: 'Admin', resetPending: false };
    const mock = new ApiMock().on(REFRESH, ok(session())).on(SECURITY, ok(securityDto())).on(LIST, ok([me, ada, pw, gone, code]))
      .on('POST /api/v1/platform/operators/op-1/send-reset', ok({}, 'A link was e-mailed to the operator.'))
      .on('POST /api/v1/platform/operators/op-1/reset-factors', ok({ enrolmentCode: 'K7M2QX9R', expiresAtUtc: '2036-12-26T12:00:00.000Z', operator: { ...ada, factors: [], factorsResetPending: true } }));
    await mock.install(page);
    await page.goto('/platform/operators');
    await expect(page.getByTestId('op-table')).toBeVisible();
    await expect(page.getByTestId('op-operator@mock.invalid')).toBeVisible();
    await namedOnTheScreen(page, 'the Operators screen', ['Send reset link', 'Reset second step', 'Reset link waiting', 'Second step reset, waiting for the person', 'Handed-over password works until', 'Handed-over password has run out']);

    await page.getByTestId('op-new').click();
    await namedOnTheScreen(page, 'the Add operator box', ['How they get in', 'E-mail them a link to choose their own password', 'Type a password and give it to them in person']);
    await page.getByTestId('op-delivery-password').check();
    await namedOnTheScreen(page, 'the Add operator box with a typed password', ['Initial password']);
    await page.getByRole('button', { name: 'Cancel' }).click();

    await page.getByTestId('op-sendreset-ada@mock.invalid').click();
    await namedOnTheScreen(page, 'the question before a link is sent', ['Send the link']);
    await page.getByTestId('confirm-ok').click();

    await page.getByTestId('op-resetfactors-ada@mock.invalid').click();
    await namedOnTheScreen(page, 'the box that resets a second step', ['Why', 'Reset second step']);
    await page.getByTestId('op-reset-reason').fill('Lost the phone and the recovery codes.');
    await page.getByTestId('op-reset-submit').click();
    await expect(page.getByTestId('op-reset-result')).toBeVisible();
    await namedOnTheScreen(page, 'the box that shows the code', ['Copy the code', 'Done', 'Check you are speaking to the person before you read this code out.', 'Do not send it in a message or an e-mail next to the link.']);
  });

  test('the notes at the top of the console: the two new ones are in the guide in the words the console uses', async ({ page }) => {
    const mock = new ApiMock().on(REFRESH, ok(session()))
      .on(SECURITY, ok(securityDto({ emailDelivers: false, allowListReportOnly: true, allowList: { mode: 'report_only', yourAddress: '203.0.113.7', yourAddressAllowed: true, entries: 2 } })));
    await mock.install(page);
    await page.goto('/platform/guide');
    await expect(page.getByTestId('banner-allow-list-report-only')).toBeVisible();
    await expect(page.getByTestId('banner-email-not-delivering')).toBeVisible();
    await namedOnTheScreen(page, 'the notes', ['The list of addresses operators may sign in from only reports for now', 'This server cannot send e-mail now']);
  });
});
