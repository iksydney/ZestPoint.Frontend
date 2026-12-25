import { Page, expect, test } from '@playwright/test';
import { choose, registerViaUi } from './helpers';

/**
 * Two things the stock card says about an item, both from what the server knows of it.
 *  - FND-087 item 22: a package has no price of its own (it sells for the total of its contents), so its card offers no retail price, special price, special period
 *    or minimum price, and shows the total instead. An ordinary item's card keeps them.
 *  - FND-173: the blank "Prepared at" choice says which station "as the stock group says" means from the station the SERVER worked out for the item
 *    (`effectiveStationName`, its own walk up the groups), not from the website's own reading of the group list.
 * Nothing is stubbed except, for the second, the group list: its station fields are taken out, to show the card does not need them.
 */

async function ownerInApp(page: Page): Promise<void> {
  await registerViaUi(page, { type: 'Nightclub', barManMethod: true });
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
}

async function newItem(page: Page, name: string, price: string, group?: string): Promise<void> {
  await page.goto('/app/inventory/items');
  await page.getByTestId('item-new').click();
  await page.getByTestId('item-name').fill(name);
  if (price) await page.getByTestId('item-price').fill(price);
  if (group) await choose(page, 'item-group', group);
  await page.getByTestId('item-save').click();
  await expect(page.getByTestId(`item-${name}`)).toBeVisible();
}

test.describe('The stock card of a package has no price of its own (FND-087.22)', () => {
  test('retail, special and minimum price are not offered for a package, its total is shown, and an ordinary item keeps them', async ({ page }) => {
    test.slow();
    await ownerInApp(page);
    await newItem(page, 'Wine', '3000');
    await newItem(page, 'Chocolate', '500');
    await newItem(page, 'Gift hamper', '');

    // An ordinary item: every box is there.
    await page.getByTestId('item-edit-Wine').click();
    for (const id of ['item-price', 'item-special', 'item-minimum-price', 'item-special-from', 'item-special-to', 'item-trade', 'item-discount-percent']) await expect(page.getByTestId(id), id).toBeVisible();
    await expect(page.getByTestId('package-price')).toHaveCount(0);
    await page.getByTestId('sc-close').click();

    // Made a package, the same card shows the total and not the boxes that would do nothing; what is not a price of the package itself stays.
    await page.getByTestId('item-edit-Gift hamper').click();
    await page.getByTestId('sc-tab-package').click();
    await page.getByTestId('pkg-search').fill('Wine');
    await page.getByTestId('pkg-result-Wine').click();
    await page.getByTestId('pkg-search').fill('Choc');
    await page.getByTestId('pkg-result-Chocolate').click();
    await page.getByTestId('pkg-save').click();
    await expect(page.getByTestId('pkg-msg')).toHaveText('Package content saved.');
    await page.getByTestId('sc-tab-details').click();
    await expect(page.getByTestId('package-note')).toBeVisible();
    await expect(page.getByTestId('package-total')).toHaveText('3,500.00');
    for (const id of ['item-price', 'item-special', 'item-minimum-price', 'item-special-from', 'item-special-to']) await expect(page.getByTestId(id), `${id} is not offered for a package`).toHaveCount(0);
    for (const id of ['item-trade', 'item-wholesale', 'item-discount-percent']) await expect(page.getByTestId(id), id).toBeVisible();
    await page.getByTestId('sc-close').click();

    // Opened again from the list (read afresh from the server), it is the same, and saving it changes no price.
    await page.getByTestId('item-edit-Gift hamper').click();
    await expect(page.getByTestId('package-total')).toHaveText('3,500.00');
    await expect(page.getByTestId('item-price')).toHaveCount(0);
    await page.getByTestId('item-save').click();
    await expect(page.getByTestId('stock-card')).toHaveCount(0);
    await page.getByTestId('item-edit-Gift hamper').click();
    await expect(page.getByTestId('package-total')).toHaveText('3,500.00');
  });
});

test.describe('The stock card says the station from the item (FND-173)', () => {
  test('"As the stock group says" names the station the server worked out for the item, even when the group list says nothing of it', async ({ page }) => {
    test.slow();
    await ownerInApp(page);
    await page.goto('/app/settings/stations');
    await page.getByTestId('station-new').click();
    await page.getByTestId('station-name').fill('Kitchen');
    await page.getByTestId('station-save').click();
    await expect(page.getByTestId('station-screen-Kitchen')).toBeVisible();
    await page.goto('/app/inventory/groups');
    await page.getByTestId('group-new').click();
    await page.getByTestId('group-name').fill('Food');
    await choose(page, 'group-station', 'Kitchen');
    await page.getByTestId('group-save').click();
    await expect(page.getByTestId('group-Food')).toBeVisible();
    await newItem(page, 'Burger', '3000', 'Food');
    await newItem(page, 'Cola', '500');

    // The group list loses the station fields (as if the website had no way to work it out from it): the item's own record still says the Kitchen.
    await page.route('**/api/v1/inventory/groups*', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      const response = await route.fetch();
      const body = await response.json();
      body.result = (body.result as Record<string, unknown>[]).map((g) => ({ ...g, effectiveStationId: null, effectiveStationName: null, stationInherited: false }));
      return route.fulfill({ response, json: body });
    });
    await page.goto('/app/inventory/items');
    await page.getByTestId('item-edit-Burger').click();
    await expect(page.getByTestId('item-name')).toHaveValue('Burger');
    await expect(page.getByTestId('item-station')).toHaveValue('As the stock group says (Kitchen)');
    await page.getByTestId('sc-close').click();
    await page.getByTestId('item-edit-Cola').click();
    await expect(page.getByTestId('item-name')).toHaveValue('Cola');
    await expect(page.getByTestId('item-station')).toHaveValue('As the stock group says (Bar)');   // no group: the company's default station, as before
  });
});
