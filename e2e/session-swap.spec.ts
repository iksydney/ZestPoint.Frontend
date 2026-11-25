import { BrowserContext, Page, expect, test } from '@playwright/test';
import { PASSWORD, Registered, registerViaUi, signInViaUi } from './helpers';

/**
 * A tab whose session is renewed with ANOTHER person's cookie (FND-193, owner's decision of 2026-11-24).
 *
 * The refresh token is a cookie shared by every tab of the browser. When person B signs in in one tab, the next time another tab (person A's) renews
 * its session it trades B's cookie for B's session. That tab used to carry on as B with no sign-out and no reload: A's screens (a list on the Staff
 * screen, a dialog on a bill) were still open and showed A's data while every call from them was B's. Now a renewal that comes back for a different
 * person ends THIS tab's session (it is cleared, not logged out on the server: that would end B's session too) and sends the tab to the sign-in page,
 * and the stores are emptied as for any sign-out. A renewal for the same person is as silent as it always was.
 *
 * The renewal is made the way the page's own timer makes it: `AuthService.refresh()` is called on the page (Angular's development-mode debug API reaches
 * the service behind the application frame, as `session-scope.spec.ts` reaches the bell's store; the e2e build is not optimised). A fake clock moved past
 * the token's life was tried first and does not do: the clock of a browser context is shared by its tabs, so B's tab renewed at the same moment, and two
 * tabs renewing at once with one cookie is a race on the server that signs one of them out for a reason of its own. The shared cookie is the real
 * thing: two tabs of one browser context. (A tab that is opened while a cookie exists is taken into the application as that person, so B's sign-in page is
 * opened first, while the browser holds no cookie, and submitted after A is in.)
 */

const COLLEAGUE = 'Tunde Bello';

/** A company with an owner and a colleague with a PIN. The browser is left with no cookie, as if nobody had signed in. */
async function companyWithColleague(context: BrowserContext): Promise<{ who: Registered; code: string }> {
  const page = await context.newPage();
  const who = await registerViaUi(page);
  await page.getByTestId('save-continue').click();
  await page.getByTestId('go-staff').click();
  await expect(page).toHaveURL(/\/app\/staff$/);
  await page.getByTestId('add-staff').click();
  await page.getByTestId('new-name').fill(COLLEAGUE);
  await page.getByTestId('new-pin').fill('4826');
  await page.getByTestId('new-role-cashier').check();
  await page.getByTestId('create-staff').click();
  const code = (await page.getByTestId('staff-added-code').innerText()).trim();
  await page.getByTestId('staff-added-done').click();
  await page.close();
  await context.clearCookies();
  return { who, code };
}

/** A sign-in page, filled in and waiting: opened while the browser holds no cookie, so it shows the form. */
async function signInPageReady(context: BrowserContext, fill: (page: Page) => Promise<void>): Promise<Page> {
  const page = await context.newPage();
  await page.goto('/login');
  await fill(page);
  return page;
}

/** The owner's tab, on the Staff screen with the colleagues listed (the owner's own data). */
async function ownersTab(context: BrowserContext, who: Registered): Promise<Page> {
  const tab = await context.newPage();
  await signInViaUi(tab, who);
  await expect(tab).toHaveURL(/\/app\//);
  await tab.goto('/app/staff');
  await expect(tab.getByTestId('user-name')).toHaveText('Ada Obi');
  await expect(tab.locator('main')).toContainText(COLLEAGUE);
  return tab;
}

/** The page renews its session now, as its timer does when the access token is nearly out (the answer of the server is returned: true = the session was renewed). */
async function renewNow(page: Page): Promise<boolean> {
  return page.evaluate(async () => {
    const ng = (window as unknown as { ng?: { getComponent(el: Element): { auth?: { refresh(): Promise<boolean> } } | null } }).ng;
    const shell = document.querySelector('zp-app-shell');
    const auth = shell && ng ? ng.getComponent(shell)?.auth : undefined;
    if (!auth) throw new Error('The application frame is not on screen, or the debug API is not there.');
    return auth.refresh();
  });
}

test.describe('A renewed session that belongs to someone else', () => {
  test('FND-193: person A\'s tab, renewed with person B\'s cookie, is signed out and sent to sign in, and shows none of A\'s data; B is not signed out', async ({ browser }) => {
    test.slow();
    const context = await browser.newContext();
    const { who, code } = await companyWithColleague(context);

    const b = await signInPageReady(context, async (p) => {
      await p.getByTestId('login-slug').fill(who.slug);
      await p.getByTestId('mode-pin').click();
      await p.getByTestId('login-code').fill(code);
      await p.getByTestId('login-pin').fill('4826');
    });
    const a = await ownersTab(context, who);

    // B signs in in the tab that was waiting: the shared cookie is B's now.
    await b.getByTestId('login-submit').click();
    await expect(b).toHaveURL(/\/app\//);
    await expect(b.getByTestId('user-name')).toHaveText(COLLEAGUE);

    // A's tab renews its session. The server gives it a session, B's, and the tab does not take it.
    const renewed = await renewNow(a);
    expect(renewed, 'the renewal reports that it did not renew this tab').toBe(false);

    // The tab is at the sign-in page and nothing of A's, or of B's, is on it.
    await expect(a).toHaveURL(/\/login/);
    await expect(a.getByTestId('login-submit')).toBeVisible();
    await expect(a.getByText('Ada Obi')).toHaveCount(0);
    await expect(a.getByText(COLLEAGUE)).toHaveCount(0);
    await expect(a.getByTestId('user-name')).toHaveCount(0);

    // B's own session is untouched (it was cleared in A's tab, not logged out on the server): a reload of B's tab is still B.
    await b.reload();
    await expect(b.getByTestId('user-name')).toHaveText(COLLEAGUE);
    await context.close();
  });

  test('FND-193: a renewal for the same person is silent: the tab stays signed in, on the same screen', async ({ browser }) => {
    test.slow();
    const context = await browser.newContext();
    const { who } = await companyWithColleague(context);

    const other = await signInPageReady(context, async (p) => {
      await p.getByTestId('login-slug').fill(who.slug);
      await p.getByTestId('login-email').fill(who.email);
      await p.getByTestId('login-password').fill(PASSWORD);
    });
    const a = await ownersTab(context, who);

    // The owner signs in again in the other tab: the cookie is replaced, but it is still the owner's.
    await other.getByTestId('login-submit').click();
    await expect(other).toHaveURL(/\/app\//);

    expect(await renewNow(a), 'the renewal renewed this tab').toBe(true);
    await expect(a).toHaveURL(/\/app\/staff$/);
    await expect(a.getByTestId('user-name')).toHaveText('Ada Obi');
    await expect(a.locator('main')).toContainText(COLLEAGUE);

    // And the renewed session works: another screen opens and its data comes.
    await a.getByTestId('main-nav').getByRole('link', { name: 'Dashboard' }).click();
    await expect(a).toHaveURL(/\/app\/dashboard$/);
    await expect(a.getByTestId('user-name')).toHaveText('Ada Obi');
    await context.close();
  });
});
