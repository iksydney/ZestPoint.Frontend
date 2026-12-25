import { Page, expect, test } from '@playwright/test';
import { importItems, registerViaUi } from './helpers';

/**
 * FND-087 item 13. The stock card's Previous and Next used to walk only the items on the page of the list the card was opened from (the lists read 200 at a
 * time and had no way to reach the rest), so in a catalogue of more than 200 items the walk stopped at the 200th. Add / Modify Stock and the Stock tab now show
 * the list a page at a time, and Previous / Next carry on across the page edges. Nothing is stubbed: 250 items are brought in through the real file import.
 */

const TOTAL = 250;
const name = (n: number): string => `Bulk Item ${String(n).padStart(3, '0')}`;

async function ownerWithManyItems(page: Page): Promise<void> {
  await registerViaUi(page);
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
  await importItems(page, TOTAL);
}

test.describe('The stock card walks the whole list, over the page edges (FND-087.13)', () => {
  test('Add / Modify Stock: Next on the 200th item opens the 201st and shows the second page, Previous comes back, and the ends of the list stop', async ({ page }) => {
    test.slow();
    await ownerWithManyItems(page);
    await page.goto('/app/inventory/items');

    await expect(page.getByTestId('items-count')).toContainText(`Showing 1 to 200 of ${TOTAL} item(s).`);
    await expect(page.getByTestId('items-table').locator('tbody tr')).toHaveCount(200);
    await expect(page.getByTestId('items-page-prev')).toBeDisabled();

    // The first item has nothing before it; walking on from the 200th goes to the second page.
    await page.getByTestId(`item-edit-${name(1)}`).click();
    await expect(page.getByTestId('item-name')).toHaveValue(name(1));
    await expect(page.getByTestId('sc-previous')).toBeDisabled();
    await page.getByTestId('sc-close').click();
    await page.getByTestId(`item-edit-${name(200)}`).click();
    await expect(page.getByTestId('item-name')).toHaveValue(name(200));
    await expect(page.getByTestId('sc-next')).toBeEnabled();
    await page.getByTestId('sc-next').click();
    await expect(page.getByTestId('item-name')).toHaveValue(name(201));
    await expect(page.getByTestId('items-count')).toContainText(`Showing 201 to ${TOTAL} of ${TOTAL} item(s).`);

    // Previous from the 201st goes back to the 200th, on the first page again.
    await page.getByTestId('sc-previous').click();
    await expect(page.getByTestId('item-name')).toHaveValue(name(200));
    await expect(page.getByTestId('items-count')).toContainText(`Showing 1 to 200 of ${TOTAL} item(s).`);

    // The last item has nothing after it. (The walk to it: Next to the second page, then the 250th.)
    await page.getByTestId('sc-next').click();
    await expect(page.getByTestId('item-name')).toHaveValue(name(201));
    await page.getByTestId('sc-close').click();
    await page.getByTestId(`item-edit-${name(TOTAL)}`).click();
    await expect(page.getByTestId('item-name')).toHaveValue(name(TOTAL));
    await expect(page.getByTestId('sc-next')).toBeDisabled();
    await expect(page.getByTestId('sc-previous')).toBeEnabled();
    await page.getByTestId('sc-close').click();

    // The page buttons reach the same list, and a new search starts again at the first page (a short list has no pages and no page buttons).
    await page.getByTestId('items-page-prev').click();
    await expect(page.getByTestId('items-count')).toContainText(`Showing 1 to 200 of ${TOTAL} item(s).`);
    await page.getByTestId('items-page-next').click();
    await expect(page.getByTestId('items-page-next')).toBeDisabled();
    await page.getByTestId('items-search').fill('Bulk Item 24');
    await page.getByTestId('items-search').press('Enter');
    await expect(page.getByTestId('items-count')).toHaveText(/^10 item\(s\)\./);
    await expect(page.getByTestId('items-page-next')).toHaveCount(0);
    await page.getByTestId(`item-edit-${name(245)}`).click();
    await expect(page.getByTestId('sc-next')).toBeEnabled();                    // within a short list the card walks it as before
    await page.getByTestId('sc-next').click();
    await expect(page.getByTestId('item-name')).toHaveValue(name(246));
    await expect(page.getByTestId('items-count')).toHaveText(/^10 item\(s\)\./);
    await page.getByTestId('sc-close').click();
    await page.getByTestId(`item-edit-${name(249)}`).click();
    await expect(page.getByTestId('sc-next')).toBeDisabled();                   // the end of the search, though 250 items exist
  });

  test('the Stock tab: the same walk over the page edge, and a search starts again at the first page', async ({ page }) => {
    test.slow();
    await ownerWithManyItems(page);
    await page.goto('/app/inventory');
    await page.getByTestId(`edit-item-${name(200)}`).click();
    await expect(page.getByTestId('item-name')).toHaveValue(name(200));
    await page.getByTestId('sc-next').click();
    await expect(page.getByTestId('item-name')).toHaveValue(name(201));
    await expect(page.getByTestId('stock-count')).toContainText(`Showing 201 to ${TOTAL} of ${TOTAL} items.`);
    await page.getByTestId('sc-previous').click();
    await expect(page.getByTestId('item-name')).toHaveValue(name(200));
    await expect(page.getByTestId('stock-count')).toContainText(`Showing 1 to 200 of ${TOTAL} items.`);
    await page.getByTestId('sc-close').click();
    await page.getByTestId('stock-page-next').click();
    await expect(page.getByTestId('stock-count')).toContainText(`Showing 201 to ${TOTAL}`);
    await page.getByTestId('stock-search').fill('Bulk Item 03');
    await expect(page.getByTestId(`item-${name(30)}`)).toBeVisible();           // back on the first page of the new search, not on page 2 of the old list
    await expect(page.getByTestId('stock-page-next')).toHaveCount(0);
  });
});
