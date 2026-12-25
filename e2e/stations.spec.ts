import { Page, expect, test } from '@playwright/test';
import { choose, registerViaUi, openPos } from './helpers';

/**
 * Owner's decisions of 2026-11-15: a company names its preparation stations; each stock group goes to one and an item can name its own;
 * Send makes a ticket per station. The bar holds payment; a kitchen does not.
 */

async function ownerInApp(page: Page) {
  const who = await registerViaUi(page, { type: 'Nightclub', barManMethod: true });
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
  return who;
}

async function newItem(page: Page, name: string, price: string, group?: string) {
  await page.goto('/app/inventory/items');
  await page.getByTestId('item-new').click();
  await page.getByTestId('item-name').fill(name);
  await page.getByTestId('item-price').fill(price);
  if (group) await choose(page, 'item-group', group);
  await page.getByTestId('item-save').click();
  await expect(page.getByTestId(`item-${name}`)).toBeVisible();
}

test.describe('Preparation stations', () => {
  test('stations are set up, groups and items go to them, Send makes a ticket per station and only the bar holds payment', async ({ page }) => {
    test.slow();
    await ownerInApp(page);

    // The owner said yes to the bar man method: a Bar already exists. Stations are behind Admin > Set-up.
    await page.locator('[data-nav="setup.admin"]').click();
    await page.locator('[data-testid="hub-list"] [data-nav="pos.stations"]').click();
    const bar = page.getByTestId('station-row-Bar');
    await expect(bar).toContainText('Default');
    await expect(bar).toContainText('Until ready');
    await expect(bar).toContainText('When ready');

    // A kitchen: holds nothing, takes stock when the bill is sent. The same name is refused in other letters.
    await page.getByTestId('station-new').click();
    await page.getByTestId('station-save').click();
    await expect(page.getByTestId('station-name-error')).toContainText('name');
    await page.getByTestId('station-name').fill('Kitchen');
    // A station that holds nothing is offered the Kitchen Display. This test is about the prompts and the station filter of Bar Orders, so the
    // kitchen is shown there (station-screens.spec.ts walks the Kitchen Display and what each screen leaves out).
    await expect(page.getByTestId('station-screen')).toHaveValue('KitchenDisplay');
    await page.getByTestId('station-screen').selectOption({ label: 'Bar Orders' });
    await page.getByTestId('station-save').click();
    const kitchen = page.getByTestId('station-row-Kitchen');
    await expect(kitchen).toContainText('When sent');
    await expect(page.getByTestId('station-screen-Kitchen')).toHaveText('Bar Orders');
    await expect(page.getByTestId('station-screen-Bar')).toHaveText('Bar Orders');
    await page.getByTestId('station-new').click();
    await page.getByTestId('station-name').fill('kitchen');
    await page.getByTestId('station-save').click();
    await expect(page.getByTestId('station-name-error')).toContainText('Already used');
    await page.getByTestId('station-form').getByRole('button', { name: 'Cancel' }).click();

    // A group goes to the kitchen; an item in it is prepared there; an item in no group goes to the default (the bar).
    await page.goto('/app/inventory/groups');
    await page.getByTestId('group-new').click();
    await page.getByTestId('group-name').fill('Food');
    await expect(page.getByTestId('group-station')).toHaveValue('The default station (Bar)');
    await choose(page, 'group-station', 'Kitchen');
    await page.getByTestId('group-save').click();
    await expect(page.getByTestId('group-Food')).toBeVisible();
    await newItem(page, 'Burger', '3000', 'Food');
    await newItem(page, 'Cola', '500');
    await page.getByTestId('item-edit-Cola').click();
    await expect(page.getByTestId('item-station')).toHaveValue('As the stock group says (Bar)');   // no group: the default station
    await page.getByTestId('sc-close').click();
    await page.getByTestId('item-edit-Burger').click();
    await expect(page.getByTestId('item-station')).toHaveValue('As the stock group says (Kitchen)');
    await page.getByTestId('sc-close').click();

    // Both on one bill: each goes to its station, and the bar's drink holds payment.
    await openPos(page);
    await page.getByTestId('new-bill').click();
    await page.getByTestId('nb-label').fill('Both');
    await page.getByTestId('nb-create').click();
    await page.getByTestId('product-Burger').click();
    await page.getByTestId('product-Cola').click();
    await page.getByTestId('send-order').click();
    await expect(page.getByTestId('bar-state-Burger')).toHaveText('waiting at the kitchen');
    await expect(page.getByTestId('bar-state-Cola')).toHaveText('waiting at the bar');
    await expect(page.getByTestId('pay')).toBeDisabled();
    await expect(page.getByTestId('pay-lock')).toContainText('Waiting for the bar');

    // The prompts name the station each ticket is for, not "bar" for everything (the owner works at every station here).
    await expect(page.getByTestId('bar-prompt-title').filter({ hasText: 'New Kitchen order' })).toBeVisible();
    await expect(page.getByTestId('bar-prompt-title').filter({ hasText: 'New Bar order' })).toBeVisible();

    // A bill of kitchen food alone can be paid while the food is still waiting: the kitchen does not hold payment.
    await page.getByTestId('new-bill').click();
    await page.getByTestId('nb-label').fill('Food only');
    await page.getByTestId('nb-create').click();
    await page.getByTestId('product-Burger').click();
    // The owner is a bar man too here, so the new-ticket prompt of the first bill floats over the Send button: press it directly.
    await expect(page.getByTestId('send-order')).toBeEnabled();                           // a click on a button that is not yet enabled does nothing
    await page.getByTestId('send-order').dispatchEvent('click');
    await expect(page.getByTestId('bar-state-Burger')).toHaveText('waiting at the kitchen');
    await expect(page.getByTestId('pay')).toBeEnabled();
    await expect(page.getByTestId('pay-lock')).toHaveCount(0);
    await expect(page.getByTestId('sync-pending')).toHaveCount(0, { timeout: 30_000 });

    // The bar's screen has a filter for the stations; each ticket says which station it is for.
    await page.goto('/app/pos/bar-orders');
    await expect(page.getByTestId('bar-stations')).toBeVisible();
    await page.getByTestId('bar-station-Kitchen').click();
    const queue = page.getByTestId('bar-queue');
    await expect(queue).toContainText('Burger');
    await expect(queue).not.toContainText('Cola');
    await expect(queue.getByTestId('bar-station')).toHaveText(['Kitchen', 'Kitchen']);
    for (let i = 0; i < 2; i++) {
      await queue.getByTestId('bar-take').first().click();
      await queue.getByTestId('bar-ready').first().click();
    }
    await expect(queue).not.toContainText('Burger');
    await page.getByTestId('bar-station-all').click();
    await expect(queue).toContainText('Cola');
    await queue.getByTestId('bar-take').click();
    await queue.getByTestId('bar-ready').click();
    await expect(page.getByTestId('bar-queue-empty')).toBeVisible();

    // The drink is made: payment on the bill that held it is open.
    await openPos(page);
    await page.getByTestId('bill-Both').click();
    await expect(page.getByTestId('pay')).toBeEnabled();
    await expect(page.getByTestId('pay-lock')).toHaveCount(0);
  });

  test('a role is limited to the stations it works at, and is kept', async ({ page }) => {
    test.slow();
    await ownerInApp(page);

    // A kitchen next to the bar the owner's answer made.
    await page.locator('[data-nav="setup.admin"]').click();
    await page.locator('[data-testid="hub-list"] [data-nav="pos.stations"]').click();
    await page.getByTestId('station-new').click();
    await page.getByTestId('station-name').fill('Kitchen');
    await page.getByTestId('station-save').click();
    await expect(page.getByTestId('station-row-Kitchen')).toBeVisible();

    // The station section appears only once the role can work a station's orders, and says plainly what the ticks mean.
    await page.goto('/app/staff');
    await page.getByTestId('tab-roles').click();
    await page.getByTestId('new-role').click();
    await page.getByTestId('role-name').fill('Line cook');
    await expect(page.getByTestId('role-stations')).toHaveCount(0);
    await page.getByTestId('perm-pos.bar_order.fulfil').check();
    await expect(page.getByTestId('role-stations')).toBeVisible();
    await expect(page.getByTestId('role-stations-summary')).toHaveText('Works at every station.');
    await page.getByTestId('role-station-Kitchen').check();
    await expect(page.getByTestId('role-stations-summary')).toHaveText('Works only at: Kitchen.');
    await page.getByTestId('save-role').click();
    await expect(page.getByTestId('role-Line cook')).toBeVisible();

    // It is kept: after the page is loaded again the kitchen is still ticked and the bar is not; unticking it makes the role work at every station again.
    await page.reload();
    await page.getByTestId('tab-roles').click();
    await page.getByTestId('role-Line cook').click();
    await expect(page.getByTestId('role-station-Kitchen')).toBeChecked();
    await expect(page.getByTestId('role-station-Bar')).not.toBeChecked();
    await page.getByTestId('role-station-Kitchen').uncheck();
    await expect(page.getByTestId('role-stations-summary')).toHaveText('Works at every station.');
    await page.getByTestId('save-role').click();
    await page.getByTestId('role-Line cook').click();
    await expect(page.getByTestId('role-station-Kitchen')).not.toBeChecked();
  });
});
