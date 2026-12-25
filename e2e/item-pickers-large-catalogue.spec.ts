import { Page, expect, test } from '@playwright/test';
import { choose, importItems, registerViaUi } from './helpers';
import { ownerInApp, startCount } from './phone-helpers';

/**
 * FND-209. Besides the report item box (FND-053), these screens filled their item box by reading the first 500 items (the bottle audit the first 200) and filtering them
 * in the browser, so in a company with more than that an item past the 500th, by name, could not be chosen at all: Adjustments, Bin Locations (the default bin, and the
 * names of the defaults), Labels (also an item named in the link from a purchase order), Serial Numbers, Stock Take ("Add an item not on the list"), the bottle audit, Store
 * Issues, Market Runs, the recipe tab (ingredients, substitutes, the stock an option uses), the batch recipe tab and the Transfer box of the Stock tab. They now ask the
 * server for what is typed (`zp-item-select`, the remote mode of the searchable list). Nothing is stubbed: 520 items are brought in through the real file import, and the
 * item that must be reachable is made to sort after all of them ("Zulu ..."), so it is the 521st by name, where the old reads stopped at the 500th.
 *
 * One company serves the tests of the describe (making it and bringing the items in takes a minute); each test opens its own screen and a failing test does not stop the next.
 */

const TOTAL = 520;
const name = (n: number): string => `Bulk Item ${String(n).padStart(3, '0')}`;
const LATE = 'Zulu Item';             // has serial tracking and a price
const LATE_COUNT = 'Zulu Late 001';   // made after the stock take began, so it is not on the count

/** A stock item through the card, before the many are brought in (afterwards the list has pages and a new item is not on the first one). */
async function newItem(page: Page, itemName: string, fields: { price?: string; kind?: 'Ingredient'; serials?: boolean; portions?: string } = {}): Promise<void> {
  await page.goto('/app/inventory/items');
  await page.getByTestId('item-new').click();
  await page.getByTestId('item-name').fill(itemName);
  if (fields.kind) await page.getByTestId('item-kind').selectOption(fields.kind);
  if (fields.price) await page.getByTestId('item-price').fill(fields.price);
  if (fields.portions) await page.getByTestId('item-portions').fill(fields.portions);
  if (fields.serials) await page.getByTestId('item-serials').check();
  await page.getByTestId('item-save').click();
  await expect(page.getByTestId(`item-${itemName}`)).toBeVisible();
}

/** The id of an item, asked of the server the way the page does (its own session). */
async function itemIdOf(page: Page, itemName: string): Promise<string> {
  return page.evaluate(async (n) => {
    const auth = await fetch('/api/v1/auth/refresh', { method: 'POST', headers: { 'X-Requested-With': 'ZestPoint' } });
    const token = (await auth.json()).result.accessToken as string;
    const found = await fetch(`/api/v1/inventory/items?search=${encodeURIComponent(n)}&pageSize=5`, { headers: { Authorization: `Bearer ${token}` } });
    return (await found.json()).result.items[0].id as string;
  }, itemName);
}

/** Opens an item's card from the list the way a person does with a long list: search for it. */
async function openCard(page: Page, itemName: string): Promise<void> {
  await page.goto('/app/inventory/items');
  await page.getByTestId('items-search').fill(itemName);
  await page.getByTestId('items-search').press('Enter');
  await expect(page.getByTestId('items-count')).toHaveText(/^1 item\(s\)\./);                         // the list has settled on the one item: its row is not replaced under the click
  await page.getByTestId(`item-edit-${itemName}`).click();
  await expect(page.getByTestId('item-name')).toHaveValue(itemName);
}

test.describe('Item boxes in a company with more than 500 items (FND-209)', () => {
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(420_000);
    page = await browser.newPage();
    // A night club with the bar man method has the stations that Store Issues needs.
    await registerViaUi(page, { type: 'Nightclub', barManMethod: true });
    await page.getByTestId('save-continue').click();
    await expect(page.getByTestId('brand-done')).toBeVisible();
    await page.goto('/app/staff');
    await expect(page).toHaveURL(/\/app\/staff$/);
    await newItem(page, LATE, { price: '100', serials: true });
    await newItem(page, 'Zulu Dish', { price: '2000', portions: '8' });
    await newItem(page, 'Zulu Flour', { kind: 'Ingredient' });
    await newItem(page, 'Zulu Rice', { kind: 'Ingredient' });
    // The first 60 have stock, so a stock take has lines to start with, and the first 50 items by name are all on it.
    await importItems(page, TOTAL, { opening: Object.fromEntries(Array.from({ length: 60 }, (_, i) => [i + 1, '5'])) });
    await startCount(page);
    await importItems(page, 1, { prefix: 'Zulu Late' });                            // made after the count began: the 525th by name, and not on the count
  });

  test.afterAll(async () => { await page.close(); });

  test('Adjustments: an item past the 500th is found by typing, its figure is read, and read again after the adjustment', async () => {
    await page.goto('/app/inventory/adjustments');
    const adjust = page.getByTestId('adjust-item');
    await choose(page, 'adjust-item', LATE);
    await expect(page.getByTestId('adjust-expected')).toContainText('0');
    await page.getByTestId('adjust-qty').fill('5');
    await choose(page, 'adjust-reason', 'Count correction');
    await page.getByTestId('adjust-submit').click();
    await expect(page.getByTestId('adjust-message')).toContainText('Stock was updated');
    await expect(page.getByTestId('adjust-expected')).toContainText('5');
    await expect(adjust).toHaveValue(LATE);

    // Opened with nothing typed, the box lists the first 50 and says so.
    await adjust.click();
    await expect(page.getByTestId('adjust-item-list').locator('[data-value]')).toHaveCount(50);
    await expect(page.getByTestId('adjust-item-more')).toContainText(`first 50 of ${TOTAL + 5}`);
  });

  test('Bin Locations: the item is chosen for a default bin, and the defaults name their items by what the server says, also after a reload, with no item read by its id (FND-234)', async () => {
    await page.goto('/app/inventory/bins');
    await page.getByTestId('bin-new').click();
    await page.getByTestId('bin-code').fill('A1');
    await page.getByTestId('bin-name').fill('Shelf');
    await page.getByTestId('bin-save').click();
    await expect(page.getByTestId('bin-row-A1')).toBeVisible();
    await choose(page, 'default-item', LATE);
    await choose(page, 'default-bin', 'A1');
    await page.getByTestId('default-save').click();
    await expect(page.getByTestId('default-list')).toContainText(LATE);
    // The default comes with its item's name and part number: the list reads no item by its id (it used to, six at a time, and showed the id until the name arrived).
    const reads: string[] = [];
    page.on('request', (r) => { if (r.method() === 'GET' && /\/api\/v1\/inventory\/items\/[0-9a-f]{8}-[0-9a-f]{4}-/.test(r.url())) reads.push(r.url()); });
    await page.reload();
    await expect(page.getByTestId(`default-row-${LATE}`)).toContainText(LATE);
    await expect(page.getByTestId('default-list')).not.toContainText(/[0-9a-f]{8}-[0-9a-f]{4}-/);
    await page.waitForTimeout(1500);
    expect(reads, 'the defaults name their items: nothing reads an item by its id').toEqual([]);
  });

  test('Labels: chosen by typing, and an item named in the link from a purchase order is read by its id (one that cannot be read is said)', async () => {
    await page.goto('/app/inventory/reports/stock-labels');
    await choose(page, 'label-item', LATE);
    await page.getByTestId('label-add').click();
    await expect(page.getByTestId('label-rows')).toContainText(LATE);
    const id = await itemIdOf(page, LATE);
    await page.goto(`/app/inventory/reports/stock-labels?items=${id}:3,00000000-0000-4000-8000-000000000001:2`);
    await expect(page.getByTestId('label-rows')).toContainText(LATE);
    await expect(page.getByTestId('labels-error')).toContainText('1 of the items in the link could not be read');
  });

  test('Serial Numbers: the box lists exactly the items that track serials, however many items the company has, and has no cut-off line (FND-235)', async () => {
    await page.goto('/app/inventory/reports/serial-numbers');
    await page.getByTestId('serial-register').click();
    await choose(page, 'serial-item', LATE);
    await page.getByTestId('serial-list').fill('SN-1\nSN-2');
    await page.getByTestId('serial-register-save').click();
    await expect(page.getByTestId('report-table')).toContainText('SN-1');

    // With nothing typed the server lists the items that track serials, which is the one: it is there at once (it is the 525th item by name, where the old box looked at the first 500
    // and kept the ones that tracked serials, so it listed none and said only that the first 500 were looked at).
    await page.getByTestId('serial-register').click();
    await page.getByTestId('serial-item').click();
    await expect(page.getByTestId('serial-item-list').locator('[role="option"]:not([data-value=""])')).toHaveCount(1);      // the first entry of the list, "Choose an item...", is not an item
    await expect(page.getByTestId('serial-item-list')).toContainText(LATE);
    await expect(page.getByTestId('serial-item-more')).toHaveCount(0);
    await expect(page.getByText('No item has serial tracking switched on')).toHaveCount(0);
    await expect(page.getByText('were looked at for serial tracking')).toHaveCount(0);
  });

  test('Stock Take: an item that is on the count is not offered again, and one made after the count began is found by typing and added', async () => {
    await page.goto('/app/inventory/reports/stock-take');
    await page.getByTestId('take-open-1').click();
    await expect(page.getByTestId('take-status')).toHaveText('Counting');
    const extra = page.getByTestId('take-extra');
    await extra.click();
    await expect(page.getByTestId('take-extra-none')).toContainText('None of the first ones fits');          // the first 50 by name are all on the count
    await extra.fill(name(1));
    await expect(page.getByTestId('take-extra-none')).toContainText("No item called 'Bulk Item 001'.");     // it is on the count
    await choose(page, 'take-extra', LATE_COUNT);
    await expect(page.getByTestId(`line-${LATE_COUNT}`)).toBeVisible();
  });

  test('the bottle audit: the first 200 are listed, an item past them is found, and with no signal the items this device has seen can still be picked', async () => {
    await page.goto('/app/inventory');
    await page.getByTestId('tab-audits').click();
    await page.getByTestId('start-audit').click();
    await page.getByTestId('audit-station').fill('Main bar');
    await page.getByTestId('audit-shift').fill('Night');
    await page.getByTestId('audit-start').click();
    const measure = page.getByTestId('measure-item');
    await choose(page, 'measure-item', LATE_COUNT);
    await page.getByTestId('measure-qty').fill('3');
    await page.getByTestId('measure-save').click();
    await expect(page.getByTestId(`measurement-${LATE_COUNT}`)).toBeVisible();
    await measure.click();
    await expect(page.getByTestId('measure-item-list').locator('[data-value]:not([data-value=""])')).toHaveCount(200);      // (the first entry is "Choose...")
    await expect(page.getByTestId('measure-item-more')).toContainText(`first 200 of ${TOTAL + 5}`);
    await measure.press('Escape');

    // With no signal the server cannot be asked, but the items this device has already seen can still be picked: a measurement is saved on the device.
    await page.context().setOffline(true);
    try {
      await measure.click();
      await measure.fill('Zulu Late');
      await expect(page.getByTestId('measure-item-more')).toContainText('No connection');
      await expect(page.getByTestId('measure-item-list').locator('[data-value]')).toHaveCount(1);
      await expect(page.getByTestId('measure-item-list').locator('[data-value]').first()).toContainText(LATE_COUNT);
      await measure.press('Escape');
    } finally { await page.context().setOffline(false); }
  });

  test('Store Issues and Market Runs: the box on a line finds an item past the 500th', async () => {
    await page.goto('/app/inventory/issues');
    await page.getByTestId('issue-new').click();
    await choose(page, 'ask-item-0', 'Zulu Flour');
    await expect(page.getByTestId('ask-item-0')).toHaveValue('Zulu Flour');
    await page.getByTestId('ask-form').getByRole('button', { name: 'Cancel' }).click();
    await page.goto('/app/purchasing/market-runs');
    await page.getByTestId('run-new').click();
    await choose(page, 'run-item-0', 'Zulu Flour');
    await expect(page.getByTestId('run-item-0')).toHaveValue(/^Zulu Flour/);
  });

  test('the recipe tab and the batch recipe: ingredient, substitute and the stock an option uses are found past the 500th, and are named again when the card is opened again', async () => {
    test.slow();                                                              // two cards, a recipe, an option and a batch recipe: more than the usual minute on a loaded machine
    await openCard(page, 'Zulu Dish');
    await page.getByTestId('sc-tab-recipe').click();
    const tab = page.getByTestId('recipe-tab');
    await tab.getByTestId('add-ingredient').click();
    await choose(tab, 'ing-item-0', 'Zulu Flour');
    await tab.getByTestId('ing-qty-0').fill('50');
    await choose(tab, 'ing-sub-0', 'Zulu Rice');
    await tab.getByTestId('save-recipe').click();
    await expect(tab.getByTestId('recipe-msg')).toHaveText('Saved as version 1.');
    await tab.getByTestId('add-modifier').click();
    await tab.getByTestId('mod-name-0').fill('Double');
    await tab.getByTestId('mod-price-0').fill('500');
    await choose(tab, 'mod-item-0', 'Zulu Rice');
    await tab.getByTestId('save-options').click();
    await expect(tab.getByTestId('options-msg')).toHaveText('Options saved.');
    await page.getByTestId('batch-add').click();
    await choose(page, 'batch-item-0', 'Zulu Flour');
    await page.getByTestId('batch-qty-0').fill('500');
    await page.getByTestId('batch-save').click();
    await expect(page.getByTestId('batch-msg')).toHaveText('Batch recipe saved.');
    await page.getByTestId('sc-close').click();

    // None of the three is among the first 500: the substitute and the option's item come back as ids only, the ingredient with its name.
    await openCard(page, 'Zulu Dish');
    await page.getByTestId('sc-tab-recipe').click();
    await expect(page.getByTestId('ing-item-0')).toHaveValue('Zulu Flour');
    await expect(page.getByTestId('ing-sub-0')).toHaveValue('Zulu Rice');
    await expect(page.getByTestId('mod-item-0')).toHaveValue('Zulu Rice');
    await expect(page.getByTestId('batch-item-0')).toHaveValue(/^Zulu Flour \(/);
    await page.getByTestId('sc-close').click();
  });

  test('Transfer (Stock tab): the box asks the server, not only the page on screen', async () => {
    await page.goto('/app/settings/branches');
    await page.getByTestId('add-branch').click();
    await page.getByTestId('branch-name').fill('Lekki');
    await page.getByTestId('branch-code').fill('LEK');
    await page.getByTestId('save-branch').click();
    await page.getByTestId('bp-done').click();
    await expect(page.getByTestId('branch-people')).toHaveCount(0);
    await page.goto('/app/inventory');
    await page.getByRole('button', { name: 'Transfer', exact: true }).click();
    await choose(page, 'transfer-item', 'Zulu Flour');
    await expect(page.getByTestId('transfer-item')).toHaveValue('Zulu Flour');
  });
});

test.describe('The serial tracking line of Serial Numbers (FND-209)', () => {
  test('a company with no item that has serial tracking is told so, and one that has one is not', async ({ page }) => {
    await ownerInApp(page);
    await page.goto('/app/inventory/reports/serial-numbers');
    await page.getByTestId('serial-register').click();
    await expect(page.getByText('No item has serial tracking switched on')).toBeVisible();
    await page.getByTestId('serial-item').click();
    await page.getByTestId('serial-item').fill('anything');
    await expect(page.getByTestId('serial-item-none')).toContainText("No item with serial tracking called 'anything'.");
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    await newItem(page, 'Phone Handset', { price: '100', serials: true });
    await page.goto('/app/inventory/reports/serial-numbers');
    await page.getByTestId('serial-register').click();
    await expect(page.getByText('No item has serial tracking switched on')).toHaveCount(0);
    await choose(page, 'serial-item', 'Phone Handset');
  });
});
