import { Page, expect, test } from '@playwright/test';
import { registerViaUi } from './helpers';

/**
 * Goods are received only through purchasing (owner's decision, 2026-11-22, to stop fraud): the quick "Receive goods" button is gone from the Stock Overview, and an order is received at
 * Goods Receiving, where it is checked in. (The server refuses the old quick route for everyone; that is proved by the backend tests.)
 *
 * The older Purchasing tab of the Inventory page (draft, submit, approve) is retired (owner's decision, FND-168): Purchasing, Purchase Orders does all of it, so the Inventory page has no such tab
 * and an order made there is posted, approved and opened at Goods Receiving from its own screen.
 */

async function ownerInApp(page: Page): Promise<void> {
  await registerViaUi(page);
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
}

test.describe('Goods are received only through purchasing', () => {
  test('the Stock Overview has no Receive goods button and says where goods come in; the older Purchasing tab is gone, and an approved order on Purchase Orders opens at Goods Receiving', async ({ page }) => {
    test.slow();
    await ownerInApp(page);
    await page.goto('/app/inventory/items');
    await page.getByTestId('item-new').click();
    await page.getByTestId('item-name').fill('Cola');
    await page.getByTestId('item-barcode').fill('5000281000099');
    await page.getByTestId('item-price').fill('100');
    await page.getByTestId('item-cost').fill('10');
    await page.getByTestId('item-save').click();
    await expect(page.getByTestId('item-Cola')).toBeVisible();

    // The Stock Overview: the other buttons are there, the quick receive is not, and the screen says where goods come in.
    await page.goto('/app/inventory');
    await expect(page.getByTestId('new-item')).toBeVisible();
    await expect(page.getByTestId('receive-goods')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Receive goods' })).toHaveCount(0);
    await expect(page.getByTestId('stock-receive-hint')).toContainText('Purchasing');
    await expect(page.getByTestId('stock-receive-hint')).toContainText('Goods Receiving');

    // The older Purchasing tab is gone (FND-168): the page keeps its other tabs, and nothing of the old tab is left on it.
    await expect(page.getByTestId('tab-stock')).toBeVisible();
    await expect(page.getByTestId('tab-audits')).toBeVisible();
    await expect(page.getByTestId('tab-insights')).toBeVisible();
    await expect(page.getByTestId('tab-purchasing')).toHaveCount(0);
    await expect(page.getByRole('tab', { name: 'Purchasing' })).toHaveCount(0);

    // Purchase Orders does the job: a supplier, an order, posted and approved, and then Goods Receiving, not a button that books it at once.
    await page.goto('/app/purchasing/orders/new');
    await page.waitForLoadState('networkidle');
    await page.getByTestId('po-supplier-new').click();
    await page.getByTestId('supplier-name').fill('Fresh Foods');
    await page.getByTestId('supplier-save').click();
    await expect(page.getByTestId('po-supplier-name')).toHaveText('Fresh Foods');
    await page.getByTestId('po-scan').fill('5000281000099');
    await page.getByTestId('po-scan').press('Enter');
    await expect(page.getByTestId('line-0')).toContainText('Cola');
    await page.getByTestId('line-qty-0').fill('5');
    await page.getByTestId('line-cost-0').fill('10');
    await page.getByTestId('po-post').click();
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId('po-status')).toContainText('Posted');
    await page.getByTestId('po-approve').click();
    await expect(page.getByTestId('po-status')).toContainText('Approved');

    const receive = page.getByTestId('po-receive');
    await expect(receive).toHaveAttribute('href', /\/app\/purchasing\/orders\/[0-9a-f-]+\/receive$/);
    await receive.click();
    await expect(page).toHaveURL(/\/app\/purchasing\/orders\/[0-9a-f-]+\/receive$/);
    await expect(page.getByTestId('rcv-all')).toBeVisible();

    // Nothing has been booked by looking at it: Cola still has no stock.
    await page.goto('/app/inventory');
    await expect(page.getByTestId('item-Cola').getByTestId('on-hand')).toContainText('0');
  });
});
