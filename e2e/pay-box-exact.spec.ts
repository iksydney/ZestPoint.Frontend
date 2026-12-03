import { expect, test } from '@playwright/test';
import { makeItem, newBill, openTill, ownerInApp, serverBill, tap, waitForSync } from './till-tax-helpers';

/**
 * The pay box on the real till does its sums in exact arithmetic (FND-265; the arithmetic itself is proved over seeded random inputs by `pay-box-math.spec.ts`). A bill of 1,234.57 is
 * the odd balance the finding named: split in 3 and in 5 every share is whole cents and the parts add up to the cent; taking a part away, typing an amount (the last part takes the
 * difference) and a tip typed with a half cent (0.285 is 0.29, as the server rounds, where the old floating rule made it 0.28) all keep adding up, and the box never shows "still to
 * share out 0.01" that is not real.
 */
test.describe('The pay box adds up exactly (FND-265)', () => {
  test('1,234.57 split in 3 and in 5 adds up to the cent, a part taken away or typed keeps it adding up, and a tip of 0.285 is 0.29', async ({ page }) => {
    test.setTimeout(300_000);
    await ownerInApp(page);
    await makeItem(page, 'Odd', 1234.57);
    await openTill(page);
    await newBill(page, 'Odd split');
    await tap(page, 'Odd');
    await expect(page.getByTestId('bill-total')).toContainText('1,234.57');
    await waitForSync(page);
    await page.getByTestId('pay').click();

    // The shares are whole cents, the first ones the larger, and the box says they add up.
    await page.getByTestId('split-3').click();
    await expect(page.getByTestId('shares')).toHaveText('Shares: 411.53 + 411.52 + 411.52');
    await expect(page.getByTestId('split-left')).toContainText('The parts add up to');
    await expect(page.getByTestId('split-left')).toContainText('1,234.57');
    await page.getByTestId('split-5').click();
    await expect(page.getByTestId('shares')).toHaveText('Shares: 246.92 + 246.92 + 246.91 + 246.91 + 246.91');
    await expect(page.getByTestId('split-left')).toContainText('The parts add up to');

    // A part taken away gives its money to the last part.
    await page.getByTestId('part-remove-4').click();
    await expect(page.getByTestId('shares')).toHaveText('Shares: 246.92 + 246.92 + 246.91 + 493.82');
    await expect(page.getByTestId('split-left')).toContainText('The parts add up to');

    // An amount typed with a half cent is rounded as the server rounds it (0.285 is 0.29), and the last part takes the difference.
    await page.getByTestId('part-amount-0').fill('0.285');
    await expect(page.getByTestId('part-amount-0')).toHaveValue('0.29');
    await expect(page.getByTestId('shares')).toHaveText('Shares: 0.29 + 246.92 + 246.91 + 740.45');
    await expect(page.getByTestId('split-left')).toContainText('The parts add up to');
    // More than the balance is said plainly, to the cent, and it cannot be confirmed.
    await page.getByTestId('part-amount-3').fill('800.45');
    await expect(page.getByTestId('split-left')).toContainText('60.00 too much');
    await expect(page.getByTestId('pay-confirm')).toBeDisabled();
    await page.getByTestId('part-amount-3').fill('740.45');
    await expect(page.getByTestId('split-left')).toContainText('The parts add up to');

    // A tip typed with a half cent: 0.29, shared out by the last part, and the parts add up to the balance and the tip.
    await page.getByTestId('split-3').click();
    await page.getByTestId('pay-tip').fill('0.285');
    await expect(page.getByTestId('shares')).toHaveText('Shares: 411.53 + 411.52 + 411.81');
    await expect(page.getByTestId('split-left')).toContainText('The parts add up to');
    await expect(page.getByTestId('split-left')).toContainText('1,234.86');
    await page.getByTestId('pay-tip').fill('0.1');
    await expect(page.getByTestId('shares')).toHaveText('Shares: 411.53 + 411.52 + 411.62');                  // 0.1 + 0.2 style sums: 411.52 + 0.10, not 411.6200000000001
    await expect(page.getByTestId('split-left')).toContainText('1,234.67');
    await page.getByTestId('pay-tip').fill('');
    await expect(page.getByTestId('shares')).toHaveText('Shares: 411.53 + 411.52 + 411.52');

    // One payment: the tip is added to the amount to collect.
    await page.getByTestId('split-off').click();
    await expect(page.getByTestId('pay-amount')).toHaveValue('1234.57');
    await page.getByTestId('pay-tip').fill('0.285');
    await expect(page.getByTestId('pay-amount')).toHaveValue('1234.86');
    await expect(page.getByTestId('pay-tendered')).toHaveValue('1234.86');
    await page.getByTestId('pay-tip').fill('');
    await expect(page.getByTestId('pay-amount')).toHaveValue('1234.57');
    // The change is what was handed over less the amount, to the cent.
    await page.getByTestId('pay-tendered').fill('1300.1');
    await expect(page.getByTestId('pay-change')).toContainText('65.53');
  });

  test('a tip typed while the bill is split is still in the amount when "One payment" goes back to one payment, and the bill is paid (FND-275)', async ({ page }) => {
    test.setTimeout(300_000);
    await ownerInApp(page);
    await makeItem(page, 'Tipped', 1000);
    await openTill(page);
    await newBill(page, 'Tip in a split');
    await tap(page, 'Tipped');
    await expect(page.getByTestId('bill-total')).toContainText('1,000.00');
    await waitForSync(page);
    await page.getByTestId('pay').click();

    // The bill is split in two, and a tip is typed while it is: the parts share it out (the last one takes it).
    await page.getByTestId('split-2').click();
    await expect(page.getByTestId('shares')).toHaveText('Shares: 500.00 + 500.00');
    await page.getByTestId('pay-tip').fill('100');
    await expect(page.getByTestId('shares')).toHaveText('Shares: 500.00 + 600.00');
    await expect(page.getByTestId('split-left')).toContainText('1,100.00');

    // Back to one payment: the amount is what is due with the tip (it used to be the balance alone, 1,000, beside a tip that was still 100), and so is the cash handed over.
    await page.getByTestId('split-off').click();
    await expect(page.getByTestId('pay-tip')).toHaveValue('100');
    await expect(page.getByTestId('pay-amount')).toHaveValue('1100');
    await expect(page.getByTestId('pay-tendered')).toHaveValue('1100');
    await expect(page.getByTestId('pay-tip-note')).toBeVisible();
    await expect(page.getByTestId('pay-change')).toContainText('0.00');

    // Paying it closes the bill, and the tip is the tip typed.
    await page.getByTestId('pay-confirm').click();
    await expect(page.getByTestId('bill-status')).toHaveText('Paid');
    await waitForSync(page);
    await expect(page.getByTestId('bill-balance')).toContainText('0.00');
    const bill = await serverBill(page, 'Tip in a split');
    expect(bill.status).toBe('Paid');
    expect(bill.amountPaid).toBe(1100);
    expect(bill.balance).toBe(0);
  });
});

