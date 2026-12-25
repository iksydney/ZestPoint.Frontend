import { expect, test, Page } from '@playwright/test';
import { ApiMock, bare, expectNoSidewaysScroll, ok, refuse } from './console-mock-helpers';

/**
 * "Forgot your password?" for operators (operator security programme, batch C; backend architecture.md section 91): the sign-in's link, the page with one e-mail box, and what it says for each answer
 * the server can give. Against a MOCKED API (e2e/console-mock-helpers.ts). The server answers the same words whoever the address belongs to; the page must show those words only for a request the
 * server took, and say what it is for anything else.
 */
const WORDS = 'If that address belongs to an operator, a link is on its way.';
/** What a server of another wording would say: the page must show the server's sentence, not a sentence of its own that happens to match. */
const SERVER_WORDS = 'Thank you. If the address is known to us, the next step is in the mail.';
const FORGOT = 'POST /api/v1/platform/auth/forgot';
const REFRESH = 'POST /api/v1/platform/auth/refresh';

async function open(page: Page, mock: ApiMock, address = '/platform/forgot'): Promise<void> {
  mock.on(REFRESH, refuse(401, 'Sign in to continue.', 'unauthorized'));
  await mock.install(page);
  await page.goto(address);
}

test.describe('Forgot your password (operators)', () => {
  test('the sign-in offers "Forgot your password?" and it opens the page with one e-mail box', async ({ page }) => {
    const mock = new ApiMock();
    await open(page, mock, '/platform/login');
    await expect(page.getByTestId('platform-forgot')).toHaveText('Forgot your password?');
    await page.getByTestId('platform-forgot').click();
    await expect(page).toHaveURL(/\/platform\/forgot$/);
    await expect(page.getByTestId('forgot-email')).toBeVisible();
    await expect(page.getByTestId('forgot-form').locator('input')).toHaveCount(1);
    await expect(page.getByTestId('forgot-back')).toHaveAttribute('href', '/platform/login');
  });

  test('the address is sent as typed (trimmed) and the server\'s words are shown; the box is emptied and the page needs no session', async ({ page }) => {
    const mock = new ApiMock().on(FORGOT, ok({}, SERVER_WORDS));
    await open(page, mock);
    await page.getByTestId('forgot-email').fill('  someone@example.invalid ');
    await page.getByTestId('forgot-submit').click();
    await expect(page.getByTestId('forgot-confirmation')).toHaveText(SERVER_WORDS);
    await expect(page.getByTestId('forgot-form')).toHaveCount(0);
    expect(mock.to(FORGOT).map((c) => c.body)).toEqual([{ email: 'someone@example.invalid' }]);
    expect(mock.to(REFRESH), 'the page tried to restore a session').toHaveLength(0);
    await expect(page.getByTestId('forgot-done')).not.toContainText('someone@example.invalid');
  });

  test('an answer with no sentence of its own still says the same thing', async ({ page }) => {
    const mock = new ApiMock().on(FORGOT, ok({}, null));
    await open(page, mock);
    await page.getByTestId('forgot-email').fill('someone@example.invalid');
    await page.getByTestId('forgot-submit').click();
    await expect(page.getByTestId('forgot-confirmation')).toHaveText(WORDS);
  });

  test('the button waits for something to be typed', async ({ page }) => {
    const mock = new ApiMock();
    await open(page, mock);
    await expect(page.getByTestId('forgot-submit')).toBeDisabled();
    await page.getByTestId('forgot-email').fill('a@b.invalid');
    await expect(page.getByTestId('forgot-submit')).toBeEnabled();
  });

  test('too many requests (429), a refusal because of the address (403), no connection and a 400 are said as what they are and are never shown as "a link is on its way"', async ({ page }) => {
    const refusedWords = 'Sign-in from this address is not allowed.';
    const answers = [bare(429), refuse(403, refusedWords, 'address_not_allowed'), { abort: true }, refuse(400, 'Enter a valid e-mail address.', 'validation', { email: ['Enter a valid e-mail address.'] }), ok({}, WORDS)];
    let n = 0;
    const mock = new ApiMock().on(FORGOT, () => answers[n++]!);
    await open(page, mock);
    const send = async () => { await page.getByTestId('forgot-email').fill('someone@example.invalid'); await page.getByTestId('forgot-submit').click(); };
    await send();
    await expect(page.getByTestId('forgot-error')).toHaveText('Too many requests. Try again later.');
    await expect(page.getByTestId('forgot-confirmation')).toHaveCount(0);
    await send();
    await expect(page.getByTestId('forgot-error')).toHaveText(refusedWords);
    await expect(page.getByTestId('forgot-confirmation')).toHaveCount(0);
    await send();
    await expect(page.getByTestId('forgot-error')).toContainText('Cannot reach the server');
    await expect(page.getByTestId('forgot-confirmation')).toHaveCount(0);
    await send();
    await expect(page.getByTestId('forgot-error')).toHaveText('Enter a valid e-mail address.');
    await expect(page.getByTestId('forgot-confirmation')).toHaveCount(0);
    await send();
    await expect(page.getByTestId('forgot-confirmation')).toHaveText(WORDS);
    expect(mock.to(REFRESH)).toHaveLength(0);
  });

  test.describe('at the width of a phone (390 px)', () => {
    test.use({ viewport: { width: 390, height: 800 } });

    test('the page and its confirmation do not scroll sideways', async ({ page }) => {
      const mock = new ApiMock().on(FORGOT, ok({}, WORDS));
      await open(page, mock);
      await expectNoSidewaysScroll(page);
      await page.getByTestId('forgot-email').fill('someone@example.invalid');
      await page.getByTestId('forgot-submit').click();
      await expect(page.getByTestId('forgot-done')).toBeVisible();
      await expectNoSidewaysScroll(page);
    });
  });
});
