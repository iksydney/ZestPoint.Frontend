import { expect, test, Page } from '@playwright/test';
import { ApiMock, bare, expectNoSidewaysScroll, ok, refuse, watchConsole, whereIs } from './console-mock-helpers';

/**
 * The page the operator's e-mailed link opens: `/platform/reset#t=<token>` (operator security programme, batch C; backend architecture.md section 91). Against a MOCKED API (see
 * e2e/console-mock-helpers.ts): what the page does with the token, what it sends, and what it says for each answer the server can give. The real server's answers to the same calls are held by the
 * Strict-stack specs; here the point is what the SCREEN keeps and shows.
 */
const TOKEN = 'MOCKRESETTOKEN_abcdefghijklmnopqrstuvwxyz0123456789';
const PASSWORD = 'Mock-New-Passw0rd-1!';
const OTHER = 'Another-Passw0rd-22!';
const DEAD = 'This link has expired or was already used. Ask for a new one.';
const RESET = 'POST /api/v1/platform/auth/reset';
const REFRESH = 'POST /api/v1/platform/auth/refresh';

async function open(page: Page, mock: ApiMock, address = `/platform/reset#t=${TOKEN}`): Promise<void> {
  mock.on(REFRESH, refuse(401, 'Sign in to continue.', 'unauthorized'));
  await mock.install(page);
  await page.goto(address);
}

async function typeBoth(page: Page, password: string): Promise<void> {
  await page.getByTestId('reset-password').fill(password);
  await page.getByTestId('reset-password2').fill(password);
}

test.describe('The reset page (the link in the e-mail)', () => {
  test('the token leaves the address at once and is kept nowhere: not in the address, the history, storage, the page or the console', async ({ page }) => {
    const mock = new ApiMock();
    const consoleLines = watchConsole(page);
    await open(page, mock);
    await expect(page.getByTestId('reset-form')).toBeVisible();
    expect(page.url(), 'the address still carries the fragment').not.toContain('#');
    expect(await page.evaluate(() => location.hash)).toBe('');
    expect(await whereIs(page, [TOKEN], consoleLines)).toEqual([]);
    // The history entry itself was rewritten (not a new one added): coming back to it has no token, so the page says the link is no good.
    await page.reload();
    await expect(page.getByTestId('reset-dead-text')).toHaveText(DEAD);
    expect(mock.to(RESET), 'a reset was sent without a token').toHaveLength(0);
  });

  test('a new password sent with the token changes it and signs nobody in; the password is emptied from the page the moment it is sent', async ({ page }) => {
    const mock = new ApiMock().on(RESET, { ...ok({}, 'Password changed. Sign in with it.'), delayMs: 1500 });
    const consoleLines = watchConsole(page);
    await open(page, mock);
    await typeBoth(page, PASSWORD);
    await page.getByTestId('reset-submit').click();
    // While the call is on its way the boxes are already empty.
    await expect(page.getByTestId('reset-password')).toHaveValue('');
    await expect(page.getByTestId('reset-password2')).toHaveValue('');
    await expect(page.getByTestId('reset-done-text')).toHaveText('Your password is changed. Sign in with it.');
    const sent = mock.to(RESET);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).toEqual({ token: TOKEN, newPassword: PASSWORD });
    expect(sent[0]!.path, 'the token travelled in the address of the call').not.toContain(TOKEN);
    expect(mock.to('POST /api/v1/platform/auth/login'), 'the reset signed somebody in').toHaveLength(0);
    expect(await whereIs(page, [TOKEN, PASSWORD], consoleLines)).toEqual([]);
    await expect(page.getByTestId('reset-sign-in')).toHaveAttribute('href', '/platform/login');
    await page.getByTestId('reset-sign-in').click();
    await expect(page).toHaveURL(/\/platform\/login$/);
    await expect(page.getByTestId('platform-email')).toBeVisible();
    expect(mock.unexpected, 'a call nobody made an answer for').toEqual([]);
  });

  test('a password the server does not accept (400) says why, keeps the form, and the second try still carries the same token', async ({ page }) => {
    const reason = 'That password is too common. Choose another.';
    let n = 0;
    const mock = new ApiMock().on(RESET, () => (++n === 1 ? refuse(400, reason, 'validation', { newPassword: [reason] }) : ok({}, 'Password changed. Sign in with it.')));
    await open(page, mock);
    await typeBoth(page, PASSWORD);
    await page.getByTestId('reset-submit').click();
    await expect(page.getByTestId('reset-error')).toHaveText(reason);
    await expect(page.getByTestId('reset-form')).toBeVisible();
    await expect(page.getByTestId('reset-password')).toHaveValue('');
    await typeBoth(page, OTHER);
    await page.getByTestId('reset-submit').click();
    await expect(page.getByTestId('reset-done-text')).toBeVisible();
    const sent = mock.to(RESET);
    expect(sent.map((c) => c.body)).toEqual([{ token: TOKEN, newPassword: PASSWORD }, { token: TOKEN, newPassword: OTHER }]);
  });

  test('a link that has expired or was used (401) shows the server\'s words and the way to ask for a new one; the form is gone', async ({ page }) => {
    const mock = new ApiMock().on(RESET, refuse(401, DEAD, 'unauthorized'));
    await open(page, mock);
    await typeBoth(page, PASSWORD);
    await page.getByTestId('reset-submit').click();
    await expect(page.getByTestId('reset-dead-text')).toHaveText(DEAD);
    await expect(page.getByTestId('reset-form')).toHaveCount(0);
    await expect(page.getByTestId('reset-ask-again')).toHaveAttribute('href', '/platform/forgot');
    await page.getByTestId('reset-ask-again').click();
    await expect(page).toHaveURL(/\/platform\/forgot$/);
    await expect(page.getByTestId('forgot-form')).toBeVisible();
  });

  for (const address of ['/platform/reset', '/platform/reset#t=', '/platform/reset#other=1']) {
    test(`an address with no token (${address}) is a dead link: the same words, a way to ask for a new one, and nothing is sent`, async ({ page }) => {
      const mock = new ApiMock();
      await open(page, mock, address);
      await expect(page.getByTestId('reset-dead-text')).toHaveText(DEAD);
      await expect(page.getByTestId('reset-form')).toHaveCount(0);
      await expect(page.getByTestId('reset-ask-again')).toBeVisible();
      expect(mock.to(RESET)).toHaveLength(0);
    });
  }

  test('the page is not behind the console\'s sign-in: it stays where it is for a visitor with no session and asks nothing of the server until the form is sent', async ({ page }) => {
    const mock = new ApiMock();
    await open(page, mock);
    await expect(page.getByTestId('reset-form')).toBeVisible();
    await expect(page).toHaveURL(/\/platform\/reset$/);
    expect(mock.calls.map((c) => `${c.method} ${c.path}`).filter((c) => c.includes('/api/v1/platform/'))).toEqual([]);
  });

  test('a refusal because of the address (403), too many tries (429) or no connection keep the form and the link, and say what they are', async ({ page }) => {
    const refusedWords = 'Sign-in from this address is not allowed.';
    const answers = [refuse(403, refusedWords, 'address_not_allowed'), bare(429), { abort: true }, ok({}, 'Password changed. Sign in with it.')];
    let n = 0;
    const mock = new ApiMock().on(RESET, () => answers[n++]!);
    await open(page, mock);
    await typeBoth(page, PASSWORD);
    await page.getByTestId('reset-submit').click();
    await expect(page.getByTestId('reset-error')).toHaveText(refusedWords);
    await typeBoth(page, PASSWORD);
    await page.getByTestId('reset-submit').click();
    await expect(page.getByTestId('reset-error')).toContainText('Too many');
    await typeBoth(page, PASSWORD);
    await page.getByTestId('reset-submit').click();
    await expect(page.getByTestId('reset-error')).toContainText('Cannot reach the server');
    await typeBoth(page, PASSWORD);
    await page.getByTestId('reset-submit').click();
    await expect(page.getByTestId('reset-done-text')).toBeVisible();
    expect(mock.to(RESET).map((c) => c.body.token)).toEqual([TOKEN, TOKEN, TOKEN, TOKEN]);
    expect(mock.to(REFRESH), 'a refused address made the page try to restore a session').toHaveLength(0);
  });

  test('the submit button waits for twelve characters, said twice the same', async ({ page }) => {
    const mock = new ApiMock();
    await open(page, mock);
    await page.getByTestId('reset-password').fill('short');
    await expect(page.getByTestId('reset-submit')).toBeDisabled();
    await expect(page.getByTestId('reset-hint')).toContainText('5 of at least 12');
    await page.getByTestId('reset-password').fill(PASSWORD);
    await page.getByTestId('reset-password2').fill('Different-Passw0rd-1!');
    await expect(page.getByTestId('reset-submit')).toBeDisabled();
    await expect(page.getByTestId('reset-hint')).toContainText('not the same');
    await page.getByTestId('reset-password2').fill(PASSWORD);
    await expect(page.getByTestId('reset-submit')).toBeEnabled();
  });

  test.describe('at the width of a phone (390 px)', () => {
    test.use({ viewport: { width: 390, height: 800 } });

    test('the form, the confirmation and the dead link do not scroll sideways', async ({ page }) => {
      const mock = new ApiMock().on(RESET, ok({}, 'Password changed. Sign in with it.'));
      await open(page, mock);
      await expect(page.getByTestId('reset-form')).toBeVisible();
      await expectNoSidewaysScroll(page);
      await typeBoth(page, PASSWORD);
      await page.getByTestId('reset-submit').click();
      await expect(page.getByTestId('reset-done')).toBeVisible();
      await expectNoSidewaysScroll(page);
      await page.goto('/platform/reset');
      await expect(page.getByTestId('reset-dead')).toBeVisible();
      await expectNoSidewaysScroll(page);
    });
  });
});
