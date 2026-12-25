import { Page, expect, test } from '@playwright/test';
import { addPinStaff, pinSignIn, roleIdOf } from './controls-helpers';
import { newContext, openPos, registerViaUi } from './helpers';
import { api } from './till-tax-helpers';

/**
 * W13, backend B9 (FND-335): a person who may approve voids but does not work the bar's orders (the seeded Supervisor role: `pos.void.approve`, not `pos.bar_order.fulfil`) can open Bar Orders. The server lets them READ the queue
 * (every station's tickets, since they work at none) and still refuses every write but Take over and, since backend batch B11 (FND-345), Hand back of a ticket they hold. So the screen shows them the tickets and Take over, offers them no Take order,
 * Ready or Can't make, and the rest of the application does not count them as a bar man: no bell count, no pop-up prompt. A Waiter, who holds neither right, is not offered the entry. A bar man's own screen is as it was.
 * W14, backend B10 and B11: the server also tells them of every ticket's change live (FND-343), so their list follows the bar by itself (a Live badge, no Refresh needed) while still counting nothing for them; and a ticket they took over
 * can be handed back to the queue (FND-345), which is all that stays in reach: Ready and Can't make do not.
 * Everything is against the real server (the frozen export of backend commit 8f06ede, B11).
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

/** The labels of the Sell area of the menu, opened first so a hidden entry is really absent and not just folded away. */
async function sellMenu(page: Page): Promise<string[]> {
  const header = page.getByTestId('nav-group-sell');
  if ((await header.getAttribute('aria-expanded')) === 'false') await header.click();
  return page.locator('[data-group-list="sell"] a span.truncate').allInnerTexts();
}

/** The waiter's till: a new bill for a table with one Gin & Tonic, sent to the bar. */
async function sendTable(page: Page, table: string): Promise<void> {
  await page.getByTestId('new-bill').click();
  await page.getByTestId('nb-kind').selectOption('Table');
  await page.getByTestId('nb-table').fill(table);
  await page.getByTestId('nb-create').click();
  await expect(page.getByTestId('current-bill')).toContainText(`Table ${table}`);
  await page.getByTestId('product-Demo Gin & Tonic').click();
  await page.getByTestId('mod-add').click();
  await page.getByTestId('send-order').click();
  await expect(page.getByTestId('bar-state-Demo Gin & Tonic')).toHaveText('waiting at the bar');
}

test.describe('Bar Orders for a person who may only approve voids (FND-335)', () => {
  test('the Supervisor role opens Bar Orders, sees the tickets live and Take over, hands back a ticket it took over and is offered no other button, is not counted as a bar man, and a Waiter is not offered the entry', async ({ page, browser }) => {
    test.slow();
    const who = await barWithDemoData(page);
    const waiterCode = await addPinStaff(page, 'Wale Waiter', await roleIdOf(page, 'waiter'), '7391');
    const barmanCode = await addPinStaff(page, 'Bola Barman', await roleIdOf(page, 'bartender'), '8264');
    const supervisorCode = await addPinStaff(page, 'Gina Supervisor', await roleIdOf(page, 'supervisor'), '5937');

    // The waiter sends two tables' drinks to the bar; Bola takes the first one, the second waits.
    const waiter = await newContext(browser);
    await pinSignIn(waiter.page, who.slug, waiterCode, '7391');
    await openPos(waiter.page);
    await expect(waiter.page.getByTestId('product-grid')).toContainText('Demo Canned Beans');
    await sendTable(waiter.page, '12');

    const barman = await newContext(browser);
    await pinSignIn(barman.page, who.slug, barmanCode, '8264');
    await barman.page.goto('/app/pos/bar-orders');
    const bolasCard = barman.page.getByTestId('bar-queue').getByTestId('bar-order-Table 12');
    await bolasCard.getByTestId('bar-take').click();
    await expect(bolasCard.getByTestId('bar-status')).toHaveText('Preparing');
    await sendTable(waiter.page, '13');
    await expect(barman.page.getByTestId('bar-order-Table 13').getByTestId('bar-take')).toBeVisible();
    // A bar man's own screen is as it was: live, no note about looking only, and Take order on a ticket nobody has taken.
    await expect(barman.page.getByTestId('bar-screen-live')).toBeVisible();
    await expect(barman.page.getByTestId('bar-look-note')).toHaveCount(0);

    // The Supervisor finds Bar Orders in the Sell menu and opens it.
    const supervisor = await newContext(browser);
    const sp = supervisor.page;
    await pinSignIn(sp, who.slug, supervisorCode, '5937');
    expect(await sellMenu(sp), 'the Supervisor role is offered Bar Orders').toContain('Bar Orders');
    await sp.locator('[data-group-list="sell"] a', { hasText: 'Bar Orders' }).click();
    await expect(sp).toHaveURL(/\/app\/pos\/bar-orders$/);

    // The tickets, with the sentence that says what they may do and that the list is not live.
    await expect(sp.getByTestId('bar-look-note')).toContainText('You may look at the tickets, take one over');
    await expect(sp.getByTestId('bar-look-note')).toContainText('hand back one you hold');
    await expect(sp.getByTestId('bar-look-note')).toContainText('updates by itself while the badge says Live');
    await expect(sp.getByTestId('bar-screen-live'), 'the server pushes the bar\'s changes to them now: a Live badge').toHaveText('Live');
    await expect(sp.getByTestId('bar-queue-count')).toHaveText('(1 waiting, 1 being prepared)');
    const taken = sp.getByTestId('bar-queue').getByTestId('bar-order-Table 12');
    const waiting = sp.getByTestId('bar-queue').getByTestId('bar-order-Table 13');
    await expect(taken.getByTestId('bar-taken-by')).toHaveText('Bola Barman is preparing this.');
    await expect(taken.getByTestId('bar-take-over'), 'Take over, on a ticket another person is preparing').toBeVisible();
    await expect(waiting.getByTestId('bar-not-taken')).toContainText('Someone who works the bar\'s orders takes it');
    // No button that works a ticket, anywhere on the screen.
    for (const id of ['bar-take', 'bar-ready', 'bar-cant', 'bar-release']) await expect(sp.getByTestId(id), `${id} is for a person who works the bar`).toHaveCount(0);

    // They take Table 12 over: it is theirs, and they are told what they cannot do with it. Bola's screen follows.
    await taken.getByTestId('bar-take-over').click();
    await expect(sp.getByText('Taken over. The order is yours now.')).toBeVisible();
    await expect(taken.getByTestId('bar-yours-cannot-work')).toContainText('you cannot make it or send it');
    await expect(taken.getByTestId('bar-yours-cannot-work')).not.toContainText('hand it back or send it');
    await expect(taken.getByTestId('bar-take-over')).toHaveCount(0);
    // Hand back is in reach of whoever holds the ticket, with the void right alone (FND-345); Take order, Ready and Can't make are not.
    await expect(taken.getByTestId('bar-release'), 'the holder may hand it back').toHaveText('Hand back');
    for (const id of ['bar-take', 'bar-ready', 'bar-cant']) await expect(sp.getByTestId(id), `${id} is still not offered after a take over`).toHaveCount(0);
    // Not counted as a bar man: the store has read the queue by now (taking over reads it), and Table 13 is waiting at the bar, yet the bell says nothing is waiting for them and no pop-up prompt asks them to take it.
    await expect(sp.getByTestId('bar-bell'), 'the bar bell does not count the waiting ticket for them').toHaveAttribute('data-count', '0');
    await expect(sp.getByTestId('bar-prompt-title')).toHaveCount(0);
    await expect(bolasCard.getByTestId('bar-taken-by')).toHaveText('Gina Supervisor is preparing this.');

    // Their list follows the bar by itself (FND-343): a ticket sent now is there without pressing Refresh, and still rings nothing and counts for nothing in their bell.
    await sendTable(waiter.page, '14');
    await expect(sp.getByTestId('bar-order-Table 14'), 'it arrives by itself').toBeVisible();
    await expect(sp.getByTestId('bar-queue-count')).toHaveText('(2 waiting, 1 being prepared)');
    await expect(sp.getByTestId('bar-order-Table 14').getByTestId('bar-take')).toHaveCount(0);
    await expect(sp.getByTestId('bar-bell'), 'a new arrival is not counted for a person who does not work the bar').toHaveAttribute('data-count', '0');
    await expect(sp.getByTestId('bar-prompt-title'), 'and asks nothing of them').toHaveCount(0);
    // Refresh is still there for the moment the badge says Reconnecting, and pressing it reads the lists again from the server.
    const reread = sp.waitForRequest((r) => r.method() === 'GET' && /\/api\/v1\/bar-orders(\?|\/|$)/.test(r.url()), { timeout: 10_000 });
    await sp.getByTestId('bar-look-refresh').click();
    await reread;

    // They hand the ticket back: it is in the queue again for the bar, and Bola, who works the bar, can take it.
    await taken.getByTestId('bar-release').click();
    await expect(taken.getByTestId('bar-not-taken')).toBeVisible();
    await expect(taken.getByTestId('bar-yours-cannot-work')).toHaveCount(0);
    await expect(sp.getByTestId('bar-queue-count')).toHaveText('(3 waiting, 0 being prepared)');
    await expect(bolasCard.getByTestId('bar-take'), 'the bar man\'s screen has it back in the queue, to take').toBeVisible();

    // A Waiter holds neither right: no entry in the menu, and the address is refused.
    const waiterOwn = await newContext(browser);
    await pinSignIn(waiterOwn.page, who.slug, waiterCode, '7391');
    expect(await sellMenu(waiterOwn.page), 'a Waiter is not offered Bar Orders').not.toContain('Bar Orders');
    await waiterOwn.page.goto('/app/pos/bar-orders');
    await expect(waiterOwn.page).toHaveURL(/\/forbidden/);
    for (const c of [waiter, barman, supervisor, waiterOwn]) await c.context.close();
  });

  test('a role that holds only the right to approve voids (no till rights) has its list follow the bar by itself, is told what it cannot do with a ticket it took over, and hands it back', async ({ page, browser }) => {
    test.slow();
    const who = await barWithDemoData(page);
    const made = await api(page, 'POST', '/api/v1/roles', { name: 'Voids only', description: null, permissions: ['pos.void.approve'] });
    expect(made.status, JSON.stringify(made.body).slice(0, 300)).toBeLessThan(300);
    const waiterCode = await addPinStaff(page, 'Wale Waiter', await roleIdOf(page, 'waiter'), '7391');
    const barmanCode = await addPinStaff(page, 'Bola Barman', await roleIdOf(page, 'bartender'), '8264');
    const looksCode = await addPinStaff(page, 'Vic Voids', (made.body.result as { id: string }).id, '4825');

    const waiter = await newContext(browser);
    await pinSignIn(waiter.page, who.slug, waiterCode, '7391');
    await openPos(waiter.page);
    await expect(waiter.page.getByTestId('product-grid')).toContainText('Demo Canned Beans');
    await sendTable(waiter.page, '21');
    const barman = await newContext(browser);
    await pinSignIn(barman.page, who.slug, barmanCode, '8264');
    await barman.page.goto('/app/pos/bar-orders');
    await barman.page.getByTestId('bar-queue').getByTestId('bar-order-Table 21').getByTestId('bar-take').click();
    await expect(barman.page.getByTestId('bar-order-Table 21').getByTestId('bar-status')).toHaveText('Preparing');

    // Nothing but the void right: Bar Orders opens by its address, shows the ticket Bola has, and Take over.
    const looker = await newContext(browser);
    const lp = looker.page;
    await pinSignIn(lp, who.slug, looksCode, '4825');
    await lp.goto('/app/pos/bar-orders');
    await expect(lp).toHaveURL(/\/app\/pos\/bar-orders$/);
    await expect(lp.getByTestId('bar-look-note')).toBeVisible();
    const card = lp.getByTestId('bar-queue').getByTestId('bar-order-Table 21');
    await expect(card.getByTestId('bar-taken-by')).toHaveText('Bola Barman is preparing this.');
    for (const id of ['bar-take', 'bar-ready', 'bar-cant', 'bar-release']) await expect(lp.getByTestId(id), `${id} is for a person who works the bar`).toHaveCount(0);
    await expect(lp.getByTestId('bar-bell'), 'no bell, no prompts for a person who does not work the bar').toHaveCount(0);

    // The store listens for them although they work no ticket and send no order (FND-343): a ticket sent now is on their screen by itself, with the Live badge up and nothing pressed.
    await expect(lp.getByTestId('bar-screen-live')).toHaveText('Live');
    await sendTable(waiter.page, '22');
    await expect(lp.getByTestId('bar-order-Table 22'), 'it arrives by itself').toBeVisible();
    await expect(lp.getByTestId('bar-queue-count')).toHaveText('(1 waiting, 1 being prepared)');

    // Take over: the screen says what the ticket now is to them, and the bar man's screen names them.
    await card.getByTestId('bar-take-over').click();
    await expect(card.getByTestId('bar-yours-cannot-work')).toContainText('you cannot make it or send it');
    await expect(card.getByTestId('bar-take-over')).toHaveCount(0);
    await expect(card.getByTestId('bar-release')).toHaveText('Hand back');
    await expect(barman.page.getByTestId('bar-order-Table 21').getByTestId('bar-taken-by')).toHaveText('Vic Voids is preparing this.');

    // Hand back: with the void right alone the ticket goes back to the queue, for the bar man to take again (the server's gate is either right, and only the holder).
    await card.getByTestId('bar-release').click();
    await expect(card.getByTestId('bar-not-taken')).toBeVisible();
    await expect(barman.page.getByTestId('bar-order-Table 21').getByTestId('bar-take'), 'the bar man can take it again').toBeVisible();
    for (const c of [waiter, barman, looker]) await c.context.close();
  });
});
