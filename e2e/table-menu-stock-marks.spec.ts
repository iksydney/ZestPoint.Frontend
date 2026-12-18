import { expect, test } from '@playwright/test';
import { putSettings } from './controls-helpers';
import { newContext } from './helpers';
import { stockUp } from './phone-helpers';
import { ownerInApp } from './till-tax-helpers';

/**
 * W12, backend B7 (the owner's decision of 2026-12-14): when the company switches it on, the guests' table menu says "Out of stock" or "Running low" beside an item (`stockMark`), as information only. The item is never hidden
 * and can still be asked for, because the staff decide when the order comes in. Off (as every company starts) the menu says nothing about stock. Everything is against the real server.
 */
test.describe('Stock marks on the table menu', () => {
  test('off, the guest menu says nothing about stock; on, an item that is out says so and one that is running low says so, a healthy one says nothing, and none is hidden or made unorderable', async ({ page, browser }) => {
    test.setTimeout(300_000);
    await ownerInApp(page);
    // Three items on the customer menu: Mojito has none, Gin has 3 against a re-order level of 5, Rum has 20 against 5.
    for (const [name, reorder] of [['Mojito', ''], ['Gin', '5'], ['Rum', '5']] as const) {
      await page.goto('/app/inventory/items');
      await page.getByTestId('item-new').click();
      await page.getByTestId('item-name').fill(name);
      await page.getByTestId('item-price').fill('2000');
      await page.getByTestId('item-customer-menu').check();
      if (reorder) await page.getByTestId('item-reorder').fill(reorder);
      await page.getByTestId('item-save').click();
      await expect(page.getByTestId(`item-${name}`)).toBeVisible();
    }
    await stockUp(page, 'Gin', '3');
    await stockUp(page, 'Rum', '20');
    await page.goto('/app/settings/tables');
    await page.getByTestId('table-new').click();
    await page.getByTestId('table-name').fill('T9');
    await page.getByTestId('table-save').click();
    await expect(page.getByTestId('table-row-T9')).toBeVisible();
    await page.getByTestId('table-qr-T9').click();
    const path = new URL((await page.getByTestId('table-qr-link').innerText()).trim()).pathname;
    await page.keyboard.press('Escape');

    // Off: nothing is said about stock, whatever is on the shelf.
    const guest = await newContext(browser);
    await guest.page.goto(path);
    for (const name of ['Mojito', 'Gin', 'Rum']) await expect(guest.page.getByTestId(`tp-item-${name}`)).toBeVisible();
    await expect(guest.page.getByTestId('tp-stock-mark')).toHaveCount(0);

    // On: marks beside the items that need one, and every item still on the page and orderable.
    expect((await putSettings(page, { showStockOnTableMenu: true })).status).toBe(200);
    await guest.page.reload();
    for (const name of ['Mojito', 'Gin', 'Rum']) await expect(guest.page.getByTestId(`tp-item-${name}`)).toBeVisible();
    await expect(guest.page.getByTestId('tp-item-Mojito').getByTestId('tp-stock-mark')).toHaveAttribute('data-mark', 'out');
    await expect(guest.page.getByTestId('tp-item-Mojito').getByTestId('tp-stock-mark')).toContainText('Out of stock');
    await expect(guest.page.getByTestId('tp-item-Gin').getByTestId('tp-stock-mark')).toHaveAttribute('data-mark', 'low');
    await expect(guest.page.getByTestId('tp-item-Gin').getByTestId('tp-stock-mark')).toHaveText('Running low');
    await expect(guest.page.getByTestId('tp-item-Rum').getByTestId('tp-stock-mark')).toHaveCount(0);
    for (const name of ['Mojito', 'Gin', 'Rum']) await expect(guest.page.getByTestId(`tp-add-${name}`), `${name} can still be asked for`).toBeEnabled();
    await guest.page.getByTestId('tp-add-Mojito').click();   // no options on it: one press adds it
    await expect(guest.page.getByTestId('tp-basket-count')).toHaveText('1');

    // Switched off again, the marks go.
    expect((await putSettings(page, { showStockOnTableMenu: false })).status).toBe(200);
    await guest.page.reload();
    await expect(guest.page.getByTestId('tp-item-Mojito')).toBeVisible();
    await expect(guest.page.getByTestId('tp-stock-mark')).toHaveCount(0);
    await guest.context.close();
  });
});
