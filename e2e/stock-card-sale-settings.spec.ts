import { Page, expect, test } from '@playwright/test';
import { Registered, choose, newContext, registerViaUi } from './helpers';
import { api } from './till-tax-helpers';
import { putSettings } from './controls-helpers';

/**
 * What the stock card says about how an item is sold (FND-095 items 7, 8 and 10; the website's half, FND-276): what one sale takes from stock (`stockPerSale`, 0 = sold without counting
 * stock), the favourite mark, and an item made from a recipe (`hasRecipe`). All three belong to the menu item that sells the item, are the product-management right's to change, and are read by
 * everyone who may read the item. Left out of a save they keep what the menu item has. The Favourite box is on the card only while the company has switched on Use favourite items (backend batch B3b), so
 * the specs here switch it on first; favourite-items.spec.ts walks the setting itself.
 */

interface ItemJson { id: string; name: string; stockPerSale: number | null; isFavorite: boolean | null; hasRecipe: boolean; onHand: number }

async function ownerInApp(page: Page): Promise<Registered> {
  const who = await registerViaUi(page);
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
  expect((await putSettings(page, { useFavouriteItems: true })).status).toBe(200);   // the company uses favourite items, so the card has the box
  return who;
}

/** The item as the server holds it, by name. */
async function itemOf(page: Page, name: string): Promise<ItemJson> {
  const found = (await api(page, 'GET', `/api/v1/inventory/items?search=${encodeURIComponent(name)}&pageSize=20`)).body.result.items as ItemJson[];
  const item = found.find((i) => i.name === name);
  expect(item, `the server has an item called ${name}`).toBeTruthy();
  return item!;
}

async function newItem(page: Page, name: string, price: string | null, perSale?: string): Promise<void> {
  await page.goto('/app/inventory/items');
  await page.getByTestId('item-new').click();
  await page.getByTestId('item-name').fill(name);
  if (price !== null) await page.getByTestId('item-price').fill(price);
  if (perSale !== undefined) await page.getByTestId('item-stock-per-sale').fill(perSale);
  await page.getByTestId('item-save').click();
  await expect(page.getByTestId(`item-${name}`)).toBeVisible();
}

test.describe('The stock card: what one sale takes from stock, and the favourite mark', () => {
  test('stock used per sale and Favourite are shown, saved and read back; 0 says in words that the item is sold without counting stock; a refused number says why and changes nothing', async ({ page }) => {
    test.setTimeout(240_000);
    await ownerInApp(page);
    await newItem(page, 'Cable', '100');
    let cable = await itemOf(page, 'Cable');
    expect([cable.stockPerSale, cable.isFavorite]).toEqual([1, false]);                // a menu item made now takes 1 and is no favourite

    await page.getByTestId('item-edit-Cable').click();
    await expect(page.getByTestId('item-stock-per-sale')).toHaveValue('1');
    await expect(page.getByTestId('item-favorite')).not.toBeChecked();
    await expect(page.getByTestId('item-stock-per-sale-note')).toHaveCount(0);

    // 0 = sold without counting stock: the card says so as it is typed, and again when it is opened.
    await page.getByTestId('item-stock-per-sale').fill('0');
    await expect(page.getByTestId('item-stock-per-sale-note')).toHaveText('Sold without counting stock: a sale does not lower what is held.');
    await page.getByTestId('item-favorite').check();
    await page.getByTestId('item-save').click();
    await expect(page.getByTestId('stock-card')).toHaveCount(0);
    cable = await itemOf(page, 'Cable');
    expect([cable.stockPerSale, cable.isFavorite]).toEqual([0, true]);
    await page.getByTestId('item-edit-Cable').click();
    await expect(page.getByTestId('item-stock-per-sale')).toHaveValue('0');
    await expect(page.getByTestId('item-favorite')).toBeChecked();
    await expect(page.getByTestId('item-stock-per-sale-note')).toBeVisible();

    // Another number, and the favourite mark taken off: both follow.
    await page.getByTestId('item-stock-per-sale').fill('2.5');
    await expect(page.getByTestId('item-stock-per-sale-note')).toHaveCount(0);
    await page.getByTestId('item-favorite').uncheck();
    await page.getByTestId('item-save').click();
    await expect(page.getByTestId('stock-card')).toHaveCount(0);
    cable = await itemOf(page, 'Cable');
    expect([cable.stockPerSale, cable.isFavorite]).toEqual([2.5, false]);

    // A number the server refuses: its own sentence is under the box and in the list of what to fix, the card stays open, and nothing was changed.
    await page.getByTestId('item-edit-Cable').click();
    await page.getByTestId('item-stock-per-sale').fill('-1');
    await page.getByTestId('item-save').click();
    await expect(page.getByTestId('error-stockPerSale')).toContainText('between 0 and 1000000');
    await expect(page.getByTestId('item-problems')).toContainText('Stock used per sale');
    await expect(page.getByTestId('stock-card')).toBeVisible();
    expect((await itemOf(page, 'Cable')).stockPerSale).toBe(2.5);
    await page.getByTestId('item-stock-per-sale').fill('1000001');
    await page.getByTestId('item-save').click();
    await expect(page.getByTestId('error-stockPerSale')).toBeVisible();
    expect((await itemOf(page, 'Cable')).stockPerSale).toBe(2.5);
    await page.getByTestId('sc-close').click();

    // A new item that is sold without counting stock from the start.
    await newItem(page, 'Delivery fee', '50', '0');
    expect((await itemOf(page, 'Delivery fee')).stockPerSale).toBe(0);
  });

  test('an ingredient has no menu item, so the card shows neither box; a person without the product-management right is shown the sentence for 0 but no box, and saving does not change it', async ({ page, browser }) => {
    test.setTimeout(300_000);
    const who = await ownerInApp(page);
    await newItem(page, 'Flour', null);
    await page.getByTestId('item-edit-Flour').click();
    await expect(page.getByTestId('item-stock-per-sale')).toBeVisible();               // a finished good without a price yet: the box is there, for when it is sold
    await page.getByTestId('item-kind').selectOption('Ingredient');
    await expect(page.getByTestId('item-stock-per-sale')).toHaveCount(0);              // an ingredient is not sold on its own
    await expect(page.getByTestId('item-favorite')).toHaveCount(0);
    await page.getByTestId('sc-close').click();

    await newItem(page, 'Cable', '100', '0');
    // A role that reads and edits items and nothing else (the list of items needs the inventory right to read).
    await page.goto('/app/staff');
    await page.getByTestId('tab-roles').click();
    await page.getByTestId('new-role').click();
    await page.getByTestId('role-name').fill('Item clerk');
    await page.getByTestId('perm-inventory.view').check();
    await page.getByTestId('perm-inventory.items.manage').check();
    await page.getByTestId('save-role').click();
    await expect(page.getByTestId('role-Item clerk')).toBeVisible();
    await page.goto('/app/staff');
    await page.getByTestId('add-staff').click();
    await page.getByTestId('new-name').fill('Cleo Clerk');
    await page.getByTestId('new-pin').fill('6392');
    await page.getByLabel('Item clerk', { exact: true }).check();
    await page.getByTestId('create-staff').click();
    const code = (await page.getByTestId('staff-added-code').innerText()).trim();
    await page.getByTestId('staff-added-done').click();

    const clerk = await newContext(browser);
    await clerk.page.goto('/login');                                                    // a person who only edits items lands on Items, not on the dashboard or the till
    await clerk.page.getByTestId('login-slug').fill(who.slug);
    await clerk.page.getByTestId('mode-pin').click();
    await clerk.page.getByTestId('login-code').fill(code);
    await clerk.page.getByTestId('login-pin').fill('6392');
    await clerk.page.getByTestId('login-submit').click();
    await expect(clerk.page).toHaveURL(/\/app\//);
    await clerk.page.goto('/app/inventory/items');
    await clerk.page.getByTestId('item-edit-Cable').click();
    await expect(clerk.page.getByTestId('item-name')).toHaveValue('Cable');
    await expect(clerk.page.getByTestId('item-stock-per-sale')).toHaveCount(0);        // the menu item's settings are the product-management right's
    await expect(clerk.page.getByTestId('item-favorite')).toHaveCount(0);
    await expect(clerk.page.getByTestId('item-stock-per-sale-note')).toHaveText('Sold without counting stock: a sale does not lower what is held.');   // but read by everyone who reads the item
    await clerk.page.getByTestId('item-name').fill('Cable 2m');
    await clerk.page.getByTestId('item-save').click();
    await expect(clerk.page.getByTestId('stock-card')).toHaveCount(0);
    const renamed = await itemOf(page, 'Cable 2m');
    expect(renamed.stockPerSale, 'a save by someone without the right leaves the menu item as it was').toBe(0);
    await clerk.context.close();
  });
});

test.describe('An item made from a recipe is marked in the lists and on its card', () => {
  test('the Items list, the Stock list and the card say Made from a recipe instead of a quantity of none; an item with no recipe shows its quantity; options save on an item sold without counting stock', async ({ page }) => {
    test.setTimeout(300_000);
    await ownerInApp(page);
    await page.goto('/app/inventory/items');
    await page.getByTestId('item-new').click();
    await page.getByTestId('item-name').fill('Rum');
    await page.getByTestId('item-kind').selectOption('Ingredient');
    await page.getByTestId('item-save').click();
    await expect(page.getByTestId('item-Rum')).toBeVisible();
    await newItem(page, 'Mojito', '2000');
    await newItem(page, 'Tin of beans', '300');

    // Before there is a recipe: a quantity, and no mark.
    await expect(page.getByTestId('item-Mojito').getByTestId('item-recipe-note')).toHaveCount(0);
    await expect(page.getByTestId('item-Mojito').getByTestId('on-hand-recipe')).toHaveCount(0);

    // A recipe for the Mojito, on its card.
    await page.getByTestId('item-edit-Mojito').click();
    await page.getByTestId('sc-tab-recipe').click();
    const tab = page.getByTestId('recipe-tab');
    await tab.getByTestId('add-ingredient').click();
    await choose(tab, 'ing-item-0', 'Rum');
    await tab.getByTestId('ing-qty-0').fill('50');
    await tab.getByTestId('save-recipe').click();
    await expect(tab.getByTestId('recipe-msg')).toHaveText('Saved as version 1.');
    await page.getByTestId('sc-close').click();
    expect((await itemOf(page, 'Mojito')).hasRecipe).toBe(true);

    // The Items list: the Mojito says Recipe where its quantity was, and says why; the tin and the rum show numbers.
    await page.reload();
    const mojito = page.getByTestId('item-Mojito');
    await expect(mojito.getByTestId('on-hand-recipe')).toHaveText('Recipe');
    await expect(mojito.getByTestId('item-recipe-note')).toHaveText('Made from a recipe');
    await expect(page.getByTestId('item-Tin of beans').getByTestId('item-recipe-note')).toHaveCount(0);
    await expect(page.getByTestId('item-Tin of beans').getByTestId('on-hand-recipe')).toHaveCount(0);
    await expect(page.getByTestId('item-Rum').getByTestId('on-hand-recipe')).toHaveCount(0);

    // The Stock list does the same, and the recipe item is never shown as a figure that is low.
    await page.goto('/app/inventory');
    await expect(page.getByTestId('item-Mojito').getByTestId('on-hand')).toHaveText('Recipe');
    await expect(page.getByTestId('item-Mojito').getByTestId('item-recipe-note')).toHaveText('Made from a recipe');
    await expect(page.getByTestId('item-Tin of beans').getByTestId('on-hand')).toContainText('each');
    await expect(page.getByTestId('item-Tin of beans').getByTestId('item-recipe-note')).toHaveCount(0);

    // The card: "Made from a recipe" and what that means, in place of a quantity of 0. The tin's card shows its quantity.
    await page.goto('/app/inventory/items');
    await page.getByTestId('item-edit-Mojito').click();
    await expect(page.getByTestId('fig-on-hand')).toHaveText('Made from a recipe');
    await expect(page.getByTestId('fig-recipe-note')).toContainText('Its stock is what its ingredients hold');

    // A product that is sold without counting stock keeps its options when they are saved (FND-210: the product's own save refused 0 before the backend changed).
    await page.getByTestId('item-stock-per-sale').fill('0');
    await page.getByTestId('item-save').click();
    await expect(page.getByTestId('stock-card')).toHaveCount(0);
    expect((await itemOf(page, 'Mojito')).stockPerSale).toBe(0);
    await page.getByTestId('item-edit-Mojito').click();
    await page.getByTestId('sc-tab-recipe').click();
    const options = page.getByTestId('recipe-tab');
    await options.getByTestId('add-modifier').click();
    await options.getByTestId('mod-name-0').fill('Double');
    await options.getByTestId('mod-price-0').fill('500');
    await options.getByTestId('save-options').click();
    await expect(options.getByTestId('options-msg')).toHaveText('Options saved.');
    expect((await itemOf(page, 'Mojito')).stockPerSale, 'saving the options did not start counting stock for the item').toBe(0);
    await page.getByTestId('sc-close').click();

    await page.getByTestId('item-edit-Tin of beans').click();
    await expect(page.getByTestId('fig-on-hand')).toHaveText('0');
    await expect(page.getByTestId('fig-recipe-note')).toHaveCount(0);
  });
});
