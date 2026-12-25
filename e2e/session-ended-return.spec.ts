import { BrowserContext, Page, expect, test } from '@playwright/test';
import { registerViaUi, reloadRightsNow } from './helpers';

/**
 * The screen a person was on when their session ended is not given to the next person (FND-201, 2026-11-24).
 *
 * When a request is refused and the session cannot be renewed (the cookie is gone, or it is another person's: FND-193), the interceptor sends the tab to the sign-in page. It
 * used to put the screen the person was on in the address (`/login?returnUrl=/app/staff`), and the sign-in page then went there for WHOEVER signed in next: the next person was
 * told the first person's screen address (it is in the address bar) and was sent to it if their role allowed it. The screen is now kept in memory, for the person it belongs to
 * only: the same person who signs in again still comes back to where they were (as before), anyone else starts at the beginning, and the address carries nothing.
 *
 * The session is ended the way a lapsed one ends: the refresh cookie is removed, and the person's rights are read again, which the server refuses (the held answer of
 * `/api/v1/auth/me` is a 401) and whose renewal then fails for real.
 */

const COLLEAGUE = 'Tunde Bello';

/** A company with an owner (signed in on `page`) and a colleague with a PIN. Returns the company's address and the colleague's staff code. */
async function companyWithColleague(page: Page): Promise<{ slug: string; code: string }> {
  const who = await registerViaUi(page);
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
  await page.getByTestId('add-staff').click();
  await page.getByTestId('new-name').fill(COLLEAGUE);
  await page.getByTestId('new-pin').fill('4826');
  await page.getByTestId('new-role-cashier').check();
  await page.getByTestId('create-staff').click();
  const code = (await page.getByTestId('staff-added-code').innerText()).trim();
  await page.getByTestId('staff-added-done').click();
  return { slug: who.slug, code };
}

/** The person's session ends: no cookie to renew it with, and the next call that needs the token is refused. The page is left at the sign-in page. */
async function endTheSession(page: Page, context: BrowserContext): Promise<void> {
  await context.clearCookies();
  await reloadRightsNow(page);
  await expect(page.getByTestId('login-submit')).toBeVisible();
}

async function signInWithPin(page: Page, slug: string, code: string): Promise<void> {
  await page.getByTestId('login-slug').fill(slug);
  await page.getByTestId('mode-pin').click();
  await page.getByTestId('login-code').fill(code);
  await page.getByTestId('login-pin').fill('4826');
  await page.getByTestId('login-submit').click();
}

test.describe('The sign-in page after a session ended on its own', () => {
  test('FND-201: the next person is not told the last screen and is not sent to it; the same person who signs in again comes back to where they were', async ({ browser }) => {
    test.slow();
    const context = await browser.newContext();
    const page = await context.newPage();
    let refuseRights = false;
    await page.route('**/api/v1/auth/me', (route) => refuseRights
      ? route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'Your session has ended.' }) })
      : route.continue());
    const { slug, code } = await companyWithColleague(page);

    // The owner is on a screen anyone may open, and the session ends under them.
    await page.goto('/app/help/phone');
    await expect(page.getByTestId('help-title')).toBeVisible();
    refuseRights = true;
    await endTheSession(page, context);
    refuseRights = false;

    // The sign-in page says nothing of where the owner was.
    await expect(page).toHaveURL(/\/login$/);
    expect(page.url()).not.toContain('returnUrl');
    expect(page.url()).not.toContain('help');

    // A colleague signs in on it and starts at the beginning, not on the owner's screen.
    await signInWithPin(page, slug, code);
    await expect(page).toHaveURL(/\/app\/(dashboard|pos)/);
    await expect(page.getByTestId('user-name')).toHaveText(COLLEAGUE);
    expect(page.url()).not.toContain('help');

    // The colleague's own session ends on another screen, and the colleague signs in again: back to that screen, as before.
    await page.goto('/app/help/start');
    await expect(page.getByTestId('help-title')).toBeVisible();
    refuseRights = true;
    await endTheSession(page, context);
    refuseRights = false;
    await expect(page).toHaveURL(/\/login$/);
    await signInWithPin(page, slug, code);
    await expect(page).toHaveURL(/\/app\/help\/start$/);
    await expect(page.getByTestId('help-title')).toBeVisible();
    await context.close();
  });
});
