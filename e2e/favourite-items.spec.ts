import { expect, test } from '@playwright/test';
import { putSettings, readSettings, tileOrder } from './controls-helpers';
import { api, makeItem, openTill, ownerInApp } from './till-tax-helpers';

/**
 * Favourite items (FND-304, backend batch B3b, the website's half): a company setting, off for every company until it is ticked. While it is off the Favourite box is not on the stock card and the till
 * lists items as it always has; while it is on the box is there and the till lists the items marked Favourite first. Switching it off keeps the marks already made. A save from a screen that does not
 * know the setting leaves it as it is.
 */
async function isFavourite(page: Parameters<typeof api>[0], name: string): Promise<boolean | null> {
  const found = (await api(page, 'GET', `/api/v1/inventory/items?search=${encodeURIComponent(name)}&pageSize=20`)).body.result.items as { name: string; isFavorite: boolean | null }[];
  return found.find((i) => i.name === name)!.isFavorite;
}

test.describe('Favourite items', () => {
  test('the switch starts off, the stock card shows the Favourite box and the till lists favourites first only while it is on, and switching it off keeps the marks', async ({ page }) => {
    test.setTimeout(300_000);
    await ownerInApp(page);
    await makeItem(page, 'Apple', 100);
    await makeItem(page, 'Zucchini', 100);

    // It starts off: the card has no Favourite box, and the till lists the items as it always has.
    expect((await readSettings(page))['useFavouriteItems']).toBe(false);
    await page.goto('/app/inventory/items');
    await page.getByTestId('item-edit-Zucchini').click();
    await expect(page.getByTestId('item-name')).toHaveValue('Zucchini');
    await expect(page.getByTestId('item-block-discount')).toBeVisible();                   // the card is open and its sale settings are there ...
    await expect(page.getByTestId('item-favorite')).toHaveCount(0);                        // ... without the Favourite box
    await page.getByTestId('sc-close').click();

    // Ticked on the settings screen and saved: it is kept.
    await page.goto('/app/settings/operations');
    await expect(page.getByTestId('use-favourites')).not.toBeChecked();
    await page.getByTestId('use-favourites').check();
    await page.getByTestId('settings-save').click();
    await expect(page.getByTestId('settings-msg')).toHaveText('Saved.');
    await page.reload();
    await expect(page.getByTestId('use-favourites')).toBeChecked();

    // The box is on the card now; Zucchini is marked.
    await page.goto('/app/inventory/items');
    await page.getByTestId('item-edit-Zucchini').click();
    await page.getByTestId('item-favorite').check();
    await page.getByTestId('item-save').click();
    await expect(page.getByTestId('stock-card')).toHaveCount(0);
    expect(await isFavourite(page, 'Zucchini')).toBe(true);
    expect(await isFavourite(page, 'Apple')).toBe(false);

    // The till lists Zucchini first, Apple after it.
    await openTill(page);
    await expect(page.getByTestId('product-Zucchini')).toBeVisible();
    const on = await tileOrder(page);
    expect(on.indexOf('Zucchini'), on.join(', ')).toBeGreaterThanOrEqual(0);
    expect(on.indexOf('Zucchini')).toBeLessThan(on.indexOf('Apple'));

    // Unticked on the settings screen and saved, the order is as it was, the box is gone from the card, and the mark is kept.
    await page.goto('/app/settings/operations');
    await page.getByTestId('use-favourites').uncheck();
    await page.getByTestId('settings-save').click();
    await expect(page.getByTestId('settings-msg')).toHaveText('Saved.');
    expect((await readSettings(page))['useFavouriteItems']).toBe(false);
    await page.goto('/app/pos');                                                           // the till reads the setting when it opens
    await expect(page.getByTestId('product-Apple')).toBeVisible();
    const off = await tileOrder(page);
    expect(off.indexOf('Apple'), off.join(', ')).toBeGreaterThanOrEqual(0);
    expect(off.indexOf('Apple')).toBeLessThan(off.indexOf('Zucchini'));
    await page.goto('/app/inventory/items');
    await page.getByTestId('item-edit-Zucchini').click();
    await expect(page.getByTestId('item-name')).toHaveValue('Zucchini');
    await expect(page.getByTestId('item-favorite')).toHaveCount(0);
    await page.getByTestId('sc-close').click();
    expect(await isFavourite(page, 'Zucchini')).toBe(true);

    // A save that leaves the setting out (an older screen, a phone before this change) never switches it on or off.
    expect((await putSettings(page, { useFavouriteItems: true })).status).toBe(200);
    expect((await putSettings(page, { discountApprovalPercent: 5 }, ['useFavouriteItems'])).status).toBe(200);
    expect((await readSettings(page))['useFavouriteItems']).toBe(true);
    expect((await putSettings(page, { useFavouriteItems: false }, [])).status).toBe(200);
    expect((await putSettings(page, {}, ['useFavouriteItems'])).status).toBe(200);
    expect((await readSettings(page))['useFavouriteItems']).toBe(false);

    // Every change is on the Activity log, in plain words.
    await page.goto('/app/staff');
    await page.getByRole('tab', { name: 'Activity log' }).click();
    await page.getByTestId('audit-filter').selectOption('settings.');
    await expect(page.getByTestId('audit-table')).toContainText('settings.favourite_items.changed');
    await expect(page.getByTestId('audit-table').getByTestId('audit-words').first()).toHaveText('Use of favourite items was switched on or off');
  });
});
