import { Page, expect, test } from '@playwright/test';
import { afterEdit, missingShiftRights, takesOrders } from '../src/app/core/role-shift-rights';
import { contrastOf, newContext, registerViaUi } from './helpers';

/**
 * A role that takes orders needs the person's own-shift rights as well (pos.day.view, pos.day.open, pos.day.close), or its people are stopped at the
 * Point of Sale with "You need the right to start a shift before you can sell" (owner's rule of 2026-11-24; FND-189). Owner's decision on the role form:
 *  - TICKING the right that makes a role take orders (pos.order.create or pos.payment.process) ticks the shift rights it lacks, never pos.day.review,
 *    and a note says so; the manager can untick them and that choice is saved;
 *  - OPENING a role changes nothing: one that takes orders without them shows a notice and a button, "Add the shift rights", and nothing is ticked until the click;
 *  - unticking the order rights does not untick the shift rights; a role that takes no orders shows nothing;
 *  - guidance only: someone who cannot grant a shift right is never given the button, and the server decides what a role may hold.
 */

const SHIFT = ['pos.day.view', 'pos.day.open', 'pos.day.close'] as const;
const warning = (page: Page) => page.getByTestId('role-shift-warning');
const added = (page: Page) => page.getByTestId('role-shift-added');
const perm = (page: Page, key: string) => page.getByTestId(`perm-${key}`);

async function ownerAtRoles(page: Page, type?: string): Promise<void> {
  await registerViaUi(page, type ? { type } : {});
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
  await page.getByTestId('tab-roles').click();
  await expect(page.getByTestId('role-editor')).toBeVisible();
}

async function newRole(page: Page, name: string): Promise<void> {
  await page.getByTestId('new-role').click();
  await page.getByTestId('role-name').fill(name);
}

async function save(page: Page, name: string): Promise<void> {
  await page.getByTestId('save-role').click();
  await expect(page.getByTestId(`role-${name}`)).toBeVisible();
}

async function reopen(page: Page, name: string): Promise<void> {
  await page.getByTestId('role-cashier').click();                       // look at another role first, so the one reopened is read from the list
  await page.getByTestId(`role-${name}`).click();
  await expect(page.getByTestId('role-name')).toHaveValue(name);
}

async function expectShift(page: Page, ticked: boolean): Promise<void> {
  for (const key of SHIFT) {
    if (ticked) await expect(perm(page, key), key).toBeChecked(); else await expect(perm(page, key), key).not.toBeChecked();
  }
}

test.describe('The shift rights of a role that takes orders (pure checks, no browser)', () => {
  const grantAll = () => true;

  test('the first order right ticked brings the missing shift rights, whichever it is', () => {
    for (const order of ['pos.order.create', 'pos.payment.process']) {
      const { permissions, added: ticked } = afterEdit(['pos.view'], ['pos.view', order], grantAll);
      expect(ticked).toEqual([...SHIFT]);
      expect(permissions).toEqual(['pos.view', order, ...SHIFT]);
      expect(permissions).not.toContain('pos.day.review');
    }
  });

  test('only the missing ones are added, and a tick that is not an order right adds nothing', () => {
    expect(afterEdit(['pos.day.open'], ['pos.day.open', 'pos.order.create'], grantAll).added).toEqual(['pos.day.view', 'pos.day.close']);
    expect(afterEdit([], ['pos.view'], grantAll)).toEqual({ permissions: ['pos.view'], added: [] });
    expect(afterEdit([], ['pos.day.review'], grantAll)).toEqual({ permissions: ['pos.day.review'], added: [] });
  });

  test('a role that already takes orders keeps the shift rights its manager chose, and unticking an order right takes none away', () => {
    // takes orders already (by the payment right) with one shift right unticked on purpose: a second order right ticked does not bring it back
    const chosen = ['pos.payment.process', 'pos.day.view', 'pos.day.open'];
    expect(afterEdit(chosen, [...chosen, 'pos.order.create'], grantAll)).toEqual({ permissions: [...chosen, 'pos.order.create'], added: [] });
    // unticking the order rights leaves the shift rights where they are
    const all = ['pos.order.create', ...SHIFT];
    expect(afterEdit(all, SHIFT, grantAll)).toEqual({ permissions: [...SHIFT], added: [] });
  });

  test('only what the person editing may grant is added', () => {
    const mayOnlyView = (key: string) => key === 'pos.day.view';
    const result = afterEdit([], ['pos.order.create'], mayOnlyView);
    expect(result.added).toEqual(['pos.day.view']);
    expect(afterEdit([], ['pos.order.create'], () => false)).toEqual({ permissions: ['pos.order.create'], added: [] });
  });

  test('what counts as taking orders and what is missing', () => {
    expect(takesOrders(['pos.order.create'])).toBe(true);
    expect(takesOrders(['pos.payment.process'])).toBe(true);
    expect(takesOrders(['pos.view', 'pos.order.edit', 'pos.bar_order.fulfil'])).toBe(false);
    expect(missingShiftRights(['pos.day.view'])).toEqual(['pos.day.open', 'pos.day.close']);
    expect(missingShiftRights(['pos.day.view', 'pos.day.open', 'pos.day.close', 'pos.day.review'])).toEqual([]);
  });
});

test.describe('The role form and the shift rights', () => {
  test('ticking an order right ticks the shift rights and says so; the manager can untick one and it is saved; opening a role changes nothing until the button is pressed', async ({ page }) => {
    test.slow();
    await ownerAtRoles(page);                                            // a Bar: a dark theme

    // A role that takes no orders shows nothing at all, ticked or not.
    await newRole(page, 'Counter clerk');
    await perm(page, 'pos.view').check();
    await perm(page, 'inventory.view').check();
    await expect(warning(page)).toHaveCount(0);
    await expect(added(page)).toHaveCount(0);
    await expectShift(page, false);
    await save(page, 'Counter clerk');
    await reopen(page, 'Counter clerk');
    await expect(warning(page)).toHaveCount(0);
    await expect(added(page)).toHaveCount(0);
    await expectShift(page, false);

    // The order right makes the role take orders: the three shift rights are ticked at once (never the review right) and a note says so.
    await newRole(page, 'Floor runner');
    await perm(page, 'pos.view').check();
    await expectShift(page, false);
    await perm(page, 'pos.order.create').check();
    await expectShift(page, true);
    await expect(perm(page, 'pos.day.review')).not.toBeChecked();
    await expect(added(page)).toBeVisible();
    await expect(added(page)).toHaveText('Shift rights were added because this role takes orders. You can untick them.');
    await expect(warning(page)).toHaveCount(0);

    // Unticking one is the manager's choice: the note goes, the notice asks again in words, and nothing is put back by itself.
    await perm(page, 'pos.day.close').uncheck();
    await expect(perm(page, 'pos.day.close')).not.toBeChecked();
    await expect(added(page)).toHaveCount(0);
    await expect(warning(page)).toBeVisible();
    await expect(warning(page)).toContainText('can take orders but cannot start a shift');
    await expect(page.getByTestId('role-shift-add')).toBeVisible();
    await save(page, 'Floor runner');

    // Reopened: the choice is kept (the close right is still off), nothing was ticked while it was opened, and the notice with its button is there.
    await reopen(page, 'Floor runner');
    await expect(perm(page, 'pos.day.view')).toBeChecked();
    await expect(perm(page, 'pos.day.open')).toBeChecked();
    await expect(perm(page, 'pos.day.close')).not.toBeChecked();
    await expect(warning(page)).toBeVisible();
    await expect(added(page)).toHaveCount(0);

    // The button ticks the missing right and only that one; the review right is not one of them. The notice goes and no "added" note appears.
    await page.getByTestId('role-shift-add').click();
    await expectShift(page, true);
    await expect(perm(page, 'pos.day.review')).not.toBeChecked();
    await expect(warning(page)).toHaveCount(0);
    await expect(added(page)).toHaveCount(0);
    await save(page, 'Floor runner');
    await reopen(page, 'Floor runner');
    await expectShift(page, true);
    await expect(warning(page)).toHaveCount(0);

    // Unticking the order right does not take the shift rights away, and with no order right left there is nothing to say.
    await perm(page, 'pos.order.create').uncheck();
    await expectShift(page, true);
    await expect(warning(page)).toHaveCount(0);
    await expect(added(page)).toHaveCount(0);

    // The payment right does the same as the order right.
    await newRole(page, 'Till helper');
    await perm(page, 'pos.payment.process').check();
    await expectShift(page, true);
    await expect(added(page)).toBeVisible();
    await expect(perm(page, 'pos.day.review')).not.toBeChecked();
    // A shift right unticked on purpose, then a second order right ticked: the choice stands and the notice says what is missing.
    await perm(page, 'pos.day.open').uncheck();
    await perm(page, 'pos.order.create').check();
    await expect(perm(page, 'pos.day.open')).not.toBeChecked();
    await expect(warning(page)).toBeVisible();
  });

  test('the notices read well on a phone in a light theme, and in a dark one, with no sideways scrolling', async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width: 390, height: 844 });
    await ownerAtRoles(page, 'Restaurant');                              // a light theme
    await newRole(page, 'Waiter plus');
    await perm(page, 'pos.order.create').check();
    await perm(page, 'pos.day.view').uncheck();
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

    await expect(warning(page)).toBeVisible();
    await expect(page.getByTestId('role-shift-add')).toBeVisible();
    expect(await wide()).toBeLessThanOrEqual(0);
    expect(await contrastOf(page, '[data-testid="role-shift-warning"] p'), 'the notice (light)').toBeGreaterThanOrEqual(4.5);
    expect(await contrastOf(page, '[data-testid="role-shift-add"]'), 'the button (light)').toBeGreaterThanOrEqual(4.5);
    const box = await page.getByTestId('role-shift-add').boundingBox();
    expect(box!.height, 'a touch target').toBeGreaterThanOrEqual(40);
    await page.getByTestId('role-shift-add').click();
    await expect(warning(page)).toHaveCount(0);
    await expect(perm(page, 'pos.day.view')).toBeChecked();

    await newRole(page, 'Light note');
    await perm(page, 'pos.order.create').check();
    await expect(added(page)).toBeVisible();
    expect(await contrastOf(page, '[data-testid="role-shift-added"]'), 'the note (light)').toBeGreaterThanOrEqual(4.5);
    expect(await wide()).toBeLessThanOrEqual(0);

    // The same two in a dark theme.
    const dark = await newContext(page.context().browser()!);
    await dark.page.setViewportSize({ width: 390, height: 844 });
    await ownerAtRoles(dark.page);                                       // a Bar: dark
    await newRole(dark.page, 'Dark note');
    await perm(dark.page, 'pos.order.create').check();
    await expect(added(dark.page)).toBeVisible();
    expect(await contrastOf(dark.page, '[data-testid="role-shift-added"]'), 'the note (dark)').toBeGreaterThanOrEqual(4.5);
    await perm(dark.page, 'pos.day.open').uncheck();
    await expect(warning(dark.page)).toBeVisible();
    expect(await contrastOf(dark.page, '[data-testid="role-shift-warning"] p'), 'the notice (dark)').toBeGreaterThanOrEqual(4.5);
    expect(await contrastOf(dark.page, '[data-testid="role-shift-add"]'), 'the button (dark)').toBeGreaterThanOrEqual(4.5);
    expect(await dark.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await dark.context.close();
  });

  test('someone who may not grant a shift right is not given the button, and the right is not ticked for them', async ({ page, browser }) => {
    test.slow();
    // The owner makes a role that may manage roles and take orders, but holds no shift right itself, and gives it to a member of staff.
    const who = await registerViaUi(page);
    await page.getByTestId('save-continue').click();
    await expect(page.getByTestId('brand-done')).toBeVisible();
    await page.goto('/app/staff');
    await expect(page).toHaveURL(/\/app\/staff$/);
    await page.getByTestId('tab-roles').click();
    await newRole(page, 'Role keeper');
    for (const key of ['staff.view', 'roles.manage', 'pos.view', 'pos.order.create']) await perm(page, key).check();
    // (the owner ticking an order right gets the shift rights too; this role is meant to lack them, so they are taken off again)
    for (const key of SHIFT) await perm(page, key).uncheck();
    await save(page, 'Role keeper');
    await page.getByTestId('tab-staff').click();
    await page.getByTestId('add-staff').click();
    await page.getByTestId('new-name').fill('Kemi Keeper');
    await page.getByTestId('new-pin').fill('4826');
    await page.getByLabel('Role keeper', { exact: true }).check();
    await page.getByTestId('create-staff').click();
    const code = (await page.getByTestId('staff-added-code').innerText()).trim();
    await page.getByTestId('staff-added-done').click();

    const keeper = await newContext(browser);
    const p = keeper.page;
    await p.goto('/login');
    await p.getByTestId('login-slug').fill(who.slug);
    await p.getByTestId('mode-pin').click();
    await p.getByTestId('login-code').fill(code);
    await p.getByTestId('login-pin').fill('4826');
    await p.getByTestId('login-submit').click();
    await expect(p).toHaveURL(/\/app\//);
    await p.goto('/app/staff');
    await p.getByTestId('tab-roles').click();
    await expect(p.getByTestId('role-editor')).toBeVisible();

    await newRole(p, 'Server');
    await perm(p, 'pos.order.create').check();
    // None of the shift rights can be ticked by this person, so none is ticked for them and no button offers to.
    for (const key of SHIFT) { await expect(perm(p, key), key).toBeDisabled(); await expect(perm(p, key), key).not.toBeChecked(); }
    await expect(added(p)).toHaveCount(0);
    await expect(warning(p)).toBeVisible();
    await expect(p.getByTestId('role-shift-add')).toHaveCount(0);
    await keeper.context.close();
  });
});
