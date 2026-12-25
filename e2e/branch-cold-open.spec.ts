import { Page, expect, test } from '@playwright/test';
import { Registered, newContext, registerViaUi } from './helpers';

/**
 * A screen that reads the branch the person is working at must show it when it is the first thing opened (FND-166, 2026-11-24).
 *
 * `BranchContextService` used to be filled only by a screen that asked for it (`load()`); the Staff screen did not, and its Add staff form opened with
 * no branch (it was patched alone). Which screens had the same fault depended on what else had happened to load the list first: the application
 * frame loads it for a person who may see the shift screen, so an owner or a cashier never met the fault, and a person whose role holds neither
 * did. The service now loads the list the first time anything reads the branch or the list, so no screen has to remember.
 *
 * This walks a real case: a role that holds the market run right and nothing else (no shift screen, nothing that loads the branches), opened on
 * Market runs as the first screen after the page is loaded. Before the fix it said "You are not assigned to a branch yet." to a person who is.
 */

async function ownerAtStaff(page: Page): Promise<Registered> {
  const who = await registerViaUi(page);
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
  return who;
}

async function pinSignIn(page: Page, slug: string, code: string, pin: string): Promise<void> {
  await page.goto('/login');
  await page.getByTestId('login-slug').fill(slug);
  await page.getByTestId('mode-pin').click();
  await page.getByTestId('login-code').fill(code);
  await page.getByTestId('login-pin').fill(pin);
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(/\/app\//);
}

test.describe('The branch is known on a cold open', () => {
  test('FND-166: Market runs, opened first by a person whose role has nothing that loads the branches, shows the branch they work at', async ({ page, browser }) => {
    test.slow();
    const who = await ownerAtStaff(page);

    await page.getByTestId('tab-roles').click();
    await page.getByTestId('new-role').click();
    await page.getByTestId('role-name').fill('Market buyer');
    await page.getByTestId('perm-purchasing.marketrun.record').check();
    await page.getByTestId('save-role').click();
    await expect(page.getByTestId('role-Market buyer')).toBeVisible();

    await page.goto('/app/staff');
    await page.getByTestId('add-staff').click();
    await page.getByTestId('new-name').fill('Mabel Buyer');
    await page.getByTestId('new-pin').fill('4826');
    await page.getByLabel('Market buyer', { exact: true }).check();
    await page.getByTestId('create-staff').click();
    const code = (await page.getByTestId('staff-added-code').innerText()).trim();
    await page.getByTestId('staff-added-done').click();

    const buyer = await newContext(browser);
    const b = buyer.page;
    await pinSignIn(b, who.slug, code, '4826');

    // A cold open: the page is loaded afresh at the screen, so nothing has had a reason to load the branch list before it.
    await b.goto('/app/purchasing/market-runs');
    await expect(b.getByTestId('market-runs')).toBeVisible();
    await expect(b.getByTestId('run-new')).toBeEnabled();                                     // a branch is known, so a run can be recorded
    await expect(b.getByText('You are not assigned to a branch yet.')).toHaveCount(0);
    await expect(b.getByTestId('runs-error')).toHaveCount(0);

    // A reload of the same screen is a cold open too.
    await b.reload();
    await expect(b.getByTestId('run-new')).toBeEnabled();
    await buyer.context.close();
  });
});
