import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { addPinStaff, personOnTheirOwnScreen } from './controls-helpers';
import { PASSWORD, choose } from './helpers';
import { addItem, stockUp } from './phone-helpers';
import { firstBranchId, itemFigures, roleOf, setSecondLimit } from './second-person-helpers';
import { api, ownerInApp } from './till-tax-helpers';

/**
 * W12, backend B7: stock added above the company's second-person limit (FND-167). Such an adjustment is not applied: it waits, as typed, for somebody other than the person who asked (the owner included), who needs the
 * right to approve stock takes as well as the adjustment approval. The history says so ("Waiting for a second person", until when), the maker's row offers "Another person confirms" (a staff code and PIN, or an e-mail and
 * password, typed at the maker's screen and kept nowhere) and Cancel, another person's row offers Confirm and Turn down (a reason of at least 3 characters). Taking stock off is never held. Everything is against the real server.
 */

type Pg = import('@playwright/test').Page;

/** Asks for `qty` more of the item on the Stock Qty Adjustments screen, as whoever is signed in there; answers the sentence the form shows. */
async function ask(page: Pg, item: string, qty: string): Promise<string> {
  await page.goto('/app/inventory/adjustments');
  await page.waitForLoadState('networkidle');
  await choose(page, 'adjust-item', item);
  await page.getByTestId('adjust-qty').fill(qty);
  await choose(page, 'adjust-reason', 'Count correction');
  await page.getByTestId('adjust-submit').click();
  await expect(page.getByTestId('adjust-message')).toBeVisible();
  return (await page.getByTestId('adjust-message').innerText()).trim();
}

/** The id of the adjustment with this number. */
async function idOf(page: Pg, number: number): Promise<string> {
  const list = await api(page, 'GET', `/api/v1/inventory/adjustment-requests?branchId=${await firstBranchId(page)}&pageSize=50`);
  const found = (list.body.result.items as { id: string; number: number }[]).find((i) => i.number === number);
  expect(found, `adjustment ${number} is in the history`).toBeTruthy();
  return found!.id;
}

/** The number of the newest adjustment in the history. */
async function newest(page: Pg): Promise<number> {
  const list = await api(page, 'GET', `/api/v1/inventory/adjustment-requests?branchId=${await firstBranchId(page)}&pageSize=50`);
  const items = list.body.result.items as { number: number }[];
  return Math.max(...items.map((i) => i.number));
}

test.describe('Stock added above the limit waits for a second person', () => {
  test('the form says it waits, the history says why and until when, another person confirms or turns it down, and the maker cannot, with their own details or any other', async ({ page, browser }) => {
    test.setTimeout(540_000);
    const who = await ownerInApp(page);
    await addItem(page, 'Tonic Crate', '50');
    await stockUp(page, 'Tonic Crate', '10');
    const confirmerCode = await addPinStaff(page, 'Cleo Confirmer', await roleOf(page, 'Stock confirmer', ['inventory.view', 'inventory.stock.adjust.approve', 'inventory.stocktake.approve']), '4826');
    const clerkCode = await addPinStaff(page, 'Cole Clerk', await roleOf(page, 'Stock clerk', ['inventory.view', 'inventory.stock.adjust']), '7391');
    const branch = await firstBranchId(page);

    // A limit of 100 and stock worth nothing yet: adding it needs nobody, as before.
    await setSecondLimit(page, 100);
    expect(await ask(page, 'Tonic Crate', '2')).toBe('Done. Stock was updated.');
    expect((await itemFigures(page, 'Tonic Crate')).onHand).toBe(12);

    // A limit of 0 means every addition waits. The form says so, and nothing moves.
    await setSecondLimit(page, 0);
    const sent = await ask(page, 'Tonic Crate', '5');
    expect(sent).toContain('Sent for a second person to confirm. Stock does not change until someone else confirms it');
    expect(sent).toContain('7 days');
    const n1 = await newest(page);
    await expect(page.getByTestId(`adj-status-${n1}`)).toHaveText('Waiting for a second person');
    await expect(page.getByTestId(`adj-until-${n1}`)).toContainText('until');
    expect((await itemFigures(page, 'Tonic Crate')).onHand, 'nothing moved').toBe(12);
    // Taking stock off is never held: it is applied at once.
    await page.getByTestId('adjust-qty').fill('-1');
    await page.getByTestId('adjust-submit').click();
    await expect(page.getByTestId('adjust-message')).toHaveText('Done. Stock was updated.');
    expect((await itemFigures(page, 'Tonic Crate')).onHand).toBe(11);

    // The maker (the owner) is offered no Confirm: they may ask another person to type their details, or cancel.
    await expect(page.getByTestId(`adj-approve-${n1}`)).toHaveCount(0);
    await expect(page.getByTestId(`adj-reject-${n1}`)).toHaveCount(0);
    await expect(page.getByTestId(`adj-other-${n1}`)).toBeVisible();

    // The clerk may ask but not confirm: they see the request, with neither button.
    const clerk = await personOnTheirOwnScreen(browser, who.slug, clerkCode, '7391');
    await clerk.page.goto('/app/inventory/adjustments');
    await expect(clerk.page.getByTestId(`adj-status-${n1}`)).toHaveText('Waiting for a second person');
    await expect(clerk.page.getByTestId(`adj-approve-${n1}`)).toHaveCount(0);
    await expect(clerk.page.getByTestId(`adj-other-${n1}`)).toHaveCount(0);
    // (Behaviour, not offered by the screen: the typed-details way to confirm goes through the route that needs the approval right, so a clerk without it cannot use it.)
    const clerkTry = await api(clerk.page, 'POST', `/api/v1/inventory/adjustment-requests/${await idOf(page, n1)}/decision`, { approve: true, note: null, authorizer: { staffCode: confirmerCode, pin: '4826' } });
    expect(clerkTry.status, 'the route asks the signed-in person for the approval right').toBe(403);
    await clerk.context.close();

    // The confirmer (another person, on their own screen) turns it down: a reason of 3 or more characters is needed, stock stays.
    const confirmer = await personOnTheirOwnScreen(browser, who.slug, confirmerCode, '4826');
    await confirmer.page.goto('/app/inventory/adjustments');
    await expect(confirmer.page.getByTestId(`adj-approve-${n1}`)).toHaveText('Confirm');
    await expect(confirmer.page.getByTestId(`adj-reject-${n1}`)).toHaveText('Turn down');
    await confirmer.page.getByTestId(`adj-reject-${n1}`).click();
    await expect(confirmer.page.getByTestId('decision-second-note')).toContainText('a second person must confirm it');
    await expect(confirmer.page.getByTestId('decision-confirm')).toBeDisabled();
    await confirmer.page.getByTestId('decision-note').fill('no');
    await expect(confirmer.page.getByTestId('decision-confirm'), 'a reason of 3 characters').toBeDisabled();
    await confirmer.page.getByTestId('decision-note').fill('Not delivered');
    await confirmer.page.getByTestId('decision-confirm').click();
    await expect(confirmer.page.getByTestId(`adj-status-${n1}`)).toHaveText('Rejected');
    expect((await itemFigures(page, 'Tonic Crate')).onHand).toBe(11);

    // A second request: the maker lets the confirmer type their details at the maker's screen. A wrong PIN is refused in words and wiped; the right one raises the stock.
    expect(await ask(page, 'Tonic Crate', '4')).toContain('Sent for a second person to confirm');
    const n2 = await newest(page);
    await page.getByTestId(`adj-other-${n2}`).click();
    await expect(page.getByTestId('decision-confirm'), 'details first').toBeDisabled();
    await page.getByTestId('auth-code').fill(confirmerCode);
    await page.getByTestId('auth-pin').fill('1111');
    await page.getByTestId('decision-confirm').click();
    await expect(page.getByTestId('decision-error')).toBeVisible();
    await expect(page.getByTestId('auth-pin'), 'a refused PIN is wiped').toHaveValue('');
    expect((await itemFigures(page, 'Tonic Crate')).onHand).toBe(11);
    // The maker typing their OWN e-mail and password is refused in words: they cannot confirm what they asked for.
    await page.getByTestId('auth-mode-password').click();
    await page.getByTestId('auth-email').fill(who.email);
    await page.getByTestId('auth-password').fill(PASSWORD);
    await page.getByTestId('decision-confirm').click();
    await expect(page.getByTestId('decision-error')).toContainText('Someone else must confirm an adjustment you requested');
    expect((await itemFigures(page, 'Tonic Crate')).onHand).toBe(11);
    await page.getByTestId('auth-mode-pin').click();
    await page.getByTestId('auth-code').fill(confirmerCode);
    await page.getByTestId('auth-pin').fill('4826');
    await page.getByTestId('decision-confirm').click();
    await expect(page.getByTestId(`adj-status-${n2}`)).toHaveText('Approved');
    expect((await itemFigures(page, 'Tonic Crate')).onHand, 'raised once another person confirmed').toBe(15);

    // A third: the confirmer confirms on their own screen, as themselves. Another person's screen offers "Somebody else is confirming it" too, which asks for the details.
    expect(await ask(page, 'Tonic Crate', '3')).toContain('Sent for a second person to confirm');
    const n3 = await newest(page);
    await confirmer.page.goto('/app/inventory/adjustments');
    await confirmer.page.getByTestId(`adj-approve-${n3}`).click();
    await expect(confirmer.page.getByTestId('auth-code'), 'as themselves, no details are asked').toHaveCount(0);
    await confirmer.page.getByTestId('decision-other').check();
    await expect(confirmer.page.getByTestId('auth-code')).toBeVisible();
    await expect(confirmer.page.getByTestId('decision-confirm')).toBeDisabled();
    await confirmer.page.getByTestId('decision-other').uncheck();
    await confirmer.page.getByTestId('decision-confirm').click();
    await expect(confirmer.page.getByTestId(`adj-status-${n3}`)).toHaveText('Approved');
    expect((await itemFigures(page, 'Tonic Crate')).onHand).toBe(18);
    await confirmer.context.close();

    // The filter has "Let go (nobody confirmed)": nothing has been let go yet, and the list says so without an error.
    await page.goto('/app/inventory/adjustments');
    await page.getByTestId('adjust-filter').selectOption('Expired');
    await expect(page.getByTestId('adjust-history')).toContainText('No adjustments yet.');
    await expect(page.locator('.sys-alert-danger')).toHaveCount(0);

    // The direct add-stock route does not take an addition above the limit: it answers in plain words and points at the screen that does.
    await setSecondLimit(page, 0);
    const item = await itemFigures(page, 'Tonic Crate');
    const direct = await api(page, 'POST', '/api/v1/inventory/adjustments', { branchId: branch, inventoryItemId: item.id, type: 'Adjustment', quantity: 2, direction: 'up', reason: 'Found', idempotencyKey: randomUUID() });
    expect(direct.status).toBe(409);
    expect(String(direct.body.message)).toContain('Submit it from Stock Qty Adjustments');
  });
});
