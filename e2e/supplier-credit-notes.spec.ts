import { Page, expect, test } from '@playwright/test';
import { registerViaUi } from './helpers';

/**
 * Payments to Suppliers shows the credit notes that are taken off what is owed (FND-197). The server's figure for a supplier is goods received, less what was paid, less the credit
 * notes for goods sent back (FND-089 item 12), and the screen showed only goods received, paid and owed, so for a supplier with a credit note the three numbers did not add up.
 * Nothing is stubbed: goods are booked in without an order, some are sent back to the supplier (a return that is posted, approved and released at Goods Receiving, which is what
 * makes the credit note), a payment is recorded, and the screen's four figures must add up.
 */

const SUPPLIER = 'Walk-in Wines';
const BARCODE = '5000281000035';

async function ownerWithMerlot(page: Page): Promise<void> {
  await registerViaUi(page);
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
  await page.goto('/app/inventory/items');
  await page.getByTestId('item-new').click();
  await page.getByTestId('item-name').fill('Corked Merlot');
  await page.getByTestId('item-barcode').fill(BARCODE);
  await page.getByTestId('item-save').click();
  await expect(page.getByTestId('item-Corked Merlot')).toBeVisible();
}

/** Twelve bottles at 8 each, booked in without an order from a new supplier: 96.00 received. */
async function goodsWithoutAnOrder(page: Page): Promise<void> {
  await page.goto('/app/purchasing/orders');
  await page.getByTestId('po-new-direct').click();
  await page.getByTestId('po-supplier-new').click();
  await page.getByTestId('supplier-name').fill(SUPPLIER);
  await page.getByTestId('supplier-save').click();
  await expect(page.getByTestId('po-supplier-name')).toHaveText(SUPPLIER);
  await page.getByTestId('po-scan').fill(BARCODE);
  await page.getByTestId('po-scan').press('Enter');
  await page.getByTestId('line-qty-0').fill('12');
  await page.getByTestId('line-cost-0').fill('8');
  await expect(page.getByTestId('po-total')).toHaveText('96.00');
  await page.getByTestId('po-book').click();
  await page.getByTestId('po-direct-confirm').click();
  await expect(page.getByTestId('grn-status')).toHaveText('Posted to stock');
}

/** Two bottles sent back: posted, approved, and released at Goods Receiving, which is when the supplier's credit note is made. */
async function sendTwoBack(page: Page): Promise<void> {
  await page.goto('/app/purchasing/orders/new?type=VendorReturn');
  await page.waitForLoadState('networkidle');
  await page.getByTestId('po-supplier-lookup').click();
  await page.getByTestId('supplier-lookup-list').getByRole('button', { name: new RegExp(SUPPLIER) }).click();
  await expect(page.getByTestId('po-supplier-name')).toHaveText(SUPPLIER);
  await page.getByTestId('po-scan').fill(BARCODE);
  await page.getByTestId('po-scan').press('Enter');
  await page.getByTestId('line-qty-0').fill('2');
  await page.getByTestId('line-cost-0').fill('8');
  await page.getByTestId('po-post').click();
  await page.getByTestId('confirm-ok').click();
  await expect(page.getByTestId('po-status')).toContainText('Posted');
  await page.getByTestId('po-approve').click();
  await expect(page.getByTestId('po-status')).toContainText('Approved');
  await page.getByTestId('po-receive').click();
  await expect(page.getByTestId('rcv-all')).toBeVisible();
  await page.getByTestId('rcv-all').click();
  await page.getByTestId('rcv-commit').click();
  await page.getByTestId('confirm-ok').click();
  await expect(page.getByTestId('grn-status')).toBeVisible();
}

const cell = (page: Page, which: 'received' | 'paid' | 'credited' | 'owed') => page.getByTestId(`bal-${which}-${SUPPLIER}`);
const figure = async (page: Page, which: 'received' | 'paid' | 'credited' | 'owed'): Promise<number> =>
  Number(((await cell(page, which).innerText()).match(/-?[\d,]+\.\d\d/)?.[0] ?? 'NaN').replace(/,/g, ''));

test.describe('Payments to Suppliers: credit notes', () => {
  test('a supplier with goods received, a payment and a credit note shows four figures that add up, and the payment dialog offers what is really owed', async ({ page }) => {
    test.setTimeout(300_000);
    await ownerWithMerlot(page);
    await goodsWithoutAnOrder(page);
    await sendTwoBack(page);

    await page.goto('/app/purchasing/payments');
    const head = page.getByTestId('pay-balances').locator('thead');
    await expect(head).toContainText('Goods received');
    await expect(head).toContainText('Paid');
    await expect(head).toContainText('Credit notes');
    await expect(head).toContainText('Owed');
    await expect(cell(page, 'received')).toContainText('96.00');
    await expect(cell(page, 'paid')).toContainText('0.00');
    await expect(cell(page, 'credited')).toContainText('16.00');
    await expect(cell(page, 'owed')).toContainText('80.00');

    // A payment of 30 is recorded; the four figures still add up: 96 - 30 - 16 = 50.
    await page.getByTestId(`pay-${SUPPLIER}`).click();
    await expect(page.getByText(/Owed:\s*\S*80\.00/)).toBeVisible();                 // what the dialog offers is what is really owed, after the credit note
    await page.getByTestId('pay-amount').fill('30');
    await page.getByTestId('pay-save').click();
    await expect(cell(page, 'paid')).toContainText('30.00');
    const [received, paid, credited, owed] = [await figure(page, 'received'), await figure(page, 'paid'), await figure(page, 'credited'), await figure(page, 'owed')];
    expect([received, paid, credited, owed]).toEqual([96, 30, 16, 50]);
    expect(received - paid - credited).toBe(owed);
  });
});
