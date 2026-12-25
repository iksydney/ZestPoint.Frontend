import { Page, expect, test } from '@playwright/test';
import { addPinStaff, pinSignIn, roleIdOf } from './controls-helpers';
import { newContext, openPos, registerViaUi } from './helpers';
import { roleOf } from './second-person-helpers';

/**
 * W12, backend B7/B8 (FND-084.3): a ticket a bar man has TAKEN can be taken over by a person who may approve voids (`pos.void.approve`), so a ticket never stays with somebody who has gone. The Bar Orders screen offers
 * "Take over" on a Taken ticket that is somebody else's, to that person only; the ticket becomes theirs, and the bar man who had it is told ("Your order was taken over"). A bar man without the void right is not offered it.
 * (The seeded Supervisor role has the void right but not the bar right, so it cannot open Bar Orders at all: FND-335, an owner decision, not worked around here.) Everything is against the real server and its live hub.
 */

/** A nightclub (a bar-type business) that uses the bar man method, with the labelled demonstration products and stock. */
async function barWithDemoData(page: Page): Promise<{ slug: string }> {
  const who = await registerViaUi(page, { type: 'Nightclub', barManMethod: true });
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
  await page.goto('/app/settings/operations');
  await page.getByTestId('seed-demo').click();
  await expect(page.getByTestId('demo-msg')).toContainText(/loaded|already/i);
  return who;
}

test.describe('Taking over a bar ticket', () => {
  test('a person who may approve voids takes over a ticket a bar man took, the bar man is told, and another bar man is not offered the button', async ({ page, browser }) => {
    test.slow();
    const who = await barWithDemoData(page);
    const waiterCode = await addPinStaff(page, 'Wale Waiter', await roleIdOf(page, 'waiter'), '7391');
    const barmanCode = await addPinStaff(page, 'Bola Barman', await roleIdOf(page, 'bartender'), '8264');
    const otherCode = await addPinStaff(page, 'Bimpe Barman', await roleIdOf(page, 'bartender'), '4826');
    const managerCode = await addPinStaff(page, 'Mina Manager', await roleOf(page, 'Bar manager', ['pos.bar_order.fulfil', 'pos.void.approve']), '5937');

    // The waiter sends a table's drinks to the bar; Bola takes the ticket.
    const waiter = await newContext(browser);
    await pinSignIn(waiter.page, who.slug, waiterCode, '7391');
    await openPos(waiter.page);
    await expect(waiter.page.getByTestId('product-grid')).toContainText('Demo Canned Beans');
    await waiter.page.getByTestId('new-bill').click();
    await waiter.page.getByTestId('nb-kind').selectOption('Table');
    await waiter.page.getByTestId('nb-table').fill('12');
    await waiter.page.getByTestId('nb-create').click();
    await expect(waiter.page.getByTestId('current-bill')).toContainText('Table 12');
    await waiter.page.getByTestId('product-Demo Gin & Tonic').click();
    await waiter.page.getByTestId('mod-add').click();
    await waiter.page.getByTestId('send-order').click();
    await expect(waiter.page.getByTestId('bar-state-Demo Gin & Tonic')).toHaveText('waiting at the bar');

    const barman = await newContext(browser);
    await pinSignIn(barman.page, who.slug, barmanCode, '8264');
    await barman.page.goto('/app/pos/bar-orders');
    const card = barman.page.getByTestId('bar-queue').getByTestId('bar-order-Table 12');
    await card.getByTestId('bar-take').click();
    await expect(card.getByTestId('bar-status')).toHaveText('Preparing');
    await expect(card.getByTestId('bar-take-over'), 'it is their own ticket, and they have no void right').toHaveCount(0);

    // Another bar man sees whose ticket it is and is not offered Take over.
    const other = await newContext(browser);
    await pinSignIn(other.page, who.slug, otherCode, '4826');
    await other.page.goto('/app/pos/bar-orders');
    const theirs = other.page.getByTestId('bar-order-Table 12');
    await expect(theirs.getByTestId('bar-taken-by')).toHaveText('Bola Barman is preparing this.');
    await expect(theirs.getByTestId('bar-take-over'), 'a bar man without the void right').toHaveCount(0);
    await other.context.close();

    // The manager (void right and bar right) sees it and takes it over: it becomes theirs, with the buttons of a ticket in hand.
    const manager = await newContext(browser);
    await pinSignIn(manager.page, who.slug, managerCode, '5937');
    await manager.page.goto('/app/pos/bar-orders');
    const mine = manager.page.getByTestId('bar-order-Table 12');
    await expect(mine.getByTestId('bar-taken-by')).toHaveText('Bola Barman is preparing this.');
    await expect(mine.getByTestId('bar-ready')).toHaveCount(0);
    await mine.getByTestId('bar-take-over').click();
    await expect(manager.page.getByText('Taken over. The order is yours now.')).toBeVisible();
    await expect(mine.getByTestId('bar-ready')).toBeVisible();
    await expect(mine.getByTestId('bar-take-over')).toHaveCount(0);
    await expect(mine.getByTestId('bar-taken-by')).toHaveCount(0);

    // Bola's screen follows: the ticket is Mina's now, with no buttons for Bola, and Bola is told in the bell.
    await expect(card.getByTestId('bar-taken-by')).toHaveText('Mina Manager is preparing this.');
    await expect(card.getByTestId('bar-ready')).toHaveCount(0);
    await expect.poll(async () => Number((await barman.page.getByTestId('notices-bell').getAttribute('data-count')) ?? '0'), { timeout: 30_000 }).toBeGreaterThan(0);
    await barman.page.getByTestId('notices-bell').click();
    await expect(barman.page.getByTestId('notices-panel')).toContainText('Your order was taken over');

    // The manager dispatches it as any bar man would.
    await mine.getByTestId('bar-ready').click();
    await expect(manager.page.getByTestId('bar-queue-empty')).toBeVisible();
    for (const c of [waiter, barman, manager]) await c.context.close();
  });
});
