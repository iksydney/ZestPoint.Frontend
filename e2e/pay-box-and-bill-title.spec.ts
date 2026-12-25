import { Page, expect, test } from '@playwright/test';
import { openPos, registerViaUi } from './helpers';

/**
 * Two small faults in the till (2026-11-24).
 *
 *  - FND-101 part 1: typing a smaller Amount in a single cash payment left "Cash handed over" at the full balance, so the pay box showed change that was
 *    not owed (the owner's screenshot: balance 31,815.00, amount typed 18,000, change shown 13,815.00). The payment recorded was right; the figure on screen
 *    misled. "Cash handed over" now follows the amount when the amount is typed (as it already followed the tip), and a larger figure typed for the cash
 *    handed over still gives change. The split box (part 2 of FND-101, the owner's decision) is not touched.
 *  - FND-156: the line under a bill's title joined its parts with a space before every comma ("Table , Table 4"). The parts are now joined with ", ", and a bill
 *    that shows its table does not also say its kind (owner's decision, 2026-11-24): "Table 4, Ada Obi", not "Table, Table 4, Ada Obi". A bill with no table keeps its kind ("Tab, Ada Obi").
 */

async function ownerWithSoda(page: Page): Promise<void> {
  await registerViaUi(page);
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
  await page.goto('/app/inventory/items');
  await page.getByTestId('item-new').click();
  await page.getByTestId('item-name').fill('Soda');
  await page.getByTestId('item-price').fill('1000');
  await page.getByTestId('item-save').click();
  await expect(page.getByTestId('item-Soda')).toBeVisible();
}

test.describe('The pay box and the line under the bill title', () => {
  test('FND-101: typing the amount moves "Cash handed over" with it, the change is only what is really owed, and the part payment is for the amount typed', async ({ page }) => {
    test.slow();
    await ownerWithSoda(page);
    await openPos(page);
    await page.getByTestId('new-bill').click();
    await page.getByTestId('nb-label').fill('Part pay');
    await page.getByTestId('nb-create').click();
    for (let i = 0; i < 3; i++) await page.getByTestId('product-Soda').click();
    await expect(page.getByTestId('line-Soda').getByTestId('line-qty')).toHaveValue('3');

    await page.getByTestId('pay').click();
    await expect(page.getByTestId('pay-due')).toContainText('3,000.00');
    await expect(page.getByTestId('pay-amount')).toHaveValue('3000');
    await expect(page.getByTestId('pay-tendered')).toHaveValue('3000');

    // A smaller amount typed: the cash handed over follows, and no change is shown that is not owed.
    await page.getByTestId('pay-amount').fill('1800');
    await expect(page.getByTestId('pay-tendered')).toHaveValue('1800');
    await expect(page.getByTestId('pay-change')).toContainText('0.00');
    await expect(page.getByTestId('pay-change')).not.toContainText('1,200.00');

    // More cash handed over than the amount: that is change, as before.
    await page.getByTestId('pay-tendered').fill('2000');
    await expect(page.getByTestId('pay-change')).toContainText('200.00');

    // The amount changed again: the cash handed over follows it again.
    await page.getByTestId('pay-amount').fill('1500');
    await expect(page.getByTestId('pay-tendered')).toHaveValue('1500');
    await expect(page.getByTestId('pay-change')).toContainText('0.00');
    await expect(page.getByTestId('pay-change')).not.toContainText('200.00');

    // What is recorded is the amount typed, and the rest is still to pay.
    await page.getByTestId('pay-confirm').click();
    await expect(page.getByTestId('bill-status')).toHaveText('PartiallyPaid');
    await expect(page.getByTestId('bill-balance')).toContainText('1,500.00');

    // The split box is unchanged: its parts still start equal and add up.
    await page.getByTestId('pay').click();
    await page.getByTestId('split-2').click();
    await expect(page.getByTestId('part-amount-0')).toHaveValue('750');
    await expect(page.getByTestId('part-amount-1')).toHaveValue('750');
  });

  test('FND-156: the line under a bill\'s title joins its parts with a comma and no stray space, and a table bill says its table and not its kind', async ({ page }) => {
    test.slow();
    await ownerWithSoda(page);
    await openPos(page);

    // A table bill with no name: the table and who opened it. The kind ("Table") is not said as well as the table's own name.
    await page.getByTestId('new-bill').click();
    await page.getByTestId('nb-kind').selectOption('Table');
    await page.getByTestId('nb-table').fill('4');
    await page.getByTestId('nb-create').click();
    await expect(page.getByTestId('current-bill')).toContainText('Table 4');
    await expect(page.getByTestId('bill-subtitle')).toHaveText('Table 4, Ada Obi');

    // A bill with a name and no table: no empty part, no stray comma, and the kind is still said because there is no table to say.
    await page.getByTestId('new-bill').click();
    await page.getByTestId('nb-label').fill('Walk-in');
    await page.getByTestId('nb-create').click();
    await expect(page.getByTestId('current-bill')).toContainText('Walk-in');
    await expect(page.getByTestId('bill-subtitle')).toHaveText('Tab, Ada Obi');
  });
});
