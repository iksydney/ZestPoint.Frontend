import { Browser, Page, expect, test } from '@playwright/test';
import { Registered, newContext, openPos, registerViaUi, signInViaUi } from './helpers';

/**
 * An open till reads the catalogue again by itself (FND-105.4, owner's list of 2026-11-24). It used to read it when the branch was chosen or the page was opened, so a price changed
 * elsewhere (or by a scheduled change) stayed wrong on the tile until the page was reloaded. The server always charged the right price and the bill showed it; the tile did not.
 *
 *  - every five minutes while the till is open and online, and when the window is focused again (not more often than every thirty seconds);
 *  - a tap on the bill made while the catalogue's answer is on its way is kept: the catalogue is not the bill, and the edit counting of FND-180 is untouched;
 *  - a reload that fails leaves the catalogue on screen as it was, and does not claim it came from the device.
 *
 * The device's clock is the page's (a fake clock that runs, and is moved on for the five minutes); the server's prices and times are real.
 */

const COLA = 'Fresh Cola';
const PRODUCTS = '**/api/v1/catalog/products**';

async function ownerWithCola(page: Page): Promise<Registered> {
  const who = await registerViaUi(page);
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
  await page.goto('/app/inventory/items');
  await page.getByTestId('item-new').click();
  await page.getByTestId('item-name').fill(COLA);
  await page.getByTestId('item-price').fill('1000');
  await page.getByTestId('item-save').click();
  await expect(page.getByTestId(`item-${COLA}`)).toBeVisible();
  return who;
}

/** The price is changed by the owner on another device, as the till's tile is not told. */
async function changePriceElsewhere(browser: Browser, who: Registered, price: string): Promise<void> {
  const side = await newContext(browser);
  const p = side.page;
  await signInViaUi(p, who);
  await expect(p).toHaveURL(/\/app\//);
  await p.goto('/app/inventory/items');
  await p.getByTestId(`item-edit-${COLA}`).click();
  await p.getByTestId('item-price').fill(price);
  await p.getByTestId('item-save').click();
  await expect(p.getByTestId('item-save')).toHaveCount(0);
  await side.context.close();
}

test.describe('The till keeps its catalogue fresh', () => {
  test('FND-105.4: a price changed elsewhere reaches the tile after five minutes and when the window is focused again; a tap made meanwhile is kept; a failed reload changes nothing', async ({ page, browser }) => {
    test.setTimeout(420_000);
    const who = await ownerWithCola(page);
    await page.clock.install();
    await openPos(page);
    const tile = page.getByTestId(`product-${COLA}`);
    await expect(tile).toContainText('1,000.00');

    let reads = 0;
    let holdNext = false;
    let reached!: () => void;
    const reachedPromise = new Promise<void>((resolve) => { reached = resolve; });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let refuseNext = false;
    await page.route(PRODUCTS, async (route) => {
      reads++;
      if (refuseNext) { refuseNext = false; return route.abort('failed'); }
      if (!holdNext) return route.continue();
      holdNext = false;
      const response = await route.fetch();
      reached();
      await gate;
      return route.fulfill({ response });
    });

    // Not yet: three minutes on, the tile still has the price it was drawn with.
    await changePriceElsewhere(browser, who, '1200');
    await page.clock.fastForward('03:00');
    await expect(tile).toContainText('1,000.00');
    expect(reads, 'the catalogue was read before the five minutes were up').toBe(0);

    // Five minutes: the till reads the catalogue again by itself and the tile has the new price.
    await page.clock.fastForward('02:30');
    await expect(tile).toContainText('1,200.00');
    expect(reads).toBe(1);

    // Focusing the window straight after a read asks for nothing more (not more often than every thirty seconds)...
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForTimeout(700);
    expect(reads, 'a focus straight after a read read again').toBe(1);

    // ...and focusing it later does: a price changed in between shows.
    await changePriceElsewhere(browser, who, '1300');
    await page.clock.fastForward('01:00');
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(tile).toContainText('1,300.00');
    expect(reads).toBe(2);

    // A tap made while the catalogue's answer is on its way is kept: the catalogue is not the bill.
    await page.getByTestId('new-bill').click();
    await page.getByTestId('nb-label').fill('Held tab');
    await page.getByTestId('nb-create').click();
    await expect(page.getByTestId('current-bill')).toContainText('Held tab');
    await expect(page.getByTestId('sync-pending')).toHaveCount(0, { timeout: 30_000 });
    await changePriceElsewhere(browser, who, '1400');
    holdNext = true;
    await page.clock.fastForward('06:00');
    await reachedPromise;                                                                         // the server has answered; the page has not been given the answer
    await tile.click();
    await tile.click();
    const quantity = page.getByTestId(`line-${COLA}`).getByTestId('line-qty');
    await expect(quantity).toHaveValue('2');
    release();                                                                                    // now the catalogue's answer reaches the page
    await expect(tile).toContainText('1,400.00');
    await expect(quantity).toHaveValue('2');
    await expect(page.getByTestId('sync-pending')).toHaveCount(0, { timeout: 30_000 });
    await expect(quantity).toHaveValue('2');

    // A reload that fails (no connection) leaves what is on screen as it was, and does not say it is the device's copy.
    refuseNext = true;
    await page.clock.fastForward('06:00');
    await expect.poll(() => reads).toBeGreaterThanOrEqual(4);
    await expect(tile).toContainText('1,400.00');
    await expect(page.getByText('Showing the catalogue saved on this device')).toHaveCount(0);
  });
});
