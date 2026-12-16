import { Page, expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { addPinStaff, personOnTheirOwnScreen, roleIdOf } from './controls-helpers';
import { choose } from './helpers';
import { headBranch } from './price-difference-helpers';
import { api, ownerInApp } from './till-tax-helpers';

/**
 * W11, backend B6: a batch recorded by mistake can be undone (`POST production/runs/{id}/undo`, with a reason of 3 to 300 characters). Only the person who recorded it may (403 otherwise), only within 30
 * minutes (409 after), and only while the portions it made are still on the shelf (409 once some were sold, wasted or used). The ingredients go back into stock and the portions come off; the run stays in the
 * list, marked as undone with who, when and why, and the production report leaves it out. The Production screen offers Undo on the person's own runs while the time lasts, asks for the reason, and shows the
 * server's own sentence when it refuses. Everything here is against the real server except the 30-minute refusal, which cannot be waited for and is made up.
 */

async function newItem(page: Page, name: string, price: string, cost: string, extra: Record<string, string> = {}): Promise<void> {
  await page.goto('/app/inventory/items');
  await page.getByTestId('item-new').click();
  await page.getByTestId('item-name').fill(name);
  await page.getByTestId('item-price').fill(price);
  await page.getByTestId('item-cost').fill(cost);
  for (const [testId, value] of Object.entries(extra)) await page.getByTestId(testId).fill(value);
  await page.getByTestId('item-save').click();
  await expect(page.getByTestId(`item-${name}`)).toBeVisible();
}

interface ItemRow { id: string; name: string; onHand: number }
async function itemOf(page: Page, name: string): Promise<ItemRow> {
  const list = (await api(page, 'GET', `/api/v1/inventory/items?search=${encodeURIComponent(name)}&pageSize=10`)).body.result.items as ItemRow[];
  const found = list.find((i) => i.name === name);
  expect(found, `the stock list has ${name}`).toBeTruthy();
  return found!;
}

/** A batch through the API, as the signed-in person: answers the run's id. */
async function recordRun(page: Page, itemId: string, portions: number): Promise<string> {
  const id = randomUUID();
  const made = await api(page, 'POST', '/api/v1/production/runs', { id, branchId: await headBranch(page), outputItemId: itemId, batches: 1, actualPortions: portions });
  expect(made.status, JSON.stringify(made.body).slice(0, 300)).toBeLessThan(300);
  return id;
}

/** The rows the production report lists for the runs (it leaves an undone run out). */
async function reportedRuns(page: Page): Promise<number> {
  const got = await api(page, 'GET', '/api/v1/inventory/reports/production-variance?type=runs');
  expect(got.status, JSON.stringify(got.body).slice(0, 300)).toBe(200);
  const rows = (got.body.result.rows ?? got.body.result.data ?? []) as unknown[];
  return rows.length;
}

test.describe('A batch recorded by mistake can be undone (W11)', () => {
  test('the person who recorded it undoes it with a reason: the ingredients come back, the portions go, the run is marked and left out of the report; others are refused and a batch whose portions are gone says so', async ({ page, browser }) => {
    test.setTimeout(300_000);
    const who = await ownerInApp(page);
    await newItem(page, 'Flour', '100', '1');
    await newItem(page, 'Chocolate cake', '500', '0', { 'item-portions': '8', 'item-shelf-life': '2' });
    await page.getByTestId('item-edit-Chocolate cake').click();
    await page.getByTestId('sc-tab-recipe').click();
    await page.getByTestId('batch-add').click();
    await choose(page, 'batch-item-0', 'Flour');
    await page.getByTestId('batch-qty-0').fill('500');
    await page.getByTestId('batch-save').click();
    await expect(page.getByTestId('batch-msg')).toHaveText('Batch recipe saved.');
    await page.getByTestId('sc-close').click();
    const flour = await itemOf(page, 'Flour');
    const cake = await itemOf(page, 'Chocolate cake');
    const opening = await api(page, 'POST', '/api/v1/inventory/adjustments', { branchId: await headBranch(page), inventoryItemId: flour.id, type: 'Opening', quantity: 10000, reason: 'Opening stock', idempotencyKey: `open-${randomUUID()}` });
    expect(opening.status, JSON.stringify(opening.body).slice(0, 300)).toBeLessThan(300);
    const kitchenCode = await addPinStaff(page, 'Kemi Kitchen', await roleIdOf(page, 'kitchen'), '4826');

    // Batch 1, recorded at the Production screen: 500 of flour went in and 8 portions are on the shelf.
    await page.goto('/app/inventory/production');
    await expect(page.getByTestId('production-undo-help')).toContainText('within 30 minutes');
    await choose(page, 'production-item', 'Chocolate cake');
    await page.getByTestId('production-record').click();
    await expect(page.getByTestId('run-row-1')).toContainText('Chocolate cake');
    expect((await itemOf(page, 'Flour')).onHand).toBe(9500);
    expect((await itemOf(page, 'Chocolate cake')).onHand).toBe(8);
    expect(await reportedRuns(page)).toBe(1);

    // The Undo is on the person's own run, with the time it lasts to; it asks why, and "Keep the batch" changes nothing.
    await expect(page.getByTestId('run-undo-1')).toHaveAttribute('title', /^You can undo it until \d{2}:\d{2}$/);
    await page.getByTestId('run-undo-1').click();
    await expect(page.getByTestId('undo-form')).toContainText('The ingredients go back into stock and the portions come off the shelf');
    await expect(page.getByTestId('undo-confirm')).toBeDisabled();                      // a reason is needed
    await page.getByTestId('undo-reason').fill('ab');
    await expect(page.getByTestId('undo-confirm')).toBeDisabled();                      // and at least three characters of it
    await page.getByTestId('undo-keep').click();
    await expect(page.getByTestId('undo-form')).toHaveCount(0);
    expect((await itemOf(page, 'Flour')).onHand).toBe(9500);
    await page.getByTestId('run-undo-1').click();
    await page.getByTestId('undo-reason').fill('Recorded twice by mistake');
    await page.getByTestId('undo-confirm').click();
    await expect(page.getByTestId('undo-form')).toHaveCount(0);
    await expect(page.getByText('Batch 1 undone: the ingredients are back in stock and the portions are off the shelf.').first()).toBeVisible();

    // The list says what is now true: the run stays, marked, with who and why, and has no Undo; stock is back; the report leaves it out.
    const row = page.getByTestId('run-row-1');
    await expect(row).toHaveAttribute('data-undone', 'true');
    await expect(row.getByTestId('run-undone-badge')).toHaveText('Undone');
    await expect(row.getByTestId('run-undone-note')).toContainText('Undone by Ada Obi');
    await expect(row.getByTestId('run-undone-note')).toContainText('Recorded twice by mistake');
    await expect(row.getByTestId('run-undone-note')).toContainText('Left out of the production report');
    await expect(page.getByTestId('run-undo-1')).toHaveCount(0);
    expect((await itemOf(page, 'Flour')).onHand).toBe(10000);
    expect((await itemOf(page, 'Chocolate cake')).onHand).toBe(0);
    expect(await reportedRuns(page), 'the production report leaves an undone run out').toBe(0);
    const twice = await api(page, 'POST', `/api/v1/production/runs/${(await api(page, 'GET', `/api/v1/production/runs?branchId=${await headBranch(page)}`)).body.result[0].id}/undo`, { reason: 'Again' });
    expect(twice.status, 'pressing it again is answered, not refused').toBe(200);
    expect(twice.body.message, 'the server says that nothing more happened').toBe('That run was already undone.');
    expect((await itemOf(page, 'Flour')).onHand, 'and the stock was not moved a second time').toBe(10000);
    expect((await itemOf(page, 'Chocolate cake')).onHand).toBe(0);

    // Batch 2 is the owner's; the kitchen person is not offered Undo on it and the server refuses them in words.
    const second = await recordRun(page, cake.id, 8);
    const { context, page: kitchen } = await personOnTheirOwnScreen(browser, who.slug, kitchenCode, '4826');
    await kitchen.goto('/app/inventory/production');
    await expect(kitchen.getByTestId('run-row-2')).toBeVisible();
    await expect(kitchen.getByTestId('run-undo-2'), 'a run recorded by someone else has no Undo').toHaveCount(0);
    const refused = await api(kitchen, 'POST', `/api/v1/production/runs/${second}/undo`, { reason: 'Not mine to undo' });
    expect(refused.status).toBe(403);
    expect(refused.body.message).toContain('Only the person who recorded a run can undo it.');
    await context.close();

    // Batch 3, then some of the cake is written off: the portions are no longer all on the shelf, so the server refuses and the screen shows its sentence; the run stands.
    const third = await recordRun(page, cake.id, 8);
    const waste = await api(page, 'POST', '/api/v1/inventory/adjustments', { branchId: await headBranch(page), inventoryItemId: cake.id, type: 'Waste', quantity: 15, reason: 'Dropped on the floor', idempotencyKey: `waste-${randomUUID()}` });
    expect(waste.status, JSON.stringify(waste.body).slice(0, 300)).toBeLessThan(300);
    await page.reload();
    await expect(page.getByTestId('run-row-3')).toBeVisible();
    await page.getByTestId('run-undo-3').click();
    await page.getByTestId('undo-reason').fill('Recorded by mistake');
    await page.getByTestId('undo-confirm').click();
    await expect(page.getByTestId('undo-problem')).toContainText('Some of the Chocolate cake this run made has already been sold or used, so it cannot be undone.');
    await expect(page.getByTestId('undo-problem')).toContainText('Put it right with a stock adjustment.');
    await page.getByTestId('undo-keep').click();
    await expect(page.getByTestId('run-row-3')).toHaveAttribute('data-undone', 'false');
    expect(third).toBeTruthy();

    // After the 30 minutes the server says so (made up: it cannot be waited for) and the screen shows that sentence as it came.
    const fourth = await recordRun(page, cake.id, 8);
    await page.route(new RegExp(`/api/v1/production/runs/${fourth}/undo$`), (route) => route.fulfill({
      status: 409, contentType: 'application/json',
      body: JSON.stringify({ result: null, message: 'A run can be undone within 30 minutes of recording it, and that time has passed. Put it right with a stock adjustment.', code: 'conflict', errors: null, successful: false })
    }));
    await page.reload();
    await page.getByTestId('run-undo-4').click();
    await page.getByTestId('undo-reason').fill('Too late for this one');
    await page.getByTestId('undo-confirm').click();
    await expect(page.getByTestId('undo-problem')).toContainText('that time has passed. Put it right with a stock adjustment.');
  });
});
