import { Page, expect, test } from '@playwright/test';
import { PASSWORD, Registered, choose, newContext, registerViaUi, startShiftWhenAsked } from './helpers';

/**
 * Whatever the application keeps for the person who is signed in belongs to that person. The page is never reloaded when somebody signs out and
 * somebody else signs in (found by reading the code, FND-176 and FND-188, 2026-11-24): the services that live for the whole page kept the last
 * person's branch list and choice, notices, till catalogue and waiting changes, and showed them to the next person until something read them again.
 * `SessionScope` (core/services/session-scope.service.ts) now empties every one of them the moment the signed-in person changes.
 *
 * Each test holds the answers the next person's screens are waiting for (a request is paused until released), so what is on screen while nothing
 * has come back yet can be looked at: that is where the last person's data used to show. The page carries a marker, so a reload would be noticed.
 *
 *  - another COMPANY signs in on the same tab: the bell, the branch list on the shift box, the till's catalogue and bill list, and the count of
 *    changes waiting to sync, none of the last company's; and the last company's waiting changes are still on the device when it signs back in;
 *  - another PERSON of the SAME company signs in: the branch list is the person's own (a colleague who works at one branch is not offered two),
 *    the remembered branch is the person's own, and the bell is the person's own;
 *  - a colleague takes over a locked screen: the last person's bell is empty at once, before the page starts again for the colleague.
 */

const unread = async (page: Page): Promise<number> => Number((await page.getByTestId('notices-bell').getAttribute('data-count')) ?? '0');

/** Pauses every request matching `url` until the returned function is called. */
async function hold(page: Page, url: string | RegExp): Promise<() => void> {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route(url, async (route) => { await gate; await route.continue(); });
  return release;
}

async function ownerAtStaff(page: Page): Promise<Registered> {
  const who = await registerViaUi(page);
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
  return who;
}

async function addItem(page: Page, name: string, price: string): Promise<void> {
  await page.goto('/app/inventory');
  await page.getByTestId('new-item').click();
  await page.getByTestId('item-name').fill(name);
  await page.getByTestId('item-price').fill(price);
  await page.getByTestId('item-save').click();
  await expect(page.getByTestId(`item-${name}`)).toBeVisible();
}

/** Adds a person with a PIN who works at the branch the owner is at (or at every branch). Returns the staff code. */
async function addPinStaff(page: Page, name: string, everyBranch: boolean, pin: string): Promise<string> {
  await page.goto('/app/staff');
  await page.getByTestId('add-staff').click();
  await page.getByTestId('new-name').fill(name);
  await page.getByTestId('new-pin').fill(pin);
  await page.getByTestId('new-role-cashier').check();
  if (everyBranch) await page.getByTestId('new-all-branches').check();
  await page.getByTestId('create-staff').click();
  const code = (await page.getByTestId('staff-added-code').innerText()).trim();
  await page.getByTestId('staff-added-done').click();
  return code;
}

/** Adds a branch; the "Who works at ...?" window that opens is answered by keeping the people named (they stay at every branch) and finishing. */
async function addBranch(page: Page, name: string, code: string, keepAtEveryBranch: string[] = []): Promise<void> {
  await page.goto('/app/settings/branches');
  await page.getByTestId('add-branch').click();
  await page.getByTestId('branch-name').fill(name);
  await page.getByTestId('branch-code').fill(code);
  await page.getByTestId('save-branch').click();
  if (keepAtEveryBranch.length > 0) {
    for (const person of keepAtEveryBranch) await page.getByTestId(`bp-keep-${person}`).check();
    await page.getByTestId('bp-keep-next').click();
  }
  await page.getByTestId('bp-done').click();
  await expect(page.getByTestId('branch-people')).toHaveCount(0);
}

/** Sends two test messages to the signed-in person, so the bell has something to show. Returns how many are unread. */
async function twoNotices(page: Page): Promise<number> {
  await page.goto('/app/dashboard');
  await expect(page.getByTestId('notices-bell')).toBeVisible();
  const before = await unread(page);
  await page.locator('[data-nav="setup.admin"]').click();
  await page.locator('[data-testid="hub-list"] [data-nav="messages"]').click();
  await page.getByTestId('msg-test-InApp').click();
  await expect(page.getByTestId('msg-test-result')).toContainText('The test went');
  await expect.poll(() => unread(page)).toBe(before + 1);
  await page.getByTestId('msg-test-InApp').click();
  await expect.poll(() => unread(page)).toBe(before + 2);
  return before + 2;
}

async function signOut(page: Page): Promise<void> {
  await page.getByTestId('sign-out').click();
  await expect(page).toHaveURL(/\/login$/);   // an in-app navigation: the page is not loaded again
}

async function signInWithPassword(page: Page, who: Registered): Promise<void> {
  await page.getByTestId('login-slug').fill(who.slug);
  await page.getByTestId('login-email').fill(who.email);
  await page.getByTestId('login-password').fill(PASSWORD);
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(/\/app\//);
  await expect(page.getByTestId('user-name')).toBeVisible();
}

async function signInWithPin(page: Page, slug: string, code: string, pin: string): Promise<void> {
  await page.getByTestId('login-slug').fill(slug);
  await page.getByTestId('mode-pin').click();
  await page.getByTestId('login-code').fill(code);
  await page.getByTestId('login-pin').fill(pin);
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(/\/app\//);
  await expect(page.getByTestId('user-name')).toBeVisible();
}

async function markPage(page: Page): Promise<void> {
  await page.evaluate(() => { (window as unknown as { __notReloaded: boolean }).__notReloaded = true; });
}

async function notReloaded(page: Page): Promise<boolean> {
  return page.evaluate(() => (window as unknown as { __notReloaded?: boolean }).__notReloaded === true);
}

const NOTICE_TITLE = 'Test message from ZestPoint';

test.describe('What the application holds belongs to whoever is signed in', () => {
  test('another company signing in on the same tab sees none of the last company\'s bell, branches, till or waiting changes, and the last company\'s waiting changes are still there when it returns', async ({ page, browser }) => {
    test.slow();

    // Company B exists already (made in another browser), with an item of its own.
    const other = await newContext(browser);
    const companyB = await ownerAtStaff(other.page);
    await addItem(other.page, 'Bravo Cola', '500');
    await other.context.close();

    // Company A, in this tab: an item, a second branch, two unread notices, a running shift, and a bill whose changes cannot be sent (the sync call is refused).
    const companyA = await ownerAtStaff(page);
    await addItem(page, 'Alpha Soda', '1000');
    await addBranch(page, 'Lekki', 'LEK');
    const aNotices = await twoNotices(page);
    await page.goto('/app/pos');
    await startShiftWhenAsked(page);
    await expect(page.getByTestId('bill-list')).toBeVisible();
    await page.route('**/api/v1/sync', (route) => route.abort());
    await page.getByTestId('new-bill').click();
    await page.getByTestId('nb-label').fill('Alpha tab');
    await page.getByTestId('nb-create').click();
    await expect(page.getByTestId('current-bill')).toContainText('Alpha tab');
    await page.getByTestId('product-Alpha Soda').click();
    await expect(page.getByTestId('line-Alpha Soda')).toBeVisible();
    await expect(page.getByTestId('sync-pending')).toBeVisible();                      // changes waiting on this device
    await expect(page.getByTestId('bill-Alpha tab')).toBeVisible();
    await expect.poll(() => unread(page)).toBe(aNotices);

    // A signs out; the answers B's screens will wait for are held, then B signs in on the very same page.
    await markPage(page);
    await signOut(page);
    const releaseNotices = await hold(page, '**/api/v1/notifications/summary');
    const releaseBranches = await hold(page, '**/api/v1/branches');
    const releaseCatalogue = await hold(page, /\/api\/v1\/catalog\/products(\?|$)/);
    await signInWithPassword(page, companyB);

    // The bell: nothing of A's while B's notices have not come. (The checks that say "nothing of the last person's" are soft, so one run lists every store that failed.)
    await expect.soft(page.getByTestId('notices-bell'), 'the bell count').toHaveAttribute('data-count', '0');
    await page.getByTestId('notices-bell').click();
    await expect(page.getByTestId('notices-panel')).toBeVisible();
    await expect.soft(page.getByTestId('notices-empty'), 'the bell list').toBeVisible();
    await expect.soft(page.getByTestId('notices-panel'), 'the bell list').not.toContainText(NOTICE_TITLE);
    await page.keyboard.press('Escape');

    // The Point of Sale, while B's branch list has not come: the shift box is checking, and A's two branches are not on offer.
    await page.getByTestId('main-nav').getByRole('link', { name: 'Point of Sale' }).click();
    await expect(page.getByTestId('shift-gate')).toHaveAttribute('data-state', 'checking');
    await expect.soft(page.getByTestId('branch-picker'), 'the previous company branch list').toHaveCount(0);
    await expect.soft(page.getByTestId('branch-name'), 'the previous company branch').toHaveCount(0);
    releaseBranches();
    await startShiftWhenAsked(page);
    await expect(page.getByTestId('bill-list')).toBeVisible();

    // The till, while B's catalogue has not come: nothing of A's catalogue, bills or waiting changes.
    await expect.soft(page.getByTestId('product-Alpha Soda'), 'the previous company catalogue').toHaveCount(0);
    await expect.soft(page.getByTestId('bill-Alpha tab'), 'the previous company bill list').toHaveCount(0);
    await expect.soft(page.getByTestId('sync-pending'), 'the previous company waiting changes').toHaveCount(0);
    await expect(page.getByTestId('branch-name')).toHaveText('Main branch');
    releaseCatalogue();
    await expect(page.getByTestId('product-Bravo Cola')).toBeVisible();
    await expect(page.getByTestId('product-Alpha Soda')).toHaveCount(0);

    // B's own notices arrive and are not A's.
    releaseNotices();
    await page.getByTestId('notices-bell').click();
    await expect.soft(page.getByTestId('notices-panel'), 'the bell list').not.toContainText(NOTICE_TITLE);
    await page.keyboard.press('Escape');
    expect(await notReloaded(page)).toBe(true);                                        // the very same page session throughout

    // A signs in again: what was waiting on this device was never thrown away, and A's own bill, branch list and notices are A's again.
    await signOut(page);
    await signInWithPassword(page, companyA);
    await page.getByTestId('main-nav').getByRole('link', { name: 'Point of Sale' }).click();
    await expect(page.getByTestId('bill-Alpha tab')).toBeVisible();
    await expect(page.getByTestId('sync-pending')).toBeVisible();
    await expect(page.getByTestId('branch-picker')).toBeVisible();                     // A has two branches
    await expect.poll(() => unread(page)).toBe(aNotices);
    expect(await notReloaded(page)).toBe(true);
  });

  test('a colleague of the same company signing in on the same tab gets their own branches, their own remembered branch and their own bell', async ({ page }) => {
    test.slow();
    const company = await ownerAtStaff(page);
    const tunde = await addPinStaff(page, 'Tunde Bello', false, '4826');                // works at the main branch only
    const chidi = await addPinStaff(page, 'Chidi Okafor', true, '7391');                // works at every branch
    await addBranch(page, 'Lekki', 'LEK', ['Chidi Okafor']);                            // Chidi keeps every branch, Tunde does not get Lekki

    // The owner works at Lekki (a choice that is the owner's own) and has unread notices.
    await page.goto('/app/pos/day-management');
    await choose(page, 'branch-picker', 'Lekki');
    await expect(page.getByTestId('branch-picker')).toHaveValue('Lekki');
    const ownersNotices = await twoNotices(page);
    await markPage(page);
    await signOut(page);

    // Tunde signs in on the same page. His notices have not come yet, and he works at one branch: he is not offered Lekki or a choice.
    const releaseNotices = await hold(page, '**/api/v1/notifications/summary');
    await signInWithPin(page, company.slug, tunde, '4826');
    await expect.soft(page.getByTestId('notices-bell'), 'the bell count').toHaveAttribute('data-count', '0');
    await page.getByTestId('notices-bell').click();
    await expect.soft(page.getByTestId('notices-empty'), 'the bell list').toBeVisible();
    await expect.soft(page.getByTestId('notices-panel'), 'the bell list').not.toContainText(NOTICE_TITLE);
    await page.keyboard.press('Escape');
    await page.getByTestId('main-nav').getByRole('link', { name: 'Start / End of Day' }).click();
    await expect.soft(page.getByTestId('branch-picker'), 'the owner branch list').toHaveCount(0);
    await expect.soft(page.getByTestId('branch-name'), 'a colleague at one branch').toHaveText('Main branch');
    releaseNotices();
    await page.getByTestId('notices-bell').click();
    await expect.soft(page.getByTestId('notices-panel'), 'the bell list').not.toContainText(NOTICE_TITLE);
    await page.keyboard.press('Escape');
    await signOut(page);

    // Chidi works at both branches, as the owner does, but starts where he starts: the owner's choice of Lekki is not his.
    await signInWithPin(page, company.slug, chidi, '7391');
    await page.getByTestId('main-nav').getByRole('link', { name: 'Start / End of Day' }).click();
    await expect.soft(page.getByTestId('branch-picker'), 'the owner remembered branch').toHaveValue('Main branch');
    expect(await notReloaded(page)).toBe(true);
    await signOut(page);

    // The owner is back, and Lekki and the unread notices are the owner's again.
    await signInWithPassword(page, company);
    await page.getByTestId('main-nav').getByRole('link', { name: 'Start / End of Day' }).click();
    await expect(page.getByTestId('branch-picker')).toHaveValue('Lekki');
    await expect.poll(() => unread(page)).toBe(ownersNotices);
    expect(await notReloaded(page)).toBe(true);
  });

  test('a colleague who takes over a locked screen finds the last person\'s bell empty at once, before the page starts again for the colleague', async ({ page }) => {
    test.slow();
    const company = await ownerAtStaff(page);
    const tunde = await addPinStaff(page, 'Tunde Bello', false, '4826');
    await twoNotices(page);

    // The screen locks (switched on short for this test). A colleague signs in on the lock screen and the page starts again for them. The moment the
    // old page is left, what its notices store holds is written down (Angular's development-mode debug API reaches the store behind the bell; the e2e
    // build is not optimised), and read back from the new page: the session is already the colleague's then, and the page is about to be thrown away.
    await page.evaluate(() => localStorage.setItem('zp.idle.seconds', '4'));
    await expect(page.getByTestId('lock-screen')).toBeVisible({ timeout: 15_000 });
    await page.evaluate(() => {
      (window as unknown as { __beforeTakeover?: boolean }).__beforeTakeover = true;           // the page that starts again does not have it (FND-224)
      window.addEventListener('beforeunload', () => {
        const ng = (window as unknown as { ng?: { getComponent(el: Element): { store?: { unread(): number; latest(): readonly unknown[] } } | null } }).ng;
        const bell = document.querySelector('zp-notices-bell');
        const store = bell && ng ? ng.getComponent(bell)?.store : undefined;
        sessionStorage.setItem('zp.test.leaving', JSON.stringify(store ? { unread: store.unread(), latest: store.latest().length } : null));
      });
    });
    await page.getByTestId('lock-code').fill(tunde);
    await page.getByTestId('lock-pin').fill('4826');
    await page.getByTestId('lock-submit').click();

    // The page starts again for Tunde: it is his. The old page is still on show while the new one is fetched, and by then it already holds Tunde's session (that is the point
    // of the test), so his name on screen does not say the page has started again: an evaluate made then can land in the page that is being thrown away ("Execution context was
    // destroyed", FND-224). Only a page without the marker is the new one; waiting for that is what makes the reads below deterministic.
    await page.waitForFunction(() => (window as unknown as { __beforeTakeover?: boolean }).__beforeTakeover !== true);
    await expect(page.getByTestId('user-name')).toHaveText('Tunde Bello');
    await page.evaluate(() => localStorage.removeItem('zp.idle.seconds'));
    const leaving = await page.evaluate(() => { const v = sessionStorage.getItem('zp.test.leaving'); sessionStorage.removeItem('zp.test.leaving'); return v === null ? 'the old page was never left' : JSON.parse(v) as unknown; });
    expect(leaving, 'what the notices store of the previous person held when the page was left').toEqual({ unread: 0, latest: 0 });

    // His own bell holds none of the owner's notices.
    await page.getByTestId('notices-bell').click();
    await expect.soft(page.getByTestId('notices-panel'), 'the bell list').not.toContainText(NOTICE_TITLE);
  });
});
