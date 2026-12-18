import { expect, test } from '@playwright/test';
import { addPinStaff, personOnTheirOwnScreen } from './controls-helpers';
import { addItem } from './phone-helpers';
import { bookDirect, firstBranchId, itemFigures, makeSupplier, roleOf, setSecondLimit } from './second-person-helpers';
import { api, ownerInApp } from './till-tax-helpers';

/**
 * W12, backend B7: goods booked without an order (FND-164). Above the company's second-person limit nothing is booked and no stock moves: the server answers 202 and the request waits, as typed, for somebody other than
 * its maker. The Goods without an order screen says so and points at where it waits (Goods Receiving); there another person with the receiving right confirms it (which books it exactly as typed), turns it down with a
 * reason, and the maker can take it back or let another person type their details at the maker's screen. The maker can never confirm, the owner included. Everything here is against the real server.
 */

interface Waiting { id: string; number: number; status: string }

async function waitingOf(page: import('@playwright/test').Page, branch: string, status = 'Waiting'): Promise<Waiting[]> {
  const got = await api(page, 'GET', `/api/v1/purchasing/direct-receipts/waiting?branchId=${branch}&status=${status}`);
  expect(got.status, JSON.stringify(got.body).slice(0, 200)).toBe(200);
  return got.body.result as Waiting[];
}

test.describe('Goods without an order wait for a second person above the limit', () => {
  test('below the limit goods are booked at once; above it they wait, the screen says where, and another person confirms, turns down or the maker takes it back', async ({ page, browser }) => {
    test.setTimeout(540_000);
    const who = await ownerInApp(page);
    await addItem(page, 'Corked Merlot', '5000', '5000281000035');
    const branch = await firstBranchId(page);
    const supplier = await makeSupplier(page, 'Walk-in Wines');
    const merlot = (await itemFigures(page, 'Corked Merlot')).id;

    // No limit: booked at once (200), as it always was. Then a limit of 100: 12 at 8 is 96, under it, and is booked at once too.
    const first = await bookDirect(page, merlot, branch, supplier, 12, 8);
    expect(first.status, JSON.stringify(first.body).slice(0, 300)).toBe(200);
    await setSecondLimit(page, 100);
    const under = await bookDirect(page, merlot, branch, supplier, 12, 8);
    expect(under.status, 'exactly or under the limit needs nobody').toBe(200);
    expect((await itemFigures(page, 'Corked Merlot')).onHand).toBe(24);

    const dockRole = await roleOf(page, 'Dock clerk', ['purchasing.receive']);
    const clerkCode = await addPinStaff(page, 'Dayo Dock', dockRole, '4826');

    // The screen: 15 at 8 is 120, above the limit. It says it was sent for a second person and shows where it waits; nothing is booked.
    await page.goto('/app/purchasing/orders');
    await page.getByTestId('po-new-direct').click();
    await page.getByTestId('po-supplier-new').click();
    await page.getByTestId('supplier-name').fill('Cellar Direct');
    await page.getByTestId('supplier-save').click();
    await expect(page.getByTestId('po-supplier-name')).toHaveText('Cellar Direct');
    await page.getByTestId('po-scan').fill('5000281000035');
    await page.getByTestId('po-scan').press('Enter');
    await page.getByTestId('line-qty-0').fill('15');
    await page.getByTestId('line-cost-0').fill('8');
    await expect(page.getByTestId('po-total')).toHaveText('120.00');
    await page.getByTestId('po-book').click();
    await page.getByTestId('po-direct-confirm').click();
    await expect(page).toHaveURL(/\/app\/purchasing\/receiving\?waiting=/);
    await expect(page.getByText('Sent for a second person to confirm. Nothing is booked yet.')).toBeVisible();
    const waiting = await waitingOf(page, branch);
    expect(waiting).toHaveLength(1);
    const n1 = waiting[0].number;
    const row1 = page.getByTestId(`waiting-${n1}`);
    await expect(row1).toBeVisible();
    await expect(row1).toHaveAttribute('data-status', 'Waiting');
    await expect(page.getByTestId(`waiting-status-${n1}`)).toHaveText('Waiting for a second person');
    await expect(page.getByTestId(`waiting-until-${n1}`)).toContainText('until');
    await expect(page.getByTestId('waiting-help')).toContainText('The person who made the booking cannot confirm it');
    expect((await itemFigures(page, 'Corked Merlot')).onHand, 'nothing was booked: no stock moved').toBe(24);
    // The maker is never offered Confirm, the owner included: they may take it back, or let another person type their details.
    await expect(page.getByTestId(`waiting-confirm-${n1}`)).toHaveCount(0);
    await expect(page.getByTestId(`waiting-refuse-${n1}`)).toHaveCount(0);
    await expect(page.getByTestId(`waiting-other-${n1}`)).toBeVisible();
    await expect(page.getByTestId(`waiting-cancel-${n1}`)).toBeVisible();
    await page.getByTestId(`waiting-lines-${n1}`).click();
    await expect(page.getByTestId(`waiting-detail-${n1}`)).toContainText('15 x Corked Merlot at 8.00');

    // A second person with the receiving right, on a screen of their own, confirms it: the goods are booked as typed and the row says where the note is.
    const clerk = await personOnTheirOwnScreen(browser, who.slug, clerkCode, '4826');
    await clerk.page.goto('/app/purchasing/receiving');
    await expect(clerk.page.getByTestId(`waiting-${n1}`)).toBeVisible();
    await expect(clerk.page.getByTestId(`waiting-other-${n1}`), 'another person confirms as themselves').toHaveCount(0);
    await clerk.page.getByTestId(`waiting-confirm-${n1}`).click();
    await clerk.page.getByTestId('waiting-confirm-go').click();
    await expect(clerk.page.getByTestId(`waiting-${n1}`)).toHaveCount(0);                       // no longer waiting
    expect((await itemFigures(page, 'Corked Merlot')).onHand, 'confirming booked the 15').toBe(39);
    await clerk.page.getByTestId('waiting-filter').selectOption('Confirmed');
    await expect(clerk.page.getByTestId(`waiting-status-${n1}`)).toHaveText('Confirmed and booked');
    await expect(clerk.page.getByTestId(`waiting-receipt-${n1}`)).toBeVisible();

    // A second booking above the limit: the maker lets another person type their own details at the maker's screen. A wrong PIN is refused in words and the PIN is wiped; the right one books it.
    const second = await bookDirect(page, merlot, branch, supplier, 15, 8);
    expect(second.status, JSON.stringify(second.body).slice(0, 300)).toBe(202);
    const n2 = (second.body.result as Waiting).number;
    await page.goto('/app/purchasing/receiving');
    await page.getByTestId(`waiting-other-${n2}`).click();
    await expect(page.getByTestId('waiting-maker-note')).toContainText('you cannot confirm it');
    await expect(page.getByTestId('waiting-confirm-go'), 'details first').toBeDisabled();
    await page.getByTestId('auth-code').fill(clerkCode);
    await page.getByTestId('auth-pin').fill('1111');
    await page.getByTestId('waiting-confirm-go').click();
    await expect(page.getByTestId('waiting-dialog-error')).toBeVisible();
    await expect(page.getByTestId('auth-pin'), 'a refused PIN is wiped').toHaveValue('');
    expect((await itemFigures(page, 'Corked Merlot')).onHand).toBe(39);
    await page.getByTestId('auth-pin').fill('4826');
    await page.getByTestId('waiting-confirm-go').click();
    await expect(page.getByTestId(`waiting-${n2}`)).toHaveCount(0);
    expect((await itemFigures(page, 'Corked Merlot')).onHand, 'booked once another person confirmed').toBe(54);

    // A third: the clerk turns it down, and a reason of 3 or more characters is needed. Nothing is booked; the maker is told why in the list.
    const third = await bookDirect(page, merlot, branch, supplier, 20, 8);
    expect(third.status).toBe(202);
    const n3 = (third.body.result as Waiting).number;
    await clerk.page.reload();
    await clerk.page.getByTestId(`waiting-refuse-${n3}`).click();
    await clerk.page.getByTestId('waiting-reason').fill('ab');
    await expect(clerk.page.getByTestId('waiting-refuse-go')).toBeDisabled();
    await clerk.page.getByTestId('waiting-reason').fill('Wrong delivery');
    await clerk.page.getByTestId('waiting-refuse-go').click();
    await expect(clerk.page.getByTestId(`waiting-${n3}`)).toHaveCount(0);
    await clerk.page.getByTestId('waiting-filter').selectOption('Refused');
    await expect(clerk.page.getByTestId(`waiting-status-${n3}`)).toHaveText('Turned down');
    await expect(clerk.page.getByTestId(`waiting-note-${n3}`)).toHaveText('Wrong delivery');
    expect((await itemFigures(page, 'Corked Merlot')).onHand).toBe(54);

    // A fourth: the maker takes it back; nothing is booked.
    const fourth = await bookDirect(page, merlot, branch, supplier, 20, 8);
    const n4 = (fourth.body.result as Waiting).number;
    await page.goto('/app/purchasing/receiving');
    await page.getByTestId(`waiting-cancel-${n4}`).click();
    await expect(page.getByTestId(`waiting-${n4}`)).toHaveCount(0);
    await page.getByTestId('waiting-filter').selectOption('Cancelled');
    await expect(page.getByTestId(`waiting-status-${n4}`)).toHaveText('Taken back');
    expect((await itemFigures(page, 'Corked Merlot')).onHand).toBe(54);
    expect((await waitingOf(page, branch)).length, 'nothing is left waiting').toBe(0);
    await clerk.context.close();
  });
});
