import { Page, expect, test } from '@playwright/test';
import { importItems, registerViaUi } from './helpers';

/**
 * FND-053. The item box of a report used to be filled with the first 500 items and nothing more, so in a company with more than that an item past the
 * 500th could not be chosen at all. The box now asks the server for what is typed (the server looks in the name, part number, barcode, group and other part
 * numbers), so any item in a large catalogue can be reached. Nothing is stubbed: 520 items are brought in through the real file import, the 515th of them
 * (by name) with some opening stock, and the Items History report is asked for it.
 */

const TOTAL = 520;
const name = (n: number): string => `Bulk Item ${String(n).padStart(3, '0')}`;

async function ownerInApp(page: Page): Promise<void> {
  await registerViaUi(page);
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
}

test.describe('Report item box: a large catalogue is fully reachable (FND-053)', () => {
  test('an item past the 500th is found by typing, chosen, and the report runs for it, also after a reload', async ({ page }) => {
    test.slow();
    await ownerInApp(page);
    await importItems(page, TOTAL, { opening: { 515: '7' } });

    await page.goto('/app/inventory/reports/items-history');
    await expect(page.getByTestId('report-needs-input')).toContainText('Choose an item');

    // Opened with nothing typed, the box lists the first of them and says it is only the first.
    const box = page.getByTestId('filter-item');
    const list = page.getByTestId('filter-item-list');
    await box.click();
    await expect(list.locator('[data-value]')).toHaveCount(50);
    await expect(list.locator('[data-value]').first()).toContainText(name(1));
    await expect(page.getByTestId('filter-item-more')).toContainText(`first 50 of ${TOTAL}`);

    // Typing asks the server: the 515th item (by name) is not among the first 500 and was out of reach before.
    await box.fill(name(515));
    await expect(list.locator('[data-value]')).toHaveCount(1);
    await expect(list.locator('[data-value]').first()).toContainText(name(515));
    await expect(page.getByTestId('filter-item-more')).toHaveCount(0);            // everything that fits is shown: nothing to say
    await box.press('Enter');
    await page.getByTestId('filter-apply').click();
    await expect(page.getByTestId('report-needs-input')).toHaveCount(0);
    await expect(page.getByTestId('report-count')).toHaveText('Showing 1-1 of 1');
    await expect(page.getByTestId('report-table')).toContainText('7');
    await expect(box).toHaveValue(name(515));

    // The choice is in the address, and a reload still names the item in the box although it is not among the first 50 the box would list.
    await expect(page).toHaveURL(/itemId=/);
    await page.reload();
    await expect(page.getByTestId('report-count')).toHaveText('Showing 1-1 of 1');
    await expect(page.getByTestId('filter-item')).toHaveValue(name(515));

    // A word that fits nothing says so instead of leaving the last answer on show.
    await page.getByTestId('filter-item').click();
    await page.getByTestId('filter-item').fill('no such thing');
    await expect(page.getByTestId('filter-item-none')).toContainText("No item called 'no such thing'.");
    await expect(page.getByTestId('filter-item-list').locator('[data-value]')).toHaveCount(0);
  });

  test('several matches are listed in name order, and Enter never takes an entry from the answer before', async ({ page }) => {
    test.slow();
    await ownerInApp(page);
    await importItems(page, TOTAL, { opening: { 515: '7' } });
    await page.goto('/app/inventory/reports/items-history');

    const box = page.getByTestId('filter-item');
    const list = page.getByTestId('filter-item-list');
    await box.click();
    await box.fill('Bulk Item 51');
    // Bulk Item 510 to 519: ten of them, listed in order.
    await expect(list.locator('[data-value]')).toHaveCount(10);
    await expect(list.locator('[data-value]').first()).toContainText(name(510));
    await expect(list.locator('[data-value]').last()).toContainText(name(519));

    // Typing on at once and pressing Enter before the answer arrives chooses nothing from the old list: the box waits for the answer to the last word typed.
    await box.fill('Bulk Item 520');
    await box.press('Enter');
    await expect(list.locator('[data-value]')).toHaveCount(1);
    await expect(list.locator('[data-value]').first()).toContainText(name(520));
    await box.press('Enter');
    await page.getByTestId('filter-apply').click();
    await expect(box).toHaveValue(name(520));
    await expect(page.getByTestId('report-needs-input')).toHaveCount(0);
  });
});
