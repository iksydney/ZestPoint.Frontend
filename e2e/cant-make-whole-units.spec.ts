import { Browser, Page, expect, test } from '@playwright/test';
import { CantGroup, shareCantMake, stepOf, wholeUnitsProblem } from '../src/app/core/cant-make';
import { Registered, choose, newContext, openPos, registerViaUi } from './helpers';
import { pinSignIn } from './refund-helpers';

/**
 * The Can't make box stops a fraction of an item sold in whole units before it is sent (FND-099 item 7, the website's half of FND-276). The ticket's item says it (`blockQtyFractions`): the box's
 * numbers step in whole numbers, a choice that would hand back PART of a unit is refused on screen in words and nothing is sent, and handing back the whole of a line is never stopped. The
 * server still refuses a fraction (`errors.parts`); that path is walked in items-import-and-collation.spec.ts with tickets that do not carry the flag (a server before 2026-11-27).
 * The phone's box does the same, in the same words.
 */

const SENTENCE = 'is sold in whole units only. Choose a whole number of them, or all.';

// ---- The working-out, with no browser ------------------------------------------------------------------------------------------------------------------------------------------

const line = (key: string, items: readonly [string, number, boolean][]): CantGroup => ({
  key, quantity: items.reduce((n, i) => Math.round((n + i[1]) * 1000) / 1000, 0), ids: items.map(([id, quantity, wholeOnly]) => ({ id, quantity, name: 'Tin', wholeOnly }))
});

test.describe('The Can\'t make box: the working-out (pure checks, no browser)', () => {
  test('a part of a unit of an item sold in whole units only is a problem; a part of an item that allows fractions, and the whole of any item, are not', () => {
    const whole = [line('tin', [['a', 3, true]])];
    expect(wholeUnitsProblem(whole, { tin: 1.5 })).toBe(`Tin ${SENTENCE}`);
    expect(wholeUnitsProblem(whole, { tin: 0.5 })).toBe(`Tin ${SENTENCE}`);
    expect(wholeUnitsProblem(whole, { tin: 2 })).toBeNull();                       // a whole number of them (a part of the item, but a whole number of units)
    expect(wholeUnitsProblem(whole, { tin: 3 })).toBeNull();                       // all of it
    expect(wholeUnitsProblem(whole, { tin: 0 })).toBeNull();                       // none of it
    expect(wholeUnitsProblem([line('tin', [['a', 3, false]])], { tin: 1.5 })).toBeNull();   // an item that allows fractions
    expect(wholeUnitsProblem([line('tin', [['a', 3, true]])], {})).toBeNull();     // nothing chosen
  });

  test('the whole of a line is never stopped, a line made before the item was set to whole units included, and a part of it is looked at per item as it is shared', () => {
    const odd = [line('tin', [['a', 2.5, true]])];                                  // a line of 2.5 made while the item still allowed fractions
    expect(wholeUnitsProblem(odd, { tin: 2.5 })).toBeNull();                       // all of it divides nothing
    expect(wholeUnitsProblem(odd, { tin: 2 })).toBeNull();                         // 2 of the 2.5 is a whole number
    expect(wholeUnitsProblem(odd, { tin: 0.5 })).toBe(`Tin ${SENTENCE}`);
    // Two items of 1.5 behind one line (3 in all): 2 chosen hands back one whole item and half of the other.
    const two = [line('tin', [['a', 1.5, true], ['b', 1.5, true]])];
    expect(shareCantMake(two, { tin: 2 })).toEqual({ itemIds: ['a'], parts: [{ itemId: 'b', quantity: 0.5 }] });
    expect(wholeUnitsProblem(two, { tin: 2 })).toBe(`Tin ${SENTENCE}`);
    expect(wholeUnitsProblem(two, { tin: 3 })).toBeNull();                         // both whole
    expect(wholeUnitsProblem(two, { tin: 1.5 })).toBeNull();                       // one whole item
    // The sentence names the item that would be divided.
    const mixed: CantGroup[] = [line('x', [['a', 2, false]]), { key: 'y', quantity: 3, ids: [{ id: 'c', quantity: 3, name: 'Bottle opener', wholeOnly: true }] }];
    expect(wholeUnitsProblem(mixed, { x: 1.5, y: 1.5 })).toBe(`Bottle opener ${SENTENCE}`);
  });

  test('a line steps in whole numbers when its items are sold in whole units only, and in any amount otherwise', () => {
    expect(stepOf(line('a', [['a', 3, true]]))).toBe(1);
    expect(stepOf(line('a', [['a', 3, false]]))).toBe('any');
    expect(stepOf(line('a', [['a', 1, false], ['b', 1, true]]))).toBe(1);
  });
});

// ---- The screens ---------------------------------------------------------------------------------------------------------------------------------------------------------------

const BEANS = 'Demo Canned Beans 400g';   // the till's product takes the stock card's name once the card is saved

async function ownerInApp(page: Page, opts: { type: string; barManMethod?: boolean; demo?: boolean }): Promise<Registered> {
  const who = await registerViaUi(page, { type: opts.type, barManMethod: opts.barManMethod });
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
  if (opts.demo) {
    await page.goto('/app/settings/operations');
    await page.getByTestId('seed-demo').click();
    await expect(page.getByTestId('demo-msg')).toContainText(/loaded|already/i);
  }
  return who;
}

async function addPinStaff(page: Page, name: string, roleKey: string, pin: string): Promise<string> {
  await page.goto('/app/staff');
  await page.getByTestId('add-staff').click();
  await page.getByTestId('new-name').fill(name);
  await page.getByTestId('new-pin').fill(pin);
  await page.getByTestId(`new-role-${roleKey}`).check();
  await page.getByTestId('create-staff').click();
  const code = (await page.getByTestId('staff-added-code').innerText()).trim();
  await page.getByTestId('staff-added-done').click();
  return code;
}

/** The "Block qty fractions" box of an item's stock card (saving the card also gives the till's product the card's name). */
async function setWholeUnits(page: Page, item: string, whole: boolean): Promise<void> {
  await page.goto('/app/inventory/items');
  await page.getByTestId(`item-edit-${item}`).click();
  if (whole) await page.getByTestId('item-block-fractions').check(); else await page.getByTestId('item-block-fractions').uncheck();
  await page.getByTestId('item-save').click();
  await expect(page.getByTestId('stock-card')).toHaveCount(0);
}

/** A table bill sent to the bar with this many of the item (typed into the row's box, as a cashier does for an odd number). */
async function sendTable(w: Page, table: string, quantity: string): Promise<void> {
  await openPos(w);
  await w.getByTestId('new-bill').click();
  await w.getByTestId('nb-kind').selectOption('Table');
  await w.getByTestId('nb-table').fill(table);
  await w.getByTestId('nb-create').click();
  await w.getByTestId(`product-${BEANS}`).click();
  const box = w.getByTestId(`line-${BEANS}`).first().getByTestId('line-qty');
  await box.fill(quantity);
  await box.press('Enter');
  await expect(box).toHaveValue(quantity);
  await w.getByTestId('send-order').click();
  await expect(w.getByTestId(`bar-state-${BEANS}`)).toHaveText(`${quantity} waiting at the bar`);
  await expect(w.getByTestId('sync-pending')).toHaveCount(0, { timeout: 30_000 });
}

/** The number of times this page asked the server to record a "can't make". */
function countCantMakeCalls(page: Page): () => number {
  let n = 0;
  page.on('request', (r) => { if (r.method() === 'POST' && /\/bar-orders\/[0-9a-f-]{36}\/cant-make$/.test(r.url())) n++; });
  return () => n;
}

async function barman(browser: Browser, slug: string, code: string): Promise<{ context: import('@playwright/test').BrowserContext; page: Page }> {
  const b = await newContext(browser);
  await pinSignIn(b.page, slug, code, '8264');
  return b;
}

test.describe('The Can\'t make box on Bar Orders and in the floating panel', () => {
  test('a part of a unit of an item sold in whole units only is refused on screen with words and nothing is sent; the numbers step in whole numbers; handing back a whole line is never stopped, a line of 1.5 included', async ({ page, browser }) => {
    test.setTimeout(420_000);
    const who = await ownerInApp(page, { type: 'Nightclub', barManMethod: true, demo: true });
    await setWholeUnits(page, BEANS, false);     // saved only to give the till's product the card's name; fractions are still allowed
    const waiterCode = await addPinStaff(page, 'Wale Waiter', 'waiter', '7391');
    const barmanCode = await addPinStaff(page, 'Bola Barman', 'bartender', '8264');

    const waiter = await newContext(browser);
    await pinSignIn(waiter.page, who.slug, waiterCode, '7391');
    // A line of 1.5 tins, sent while the item still allowed fractions; the tins are set to whole units afterwards, then two more bills of 3.
    await sendTable(waiter.page, '7', '1.5');
    await setWholeUnits(page, BEANS, true);
    await sendTable(waiter.page, '5', '3');
    await sendTable(waiter.page, '6', '3');

    const bar = await barman(browser, who.slug, barmanCode);
    const sent = countCantMakeCalls(bar.page);
    await bar.page.goto('/app/pos/bar-orders');
    const queue = bar.page.getByTestId('bar-queue');

    // ---- Bar Orders: 3 tins. ---------------------------------------------------------------------------------------------------------------------------------------------
    await queue.locator('[data-testid="bar-order-Table 5"]').getByTestId('bar-take').click();
    const five = queue.locator('[data-testid="bar-order-Table 5"][data-status="Taken"]');
    await five.getByTestId('bar-cant').click();
    const cant = five.getByTestId(`bar-cant-qty-${BEANS}`);
    await expect(cant).toHaveValue('3');
    await expect(cant).toHaveAttribute('step', '1');                                   // the number steps in whole numbers
    await expect(five.getByTestId('bar-cant-whole')).toHaveCount(0);
    await five.getByTestId('bar-cant-reason-input').fill('Only two tins left');
    await cant.fill('1.5');
    await cant.blur();
    await expect(cant).toHaveValue('1.5');                                             // what was typed is kept
    await expect(five.getByTestId('bar-cant-whole')).toHaveText(`${BEANS} ${SENTENCE}`);
    await expect(five.getByTestId('bar-cant-confirm')).toBeDisabled();
    await five.getByTestId('bar-cant-reason-input').press('Enter');                    // a browser does not submit a form whose button is disabled
    await five.getByTestId('bar-cant-form').evaluate((f) => (f as HTMLFormElement).requestSubmit());   // so the form is submitted the other way too: the box itself refuses to send it
    await expect(five.getByTestId('bar-cant-form')).toBeVisible();
    await expect(five.getByTestId('bar-cant-problem')).toHaveCount(0);                 // the server was not asked
    expect(sent()).toBe(0);
    await cant.fill('0.5');
    await cant.blur();
    await expect(five.getByTestId('bar-cant-whole')).toBeVisible();
    // None and All are whole numbers; a whole number of them goes through.
    await five.getByRole('button', { name: 'None', exact: true }).click();
    await expect(five.getByTestId('bar-cant-whole')).toHaveCount(0);
    await expect(five.getByTestId('bar-cant-confirm')).toBeDisabled();                 // nothing chosen
    await five.getByRole('button', { name: 'All', exact: true }).click();
    await expect(cant).toHaveValue('3');
    await expect(five.getByTestId('bar-cant-whole')).toHaveCount(0);
    await cant.fill('1');
    await cant.blur();
    await expect(five.getByTestId('bar-cant-whole')).toHaveCount(0);
    await expect(five.getByTestId('bar-cant-confirm')).toBeEnabled();
    await five.getByTestId('bar-cant-confirm').click();
    await expect(five.getByTestId('bar-cant-form')).toHaveCount(0);
    await expect(five.locator(`[data-testid="bar-item-${BEANS}"][data-quantity="2"]`)).toHaveCount(1);
    await expect(five.locator(`[data-testid="bar-item-${BEANS}"][data-quantity="1"]`)).toContainText("Can't make: Only two tins left");
    expect(sent()).toBe(1);

    // ---- A line of 1.5 made before the item was set to whole units: half of it is refused, the whole of it is not. ------------------------------------------------------
    await queue.locator('[data-testid="bar-order-Table 7"]').getByTestId('bar-take').click();
    const seven = queue.locator('[data-testid="bar-order-Table 7"][data-status="Taken"]');
    await seven.getByTestId('bar-cant').click();
    const odd = seven.getByTestId(`bar-cant-qty-${BEANS}`);
    await expect(odd).toHaveValue('1.5');                                              // it starts with everything marked, and that is not stopped
    await expect(seven.getByTestId('bar-cant-whole')).toHaveCount(0);
    await expect(seven.getByTestId('bar-cant-confirm')).toBeDisabled();                // only because a reason is needed
    await seven.getByTestId('bar-cant-reason-input').fill('Out of tins');
    await expect(seven.getByTestId('bar-cant-confirm')).toBeEnabled();
    await odd.fill('0.5');
    await odd.blur();
    await expect(seven.getByTestId('bar-cant-whole')).toHaveText(`${BEANS} ${SENTENCE}`);
    await expect(seven.getByTestId('bar-cant-confirm')).toBeDisabled();
    await seven.getByRole('button', { name: 'All', exact: true }).click();
    await expect(odd).toHaveValue('1.5');
    await expect(seven.getByTestId('bar-cant-whole')).toHaveCount(0);
    await seven.getByTestId('bar-cant-confirm').click();                               // the whole line goes back, fraction and all
    await expect(seven.getByTestId('bar-cant-form')).toHaveCount(0);
    await expect(queue.locator('[data-testid="bar-order-Table 7"]')).toHaveCount(0);   // nothing is left to make: the ticket leaves the bar's queue, fraction and all
    expect(sent()).toBe(2);

    // ---- The floating panel, seen from another screen: the same box, the same sentence. -----------------------------------------------------------------------------------
    await bar.page.goto('/app/dashboard');
    await expect(bar.page.getByTestId('bar-dock-button')).toBeVisible();
    await bar.page.getByTestId('bar-dock-button').click();
    const dock = bar.page.getByTestId('bar-dock');
    await dock.locator('[data-testid="bar-order-Table 6"]').getByTestId('bar-take').click();
    const six = dock.locator('[data-testid="bar-order-Table 6"][data-status="Taken"]');
    await six.getByTestId('bar-cant').click();
    const panel = six.getByTestId(`bar-cant-qty-${BEANS}`);
    await expect(panel).toHaveAttribute('step', '1');
    await six.getByTestId('bar-cant-reason-input').fill('Only two tins left');
    await panel.fill('2.5');
    await panel.blur();
    await expect(six.getByTestId('bar-cant-whole')).toHaveText(`${BEANS} ${SENTENCE}`);
    await expect(six.getByTestId('bar-cant-confirm')).toBeDisabled();
    expect(sent()).toBe(2);                                                            // nothing was sent from the panel either
    await panel.fill('2');
    await panel.blur();
    await expect(six.getByTestId('bar-cant-whole')).toHaveCount(0);
    await six.getByTestId('bar-cant-confirm').click();
    await expect(six.getByTestId('bar-cant-form')).toHaveCount(0);
    expect(sent()).toBe(3);

    await bar.context.close();
    await waiter.context.close();
  });
});

test.describe('The Can\'t make box on the Kitchen Display', () => {
  test('the same: a part of a unit of an item sold in whole units only is refused on screen, nothing is sent, and a whole number of them goes through', async ({ page }) => {
    test.setTimeout(300_000);
    await ownerInApp(page, { type: 'Nightclub', barManMethod: true });
    await page.goto('/app/settings/stations');
    await page.getByTestId('station-new').click();
    await page.getByTestId('station-name').fill('Kitchen');
    await page.getByTestId('station-save').click();
    await expect(page.getByTestId('station-row-Kitchen')).toBeVisible();
    await page.goto('/app/inventory/groups');
    await page.getByTestId('group-new').click();
    await page.getByTestId('group-name').fill('Food');
    await choose(page, 'group-station', 'Kitchen');
    await page.getByTestId('group-save').click();
    await expect(page.getByTestId('group-Food')).toBeVisible();
    await page.goto('/app/inventory/items');
    await page.getByTestId('item-new').click();
    await page.getByTestId('item-name').fill('Burger');
    await page.getByTestId('item-price').fill('3000');
    await choose(page, 'item-group', 'Food');
    await page.getByTestId('item-block-fractions').check();
    await page.getByTestId('item-save').click();
    await expect(page.getByTestId('item-Burger')).toBeVisible();

    await openPos(page);
    await expect(page.getByTestId('product-grid')).toContainText('Burger');
    await page.getByTestId('new-bill').click();
    await page.getByTestId('nb-label').fill('Order 1');
    await page.getByTestId('nb-create').click();
    for (let i = 0; i < 3; i++) await page.getByTestId('product-Burger').click();
    await expect(page.getByTestId('line-Burger').getByTestId('line-qty')).toHaveValue('3');
    await expect(page.getByTestId('send-order')).toBeEnabled();
    await page.getByTestId('send-order').dispatchEvent('click');                       // the owner is a bar man too: a prompt may float over Send
    await expect(page.getByTestId('bar-state-Burger')).toHaveText(/waiting at the kitchen|being prepared/);
    await expect(page.getByTestId('sync-pending')).toHaveCount(0, { timeout: 30_000 });

    const sent = countCantMakeCalls(page);
    await page.goto('/app/pos/kitchen');
    await choose(page, 'kds-station', 'Kitchen');
    const ticket = page.getByTestId('kitchen-ticket-Order 1');
    await ticket.getByTestId('kitchen-take').click();
    await ticket.getByTestId('kitchen-cant').click();
    const box = page.getByTestId('kitchen-cant-qty-Burger');
    await expect(box).toHaveValue('3');
    await expect(box).toHaveAttribute('step', '1');
    await page.getByTestId('kitchen-cant-reason-input').fill('Out of buns');
    await box.fill('1.5');
    await box.blur();
    await expect(box).toHaveValue('1.5');
    await expect(page.getByTestId('kitchen-cant-whole')).toHaveText(`Burger ${SENTENCE}`);
    await expect(page.getByTestId('kitchen-cant-confirm')).toBeDisabled();
    await page.getByTestId('kitchen-cant-reason-input').press('Enter');
    await page.getByTestId('kitchen-cant-form').evaluate((f) => (f as HTMLFormElement).requestSubmit());   // the form submitted the other way: the box itself refuses to send it
    await expect(page.getByTestId('kitchen-cant-form')).toBeVisible();
    await expect(page.getByTestId('kitchen-cant-problem')).toHaveCount(0);             // the server was not asked
    expect(sent()).toBe(0);
    await page.getByTestId('kitchen-cant-form').getByRole('button', { name: 'All', exact: true }).click();
    await expect(box).toHaveValue('3');
    await expect(page.getByTestId('kitchen-cant-whole')).toHaveCount(0);
    await box.fill('1');
    await box.blur();
    await expect(page.getByTestId('kitchen-cant-whole')).toHaveCount(0);
    await page.getByTestId('kitchen-cant-confirm').click();
    await expect(page.getByTestId('kitchen-cant-form')).toHaveCount(0);
    expect(sent()).toBe(1);
    await expect(page.getByTestId('allday-Burger')).toHaveText('2 x Burger');          // one was handed back, two are still to make
  });
});
