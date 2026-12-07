import { Page, expect, test } from '@playwright/test';
import { contrastOf, cssVar, newContext, signInViaUi } from './helpers';
import { fits } from './phone-helpers';
import { ensureShift } from './price-difference-helpers';
import { api, makeItem, ownerInApp } from './till-tax-helpers';

/**
 * Loading and error states (FND-305, FND-306; owner's answer of 2026-12-06: "add loading states now").
 *  - The till's product grid said "No products match." until its catalogue read had answered, and said it again when the read failed with nothing saved on the device. It now says "Loading items..."
 *    until the first answer, keeps "No products match." for a catalogue that has answered and holds nothing that fits, and says why when the catalogue could not be read, with Try again.
 *  - The purchase order screen drew an empty form ("NEW", "Draft - not saved yet") while it read the branches and the company's settings, one after the other, before it asked for the order. It now
 *    shows "Loading the order..." and no form until all of it has come, and a read that fails is shown with Try again and a way back, never an empty order.
 * The server's answers are real; a slow or failed answer is made by holding or replacing one request in the page (a throw-away route), exactly the one the screen waits for.
 */

// A button or box that is not there fails in 30 seconds instead of waiting for the end of the test (these tests are about things that may be missing).
test.use({ actionTimeout: 30_000 });

const PRODUCTS = '**/api/v1/catalog/products**';
const SETTINGS = '**/api/v1/settings/operations';

/** A held request: the page's call waits at the route until `release()` is called, or after 45 seconds so that a test that fails while a request is held never leaves it hanging. */
function hold(): { gate: Promise<void>; release: () => void } {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  setTimeout(release, 45_000).unref();
  return { gate, release };
}

const refused = (message: string, status = 500): { status: number; contentType: string; body: string } =>
  ({ status, contentType: 'application/json', body: JSON.stringify({ successful: false, message, code: 'failed', result: null }) });

test.describe('The till says it is loading its items (FND-305)', () => {
  test('a slow catalogue read shows Loading items and never No products match; the items then appear; an empty catalogue says No products match only after it answered; with no connection the saved copy shows', async ({ page }) => {
    test.setTimeout(300_000);
    await ownerInApp(page);
    await ensureShift(page);                                                           // the till is there at once (the shift box would stand in its place)

    // A company with no items: the read answers and the grid says nothing matches. That is the only place that sentence belongs.
    await page.goto('/app/pos');
    await expect(page.getByTestId('bill-list')).toBeVisible();
    await expect(page.getByTestId('catalog-empty')).toHaveText('No products match.');
    await expect(page.getByTestId('catalog-loading')).toHaveCount(0);
    await expect(page.getByTestId('catalog-error')).toHaveCount(0);

    // With an item, and the read held: while the server has not answered the grid says it is loading, never that nothing matches.
    await makeItem(page, 'Cable', 2000);
    const slow = hold();
    await page.route(PRODUCTS, async (route) => { await slow.gate; await route.continue(); });
    await page.goto('/app/pos');
    await expect(page.getByTestId('bill-list')).toBeVisible();
    await expect(page.getByTestId('catalog-loading')).toHaveText('Loading items...');
    await expect(page.getByText('No products match.')).toHaveCount(0);
    await expect(page.getByTestId('catalog-error')).toHaveCount(0);
    slow.release();
    await expect(page.getByTestId('product-Cable')).toBeVisible();
    await expect(page.getByTestId('catalog-loading')).toHaveCount(0);
    await expect(page.getByText('No products match.')).toHaveCount(0);
    await page.unroute(PRODUCTS);

    // A search that fits nothing is a catalogue that answered: the sentence is right again.
    await page.getByTestId('product-search').fill('zzzz');
    await expect(page.getByTestId('catalog-empty')).toHaveText('No products match.');
    await page.getByTestId('product-search').fill('');

    // No connection, with the catalogue saved on this device from the read above: the saved copy shows with its notice, and there is no error to retry.
    await page.route(PRODUCTS, (route) => route.abort('failed'));
    await page.reload();
    await expect(page.getByTestId('product-Cable')).toBeVisible();
    await expect(page.getByText('Showing the catalogue saved on this device')).toBeVisible();
    await expect(page.getByTestId('catalog-error')).toHaveCount(0);
    await expect(page.getByTestId('catalog-loading')).toHaveCount(0);
  });

  test('a catalogue that cannot be read and is not saved on the device says why with Try again, for a server fault and for no connection, and Try again reads it', async ({ page, browser }) => {
    test.setTimeout(300_000);
    const who = await ownerInApp(page);
    await makeItem(page, 'Cable', 2000);
    await ensureShift(page);

    // Another browser of the same company, which has never read the catalogue: nothing is saved on it.
    const other = await newContext(browser);
    try {
      const p = other.page;
      await signInViaUi(p, who);
      await expect(p).toHaveURL(/\/app\//);
      let mode: 'fault' | 'down' | 'up' = 'fault';
      await p.route(PRODUCTS, async (route) => {
        if (mode === 'down') { await route.abort('failed'); return; }
        if (mode === 'fault') { await route.fulfill(refused('The catalogue is busy.')); return; }
        await route.continue();
      });
      await p.goto('/app/pos');
      await expect(p.getByTestId('bill-list')).toBeVisible();
      await expect(p.getByTestId('catalog-problem')).toHaveText('The items could not be read: The catalogue is busy.');
      await expect(p.getByTestId('catalog-retry')).toBeVisible();
      await expect(p.getByText('No products match.')).toHaveCount(0);                  // an unread catalogue is not an empty one
      await expect(p.getByTestId('catalog-loading')).toHaveCount(0);
      await expect(p.getByText('Showing the catalogue saved on this device')).toHaveCount(0);   // nothing is saved: the page does not say it shows a saved copy

      // Asked again with no connection and still nothing saved: the words say so.
      mode = 'down';
      await p.getByTestId('catalog-retry').click();
      await expect(p.getByTestId('catalog-problem')).toContainText('no connection to the server, and this device holds no saved copy of them yet');
      await expect(p.getByText('No products match.')).toHaveCount(0);

      // Asked again when the server answers: the items are there and the error is gone.
      mode = 'up';
      await p.getByTestId('catalog-retry').click();
      await expect(p.getByTestId('product-Cable')).toBeVisible();
      await expect(p.getByTestId('catalog-error')).toHaveCount(0);
      await expect(p.getByTestId('catalog-loading')).toHaveCount(0);
    } finally { await other.context.close(); }
  });
});

/** A supplier, one item with a barcode and a saved draft order for it, made on the screen as a buyer does; answers the draft's id. */
async function draftOrder(page: Page): Promise<string> {
  const item = await api(page, 'POST', '/api/v1/inventory/items', { name: 'Woodford Reserve', barcode: '5000281000011', kind: 'FinishedGood', baseUnit: 'Each', sellingPrice: 100, minimumLevel: 0, reorderLevel: 0, targetDaysOfStock: 14, averageCost: 0, isActive: true });
  expect(item.status, JSON.stringify(item.body).slice(0, 200)).toBe(201);
  await page.goto('/app/purchasing/orders/new');
  await expect(page.getByTestId('po-supplier-new')).toBeVisible();
  await page.getByTestId('po-supplier-new').click();
  await page.getByTestId('supplier-name').fill('Highland Distillers');
  await page.getByTestId('supplier-save').click();
  await expect(page.getByTestId('po-supplier-name')).toHaveText('Highland Distillers');
  await page.getByTestId('po-scan').fill('5000281000011');
  await page.getByTestId('po-scan').press('Enter');
  await page.getByTestId('line-qty-0').fill('6');
  await page.getByTestId('line-cost-0').fill('20');
  await page.getByTestId('po-save').click();
  await expect(page.getByTestId('po-number')).toContainText(/^PO-/);
  // The number is shown a moment before the address moves to the saved order: the id is read once it has.
  await expect(page).toHaveURL(/\/app\/purchasing\/orders\/[0-9a-f-]{36}$/);
  return page.url().split('/').pop()!;
}

test.describe('The purchase order screen waits for what it needs (FND-306)', () => {
  test('while the settings or the order are being read there is a Loading line and no form, and the keys do nothing; the form comes when everything has', async ({ page }) => {
    test.setTimeout(420_000);
    await ownerInApp(page);
    const id = await draftOrder(page);

    // A new order: the settings read is held, the form is not drawn (it would read "NEW" and "Draft - not saved yet", an empty order), and pressing the keys meanwhile does nothing.
    const slow = hold();
    await page.route(SETTINGS, async (route) => { if (route.request().method() === 'GET') await slow.gate; await route.continue(); });
    await page.goto('/app/purchasing/orders/new');
    await expect(page.getByTestId('po-loading')).toBeVisible();
    await expect(page.getByTestId('po-number')).toHaveCount(0);
    await expect(page.getByTestId('po-status')).toHaveCount(0);
    await expect(page.getByTestId('po-supplier-new')).toHaveCount(0);
    await page.keyboard.press('F2');                                                   // would try to post the order
    await page.keyboard.press('F6');                                                   // would open the supplier list
    slow.release();
    await expect(page.getByTestId('po-number')).toHaveText('NEW');
    await expect(page.getByTestId('po-loading')).toHaveCount(0);
    await expect(page.getByTestId('po-supplier-new')).toBeVisible();
    await expect(page.getByTestId('po-error'), 'a key pressed while the form was not there did something').toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.unroute(SETTINGS);

    // An existing order: its own read is held; the screen does not show an empty form meanwhile, and shows the order when it is there.
    const order = new RegExp(`/api/v1/purchasing/orders/${id}$`);
    const slowOrder = hold();
    await page.route(order, async (route) => { if (route.request().method() === 'GET') await slowOrder.gate; await route.continue(); });
    await page.goto(`/app/purchasing/orders/${id}`);
    await expect(page.getByTestId('po-loading')).toBeVisible();
    await expect(page.getByTestId('po-number')).toHaveCount(0);
    await expect(page.getByTestId('po-status')).toHaveCount(0);
    slowOrder.release();
    await expect(page.getByTestId('po-number')).toContainText(/^PO-/);
    await expect(page.getByTestId('line-0')).toContainText('Woodford Reserve');
    await expect(page.getByTestId('po-loading')).toHaveCount(0);
    await page.unroute(order);
  });

  test('a read that fails is shown with Try again and a way back instead of an empty form; Try again opens the form; a buyer who may not read the settings still gets the form', async ({ page }) => {
    test.setTimeout(420_000);
    await ownerInApp(page);
    const id = await draftOrder(page);

    // The settings cannot be read (a server fault): the server's sentence, Try again and a way back; no form, no "NEW".
    let fail = true;
    await page.route(SETTINGS, async (route) => {
      if (route.request().method() !== 'GET') { await route.continue(); return; }
      if (fail) await route.fulfill(refused('The settings are not available just now.')); else await route.continue();
    });
    await page.goto('/app/purchasing/orders/new');
    await expect(page.getByTestId('po-error')).toHaveText('The settings are not available just now.');
    await expect(page.getByTestId('po-retry')).toBeVisible();
    await expect(page.getByTestId('po-back')).toHaveAttribute('href', '/app/purchasing/orders');
    await expect(page.getByTestId('po-number')).toHaveCount(0);
    await expect(page.getByTestId('po-supplier-new')).toHaveCount(0);
    await expect(page.getByTestId('po-loading')).toHaveCount(0);
    fail = false;
    await page.getByTestId('po-retry').click();
    await expect(page.getByTestId('po-number')).toHaveText('NEW');
    await expect(page.getByTestId('po-supplier-new')).toBeVisible();
    await expect(page.getByTestId('po-error')).toHaveCount(0);

    // A buyer who may not read the company's settings (the server answers 403) is not blocked: the tax defaults to 0 and is typed on each line, as it always was.
    await page.unroute(SETTINGS);
    await page.route(SETTINGS, async (route) => {
      if (route.request().method() === 'GET') await route.fulfill(refused('You do not have access to this action.', 403)); else await route.continue();
    });
    await page.goto('/app/purchasing/orders/new');
    await expect(page.getByTestId('po-number')).toHaveText('NEW');
    await expect(page.getByTestId('po-supplier-new')).toBeVisible();
    await expect(page.getByTestId('po-error')).toHaveCount(0);
    await page.unroute(SETTINGS);

    // The order cannot be read: its sentence and Try again, and no empty form that looks like a new order; Try again opens the order.
    const order = new RegExp(`/api/v1/purchasing/orders/${id}$`);
    let down = true;
    await page.route(order, async (route) => {
      if (route.request().method() !== 'GET') { await route.continue(); return; }
      if (down) await route.fulfill(refused('The order could not be read just now.')); else await route.continue();
    });
    await page.goto(`/app/purchasing/orders/${id}`);
    await expect(page.getByTestId('po-error')).toHaveText('The order could not be read just now.');
    await expect(page.getByTestId('po-number')).toHaveCount(0);
    await expect(page.getByTestId('po-retry')).toBeVisible();
    down = false;
    await page.getByTestId('po-retry').click();
    await expect(page.getByTestId('po-number')).toContainText(/^PO-/);
    await expect(page.getByTestId('line-0')).toContainText('Woodford Reserve');
    await expect(page.getByTestId('po-error')).toHaveCount(0);
  });
});

test.describe('The new states are readable in both themes and fit a phone', () => {
  test('the loading lines and the errors of the till and of the order screen are readable in a dark and a light company and fit a 390 px screen with 44 px buttons', async ({ page, browser }) => {
    test.setTimeout(420_000);
    const look = async (p: Page, theme: 'dark' | 'light'): Promise<void> => {
      await ensureShift(p);
      // The company's theme: its page colour (the --canvas-rgb variable) is dark or light.
      const [red, green, blue] = (await cssVar(p, '--canvas-rgb')).match(/[0-9]+/g)!.map(Number);
      const dark = (0.2126 * red! + 0.7152 * green! + 0.0722 * blue!) / 255 < 0.5;
      expect(dark ? 'dark' : 'light').toBe(theme);
      await p.setViewportSize({ width: 390, height: 844 });

      // The till: its loading line while the catalogue is held, then its error (this company has never read the catalogue: nothing is saved).
      const slow = hold();
      await p.route(PRODUCTS, async (route) => { await slow.gate; await route.fulfill(refused('The catalogue is busy.')); });
      await p.goto('/app/pos');
      await expect(p.getByTestId('catalog-loading')).toBeVisible();
      expect(await contrastOf(p, '[data-testid="catalog-loading"]'), `${theme}: the till's loading line`).toBeGreaterThanOrEqual(4.5);
      await fits(p, `the till while loading, ${theme}`);
      slow.release();
      await expect(p.getByTestId('catalog-problem')).toBeVisible();
      expect(await contrastOf(p, '[data-testid="catalog-problem"]'), `${theme}: the till's error`).toBeGreaterThanOrEqual(4.5);
      expect(await contrastOf(p, '[data-testid="catalog-retry"]'), `${theme}: the till's Try again`).toBeGreaterThanOrEqual(4.5);
      expect((await p.getByTestId('catalog-retry').boundingBox())!.height, 'Try again is at least 44 px high').toBeGreaterThanOrEqual(44);
      await fits(p, `the till with its error, ${theme}`);
      await p.unroute(PRODUCTS);

      // The order screen: its loading line while the settings are held, then its error.
      const slowSettings = hold();
      await p.route(SETTINGS, async (route) => {
        if (route.request().method() !== 'GET') { await route.continue(); return; }
        await slowSettings.gate;
        await route.fulfill(refused('The settings are not available just now.'));
      });
      await p.goto('/app/purchasing/orders/new');
      await expect(p.getByTestId('po-loading')).toBeVisible();
      expect(await contrastOf(p, '[data-testid="po-loading"]'), `${theme}: the order screen's loading line`).toBeGreaterThanOrEqual(4.5);
      await fits(p, `the order screen while loading, ${theme}`);
      slowSettings.release();
      await expect(p.getByTestId('po-error')).toBeVisible();
      expect(await contrastOf(p, '[data-testid="po-error"]'), `${theme}: the order screen's error`).toBeGreaterThanOrEqual(4.5);
      for (const id of ['po-retry', 'po-back']) {
        const box = (await p.getByTestId(id).boundingBox())!;
        expect(box.height, `${id} is at least 44 px high`).toBeGreaterThanOrEqual(44);
        expect(box.x + box.width, `${id} is inside a 390 px screen`).toBeLessThanOrEqual(390);
      }
      expect(await contrastOf(p, '[data-testid="po-retry"]'), `${theme}: the order screen's Try again`).toBeGreaterThanOrEqual(4.5);
      await fits(p, `the order screen with its error, ${theme}`);
      await p.unroute(SETTINGS);
    };
    await ownerInApp(page);                                                              // a bar is dark
    await look(page, 'dark');
    const light = await newContext(browser);
    try {
      await ownerInApp(light.page, 'Restaurant');
      await look(light.page, 'light');
    } finally { await light.context.close(); }
  });
});
