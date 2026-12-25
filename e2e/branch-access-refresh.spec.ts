import { Page, expect, test } from '@playwright/test';
import { newContext, openPos, registerViaUi, renewNow } from './helpers';

/**
 * A person whose branches are changed while they are signed in is offered the right branches without reloading the page (FND-159 item 5).
 *
 * Who works at which branch is the server's answer, brought to the browser when the person signs in and again every time their session is renewed (about every fourteen minutes).
 * The branch list and the picker were read once and kept, so a person switched from "every branch" to one branch went on being offered the others until they reloaded the page
 * (the server refused whatever they chose there, so nothing leaked; what they were shown was wrong), and a person given a branch did not see it. The list is now read again whenever a
 * renewal brings a different answer about which branches the person may use.
 *
 * Nothing is stubbed: the owner changes the person's branches on the Staff screen, and the person's page renews its session the way its timer does (`AuthService.refresh()`).
 */

async function ownerAtStaff(page: Page): Promise<{ slug: string }> {
  const who = await registerViaUi(page);
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
  return who;
}

/** Adds a person with a PIN who works at every branch. Returns the staff code. */
async function addEveryBranchCashier(page: Page, name: string): Promise<string> {
  await page.goto('/app/staff');
  await page.getByTestId('add-staff').click();
  await page.getByTestId('new-name').fill(name);
  await page.getByTestId('new-pin').fill('7391');
  await page.getByTestId('new-role-cashier').check();
  await page.getByTestId('new-all-branches').check();
  await page.getByTestId('create-staff').click();
  const code = (await page.getByTestId('staff-added-code').innerText()).trim();
  await page.getByTestId('staff-added-done').click();
  return code;
}

/** Adds a branch and keeps the named person at every branch in the window that follows. */
async function addBranchKeeping(page: Page, name: string, code: string, person: string): Promise<void> {
  await page.goto('/app/settings/branches');
  await page.getByTestId('add-branch').click();
  await page.getByTestId('branch-name').fill(name);
  await page.getByTestId('branch-code').fill(code);
  await page.getByTestId('save-branch').click();
  await page.getByTestId(`bp-keep-${person}`).check();
  await page.getByTestId('bp-keep-next').click();
  await page.getByTestId('bp-done').click();
  await expect(page.getByTestId('branch-people')).toHaveCount(0);
}

/** The owner changes a person's branches on the Staff screen: `every` for every branch, or the names of the branches to tick. */
async function setBranches(page: Page, staffCode: string, which: 'every' | readonly string[]): Promise<void> {
  await page.goto('/app/staff');
  await page.getByTestId(`manage-${staffCode}`).click();
  const every = page.getByTestId('edit-all-branches');
  await expect(every).toBeVisible();
  if (which === 'every') { if (!(await every.isChecked())) await every.check(); }
  else {
    if (await every.isChecked()) await every.uncheck();
    for (const name of which) await page.getByRole('checkbox', { name, exact: true }).check();
  }
  await page.getByTestId('save-staff').click();
  await expect(page.getByText('Changes saved.')).toBeVisible();
}

test.describe('Branches that change while a person is signed in', () => {
  test('FND-159(5): switched to one branch, the person is offered only that one once their session renews, and offered a branch they are given, with no reload', async ({ page, browser }) => {
    test.setTimeout(300_000);
    const who = await ownerAtStaff(page);
    const code = await addEveryBranchCashier(page, 'Tunde Bello');
    await addBranchKeeping(page, 'Lekki', 'LEK', 'Tunde Bello');

    // Tunde, who works at every branch, is on the till and is offered both branches.
    const side = await newContext(browser);
    const t = side.page;
    await t.goto('/login');
    await t.getByTestId('login-slug').fill(who.slug);
    await t.getByTestId('mode-pin').click();
    await t.getByTestId('login-code').fill(code);
    await t.getByTestId('login-pin').fill('7391');
    await t.getByTestId('login-submit').click();
    await expect(t).toHaveURL(/\/app\/dashboard$/);
    await openPos(t);
    await expect(t.getByTestId('branch-picker')).toBeVisible();
    await t.evaluate(() => { (window as unknown as { __notReloaded: boolean }).__notReloaded = true; });

    // The owner switches him to the Main branch only. His page does not know until the session renews (nothing is pushed to it).
    await setBranches(page, code, ['Main branch']);
    expect(await renewNow(t)).toBe(true);
    await expect(t.getByTestId('branch-name')).toHaveText('Main branch');                     // one branch left: no picker, the branch is named
    await expect(t.getByTestId('branch-picker')).toHaveCount(0);

    // The owner gives him Lekki as well: after the next renewal the picker is back, with both.
    await setBranches(page, code, ['Main branch', 'Lekki']);
    expect(await renewNow(t)).toBe(true);
    await expect(t.getByTestId('branch-picker')).toBeVisible();
    expect(await t.evaluate(() => (window as unknown as { __notReloaded?: boolean }).__notReloaded), 'the page was reloaded').toBe(true);
    await side.context.close();
  });
});
