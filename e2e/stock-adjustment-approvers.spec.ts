import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { addPinStaff, personOnTheirOwnScreen, putSettings } from './controls-helpers';
import { stockUp } from './phone-helpers';
import { firstBranchId, itemFigures, roleOf, setSecondLimit } from './second-person-helpers';
import { api, ownerInApp } from './till-tax-helpers';

/**
 * W14, backend B11 (FND-341 and FND-344, the owner's answers of 2026-12-18 and 2026-12-19): who decides which kind of stock adjustment, and who can find the screen.
 * An adjustment that waits for a second person is confirmed with the right to approve stock takes ALONE; an ordinary one (the company's older approval rule) with the right to approve stock adjustments alone.
 * A person who holds the stock-take right and not `inventory.view` finds Stock Qty Adjustments in the menu and is shown only the rows they may decide, with their value; nothing on the screen calls a route that needs the view right.
 * A person who may see no value sees none. Everything is against the real server (the frozen export of backend commit 8f06ede, B11).
 */

type Pg = import('@playwright/test').Page;

/** What the clerk asks for through the screen's own route: `delta` of the item, for the first active reason. Answers the number of the new adjustment. */
async function request(page: Pg, itemId: string, delta: number): Promise<number> {
  const branchId = await firstBranchId(page);
  const reasons = (await api(page, 'GET', '/api/v1/inventory/adjustment-reasons')).body.result as { id: string; name: string }[];
  const reason = reasons.find((r) => r.name === 'Count correction')!;
  const made = await api(page, 'POST', '/api/v1/inventory/adjustment-requests', { branchId, inventoryItemId: itemId, reasonId: reason.id, quantityDelta: delta, countedQuantity: null, note: null, idempotencyKey: randomUUID() });
  expect(made.status, JSON.stringify(made.body).slice(0, 300)).toBe(200);
  expect(made.body.result.status, 'it waits, it is not applied').toBe('Pending');
  return made.body.result.number as number;
}

/** An item that costs 20 a unit (so an adjustment has a value to show), made through the items route as other specs do. */
async function makeItem(page: Pg, name: string): Promise<void> {
  const made = await api(page, 'POST', '/api/v1/inventory/items', { name, kind: 'FinishedGood', baseUnit: 'Each', sellingPrice: 50, minimumLevel: 0, reorderLevel: 0, targetDaysOfStock: 14, averageCost: 20, isActive: true });
  expect(made.status, JSON.stringify(made.body).slice(0, 300)).toBeLessThan(300);
}

/** What the server holds for the item now. */
const onHand = async (page: Pg, name: string): Promise<number> => (await itemFigures(page, name)).onHand;

/** The labels of the Stock area of the menu, opened first so a hidden entry is really absent and not just folded away. */
async function stockMenu(page: Pg): Promise<string[]> {
  const header = page.getByTestId('nav-group-stock');
  if ((await header.getAttribute('aria-expanded')) === 'false') await header.click();
  return page.locator('[data-group-list="stock"] a span.truncate').allInnerTexts();
}

test.describe('Who decides which kind of stock adjustment (FND-341, FND-344)', () => {
  test('a person who holds only the right to approve stock takes finds the screen, sees only the adjustments that wait for a second person with their value, confirms one with that right alone, and calls nothing that needs the view right', async ({ page, browser }) => {
    test.setTimeout(420_000);
    const who = await ownerInApp(page);
    await makeItem(page, 'Tonic Crate');
    await stockUp(page, 'Tonic Crate', '10');
    const clerkCode = await addPinStaff(page, 'Cole Clerk', await roleOf(page, 'Stock clerk', ['inventory.view', 'inventory.stock.adjust']), '7391');
    const takeCode = await addPinStaff(page, 'Tamsin Takes', await roleOf(page, 'Stock take approver only', ['inventory.stocktake.approve']), '4826');
    // Every addition waits for a second person (limit 0), and every other adjustment waits for approval (the older rule, a threshold of 0).
    await setSecondLimit(page, 0);
    const threshold = await putSettings(page, { adjustmentApprovalAboveValue: 0 });
    expect(threshold.status, JSON.stringify(threshold.body).slice(0, 300)).toBe(200);
    const { id: itemId } = await itemFigures(page, 'Tonic Crate');

    const clerk = await personOnTheirOwnScreen(browser, who.slug, clerkCode, '7391');
    const waiting = await request(clerk.page, itemId, 5);   // an addition: waits for a second person
    const ordinary = await request(clerk.page, itemId, -1); // a removal: waits for approval, not for a second person
    expect(await onHand(page, 'Tonic Crate'), 'nothing moved').toBe(10);

    // The person who may only confirm: the route that lists is open to them, the list of items is not.
    const take = await personOnTheirOwnScreen(browser, who.slug, takeCode, '4826');
    const refused: string[] = [];
    take.page.on('response', (r) => { if (r.url().includes('/api/v1/') && (r.status() === 401 || r.status() === 403)) refused.push(`${r.status()} ${r.url().replace(/^.*\/api\/v1\//, '')}`); });
    expect((await api(take.page, 'GET', '/api/v1/inventory/items?pageSize=5')).status, 'the list of items stays closed to the stock-take right').toBe(403);
    refused.length = 0;
    expect(await stockMenu(take.page), 'the stock-take approver finds Stock Qty Adjustments in the menu').toContain('Adjustments');
    await take.page.locator('[data-group-list="stock"] a', { hasText: 'Adjustments' }).click();
    await expect(take.page).toHaveURL(/\/app\/inventory\/adjustments$/);
    await expect(take.page.getByTestId('adjust-history')).toBeVisible();
    await expect(take.page.getByTestId(`adj-${waiting}`)).toBeVisible();
    expect(refused, 'the screen asks the server for nothing that needs the view right').toEqual([]);

    // What the server sends, and nothing else: the waiting adjustment with its value, not the ordinary one; no form, no reasons.
    await expect(take.page.getByTestId('adjust-limited-note')).toContainText('needed a second person');
    await expect(take.page.getByTestId(`adj-${ordinary}`), 'an ordinary adjustment is not theirs to decide, so the server does not send it').toHaveCount(0);
    await expect(take.page.getByTestId(`adj-status-${waiting}`)).toHaveText('Waiting for a second person');
    await expect(take.page.getByTestId(`adj-value-${waiting}`), 'the value of what they are asked to confirm: 5 at the item\'s cost of 20').toHaveText(/^\s*100\.00\s*$/);
    await expect(take.page.getByTestId('adjust-form')).toHaveCount(0);
    await expect(take.page.getByTestId('reasons-open')).toHaveCount(0);

    // They confirm with that right alone: Confirm, a note is optional, and the stock goes up.
    await expect(take.page.getByTestId(`adj-approve-${waiting}`)).toHaveText('Confirm');
    await expect(take.page.getByTestId(`adj-reject-${waiting}`)).toHaveText('Turn down');
    await take.page.getByTestId(`adj-approve-${waiting}`).click();
    await expect(take.page.getByTestId('auth-code'), 'as themselves, no other person\'s details are asked').toHaveCount(0);
    await take.page.getByTestId('decision-confirm').click();
    await expect(take.page.getByTestId(`adj-status-${waiting}`)).toHaveText('Approved');
    expect(await onHand(page, 'Tonic Crate'), 'raised once the stock-take approver confirmed it').toBe(15);
    expect(refused, 'still nothing refused after deciding').toEqual([]);

    // The server keeps the kinds apart: the ordinary adjustment is not theirs, by the route too.
    const ordinaryId = ((await api(page, 'GET', `/api/v1/inventory/adjustment-requests?branchId=${await firstBranchId(page)}&pageSize=50`)).body.result.items as { id: string; number: number }[]).find((i) => i.number === ordinary)!.id;
    const denied = await api(take.page, 'POST', `/api/v1/inventory/adjustment-requests/${ordinaryId}/decision`, { approve: true, note: null });
    expect(denied.status, 'an ordinary adjustment needs the right to approve stock adjustments').toBe(403);
    expect(await onHand(page, 'Tonic Crate')).toBe(15);

    // A person who may see no value sees none: the clerk has the view right, not a cost right.
    await clerk.page.goto('/app/inventory/adjustments');
    await expect(clerk.page.getByTestId(`adj-status-${waiting}`)).toHaveText('Approved');
    await expect(clerk.page.getByTestId(`adj-value-${waiting}`)).toHaveCount(0);
    await expect(clerk.page.getByTestId('adjust-limited-note'), 'the clerk may see every adjustment, so no note').toHaveCount(0);
    for (const c of [clerk, take]) await c.context.close();
  });

  test('a person who holds only the right to approve stock adjustments approves an ordinary adjustment, is offered no Confirm on one that waits for a second person, and confirms it only with another person\'s details', async ({ page, browser }) => {
    test.setTimeout(420_000);
    const who = await ownerInApp(page);
    await makeItem(page, 'Tonic Crate');
    await stockUp(page, 'Tonic Crate', '10');
    const clerkCode = await addPinStaff(page, 'Cole Clerk', await roleOf(page, 'Stock clerk', ['inventory.view', 'inventory.stock.adjust']), '7391');
    const adelCode = await addPinStaff(page, 'Adel Adjusts', await roleOf(page, 'Adjustment approver only', ['inventory.view', 'inventory.stock.adjust.approve']), '5937');
    const takeCode = await addPinStaff(page, 'Tamsin Takes', await roleOf(page, 'Stock take approver only', ['inventory.stocktake.approve']), '4826');
    await setSecondLimit(page, 0);
    const threshold = await putSettings(page, { adjustmentApprovalAboveValue: 0 });
    expect(threshold.status, JSON.stringify(threshold.body).slice(0, 300)).toBe(200);
    const { id: itemId } = await itemFigures(page, 'Tonic Crate');

    const clerk = await personOnTheirOwnScreen(browser, who.slug, clerkCode, '7391');
    const waiting = await request(clerk.page, itemId, 4);
    const ordinary = await request(clerk.page, itemId, -2);

    const adel = await personOnTheirOwnScreen(browser, who.slug, adelCode, '5937');
    await adel.page.goto('/app/inventory/adjustments');
    await expect(adel.page.getByTestId(`adj-status-${waiting}`)).toHaveText('Waiting for a second person');
    await expect(adel.page.getByTestId(`adj-status-${ordinary}`)).toHaveText('Waiting for approval');
    await expect(adel.page.getByTestId('adjust-limited-note'), 'they hold the view right: every adjustment is listed').toHaveCount(0);
    await expect(adel.page.getByTestId(`adj-value-${ordinary}`), 'the right to approve adjustments shows the value of every row: 2 at 20').toHaveText(/^\s*40\.00\s*$/);
    // An ordinary row: Approve and Reject, with their own right.
    await expect(adel.page.getByTestId(`adj-approve-${ordinary}`)).toHaveText('Approve');
    await expect(adel.page.getByTestId(`adj-reject-${ordinary}`)).toHaveText('Reject');
    // A row that waits for a second person: no Confirm (that is the stock-take right's), only the way of typing another person's details.
    await expect(adel.page.getByTestId(`adj-approve-${waiting}`)).toHaveCount(0);
    await expect(adel.page.getByTestId(`adj-reject-${waiting}`)).toHaveCount(0);
    await expect(adel.page.getByTestId(`adj-other-${waiting}`)).toHaveText('Another person confirms');

    await adel.page.getByTestId(`adj-approve-${ordinary}`).click();
    await adel.page.getByTestId('decision-confirm').click();
    await expect(adel.page.getByTestId(`adj-status-${ordinary}`)).toHaveText('Approved');
    expect(await onHand(page, 'Tonic Crate'), 'the removal was applied once approved').toBe(8);

    // Confirming the waiting one needs the details of a person who holds the stock-take right: nothing to tick, details first, and a person without that right is refused in words.
    await adel.page.getByTestId(`adj-other-${waiting}`).click();
    await expect(adel.page.getByTestId('decision-other'), 'there is nothing to tick: they cannot confirm as themselves').toHaveCount(0);
    await expect(adel.page.getByTestId('auth-code')).toBeVisible();
    await expect(adel.page.getByTestId('decision-confirm'), 'details first').toBeDisabled();
    await adel.page.getByTestId('auth-code').fill(clerkCode);
    await adel.page.getByTestId('auth-pin').fill('7391');
    await adel.page.getByTestId('decision-confirm').click();
    await expect(adel.page.getByTestId('decision-error'), 'the clerk may not approve stock takes').toBeVisible();
    expect(await onHand(page, 'Tonic Crate')).toBe(8);
    await adel.page.getByTestId('auth-code').fill(takeCode);
    await adel.page.getByTestId('auth-pin').fill('4826');
    await adel.page.getByTestId('decision-confirm').click();
    await expect(adel.page.getByTestId(`adj-status-${waiting}`)).toHaveText('Approved');
    expect(await onHand(page, 'Tonic Crate'), 'raised once a person with the stock-take right confirmed it').toBe(12);
    for (const c of [clerk, adel]) await c.context.close();
  });
});
