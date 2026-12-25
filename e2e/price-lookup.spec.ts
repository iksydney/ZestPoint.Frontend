import { Browser, BrowserContext, Page, expect, test } from '@playwright/test';
import { PNG, Registered, registerViaUi } from './helpers';

/**
 * Price Look-up on the website: a screen on a shelf or a counter where a barcode is scanned (or a name typed) and the price shows in very large print.
 *
 * Two devices sign in with a staff code and PIN as a person who holds one of two ready-made roles, and the look-up is ALL they get: no menu, no other screen, no lock.
 *  - "Price Checker (customer)": the customer view. It never asks the server for a quantity, a bin or a cost, and clears itself when nobody touches it.
 *  - "Price Checker (staff)": the staff view. It asks the staff route AFTER the price is up, and keeps its answer.
 *
 * The items are made through the real API as the owner of a fresh company (a barcode, a price, a special price, a pack with its own barcode, opening stock, one picture); the prices
 * come from the server and are only read here. The staff panel's bins and other branches are the one thing that needs a second branch with stock and bins, so that part of the screen
 * is proved against a canned answer of the staff route, said so in the test.
 */

const CODE_LAGER = '6001000000017';
const CODE_CASE = '6001000000024';
const CODE_SODA = '6001000000031';
const CODE_TEA = '6001000000055';
const CODE_UNKNOWN = '9999999999994';
const CUSTOMER_PIN = '4826';
const STAFF_PIN = '7391';

interface Setup {
  readonly who: Registered;
  readonly customerCode: string;
  readonly staffCode: string;
  readonly owner: { readonly context: BrowserContext; readonly page: Page };
}

let setup: Setup;

/** One API call made from the signed-in owner's page (it holds the sign-in cookie), the way the other specs reach what the screens do not offer. */
async function call(page: Page, method: string, path: string, body?: unknown, form?: { name: string; base64: string }): Promise<{ status: number; result: unknown }> {
  return page.evaluate(
    async ([m, p, b, f]) => {
      const auth = await fetch('/api/v1/auth/refresh', { method: 'POST', headers: { 'X-Requested-With': 'ZestPoint' } });
      const token = (await auth.json()).result.accessToken as string;
      const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
      let payload: BodyInit | undefined;
      if (f) {
        const bytes = Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0));
        const data = new FormData();
        data.append('file', new Blob([bytes], { type: 'image/png' }), f.name);
        payload = data;
      } else if (b !== undefined) {
        headers['Content-Type'] = 'application/json';
        payload = JSON.stringify(b);
      }
      const response = await fetch(p, { method: m, headers, body: payload });
      const text = await response.text();
      return { status: response.status, result: text ? (JSON.parse(text) as { result: unknown }).result : null };
    },
    [method, path, body, form] as const
  );
}

async function addPerson(page: Page, name: string, pin: string, role: 'price-checker-customer' | 'price-checker-staff'): Promise<string> {
  await page.goto('/app/staff');
  await page.getByTestId('add-staff').click();
  await page.getByTestId('new-name').fill(name);
  await page.getByTestId('new-pin').fill(pin);
  await page.getByTestId(`new-role-${role}`).check();
  await page.getByTestId('create-staff').click();
  const code = (await page.getByTestId('staff-added-code').innerText()).trim();
  await page.getByTestId('staff-added-done').click();
  return code;
}

/** Signs a device in with a staff code and PIN, in a context of its own (a different device), at the size given. */
async function device(browser: Browser, code: string, pin: string, size?: { width: number; height: number }): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext(size ? { viewport: size } : {});
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByTestId('login-slug').fill(setup.who.slug);
  await page.getByTestId('mode-pin').click();
  await page.getByTestId('login-code').fill(code);
  await page.getByTestId('login-pin').fill(pin);
  await page.getByTestId('login-submit').click();
  return { context, page };
}

/** What a keyboard-style scanner does: the digits a few milliseconds apart and then Enter, with the cursor nowhere (no box has the keys). */
async function scan(page: Page, code: string): Promise<void> {
  await page.keyboard.type(code, { delay: 12 });
  await page.keyboard.press('Enter');
}

/** Every request the page makes to the price look-up routes, so a test can say what was NOT asked. */
function watch(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/api/v1/price-lookup/')) urls.push(`${r.method()} ${new URL(r.url()).pathname}`); });
  return urls;
}

const LOOKUP = /\/app\/pos\/price-lookup$/;

test.describe('Price look-up', () => {
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    const context = await browser.newContext();
    const page = await context.newPage();
    const who = await registerViaUi(page);
    await page.getByTestId('save-continue').click();
    await expect(page.getByTestId('brand-done')).toBeVisible();
    await page.goto('/app/staff');
    await expect(page).toHaveURL(/\/app\/staff$/);

    // The items, through the real file import (a price, a barcode and opening stock are columns of it)...
    const branches = await call(page, 'GET', '/api/v1/branches');
    const branchId = (branches.result as { id: string }[])[0]!.id;
    const imported = await call(page, 'POST', '/api/v1/inventory/items/import', {
      branchId,
      dryRun: false,
      rows: [
        { name: 'Lookup Lager', sku: 'LK-100', barcode: CODE_LAGER, sellingPrice: '1500', unit: 'each', openingQuantity: '24', taxExempt: 'yes' },
        { name: 'Lookup Soda', sku: 'LK-200', barcode: CODE_SODA, sellingPrice: '500', unit: 'each', openingQuantity: '10', taxExempt: 'yes' }
      ]
    });
    expect(imported.status, JSON.stringify(imported.result).slice(0, 300)).toBe(200);

    // ...one with a special price for a week (the file has no column for it)...
    const day = 86_400_000;
    const tea = await call(page, 'POST', '/api/v1/inventory/items', {
      name: 'Lookup Tea', sku: 'LK-300', kind: 'FinishedGood', baseUnit: 'Each', barcode: CODE_TEA, sellingPrice: 1000, taxExempt: true,
      specialPrice: 800, specialFromUtc: new Date(Date.now() - day).toISOString(), specialToUtc: new Date(Date.now() + 7 * day).toISOString()
    });
    expect(tea.status, JSON.stringify(tea.result).slice(0, 300)).toBeLessThan(300);

    // ...a case of 12 with its own barcode and a picture on the lager.
    const found = await call(page, 'GET', '/api/v1/inventory/items?search=LK-100');
    const lager = ((found.result as { items: { id: string }[] }).items)[0]!;
    const unit = await call(page, 'POST', `/api/v1/inventory/items/${lager.id}/units`, { name: 'Case', size: 12, barcode: CODE_CASE });
    expect(unit.status, JSON.stringify(unit.result).slice(0, 300)).toBeLessThan(300);
    const picture = await call(page, 'POST', `/api/v1/inventory/items/${lager.id}/picture`, undefined, { name: 'lager.png', base64: PNG.toString('base64') });
    expect(picture.status, JSON.stringify(picture.result).slice(0, 300)).toBe(200);

    // The two devices: a person for each ready-made role, as the owner would make them on Staff.
    const customerCode = await addPerson(page, 'Shelf Screen', CUSTOMER_PIN, 'price-checker-customer');
    const staffCode = await addPerson(page, 'Counter Screen', STAFF_PIN, 'price-checker-staff');
    setup = { who, customerCode, staffCode, owner: { context, page } };
  });

  test.afterAll(async () => { await setup?.owner.context.close(); });

  test('the owner finds Price Look-up in the menu and it opens inside the application, in the staff view', async () => {
    const page = setup.owner.page;
    await page.goto('/app/dashboard');
    await page.locator('[data-testid="main-nav"] [data-nav="pos.pricelookup"]').click();
    await expect(page).toHaveURL(LOOKUP);
    await expect(page.getByTestId('main-nav')).toBeVisible();              // an ordinary account keeps its menu
    await expect(page.getByTestId('lookup-mode')).toHaveText('Staff view');
    await expect(page.getByTestId('lookup-sign-out')).toHaveCount(0);       // and its ordinary way to sign out
    // The owner may set the Price Checker up, so the small set-up panel is at the foot of the screen; the owner's account is never a hidden device.
    await expect(page.getByTestId('pc-setup')).toBeVisible();
    await expect(page.getByTestId('price-lookup')).toHaveAttribute('data-kiosk', 'off');
    await expect(page.getByTestId('kiosk-tap')).toHaveCount(0);
  });

  test('the customer screen opens on the look-up with no menu, reads a scan, shows the price in words and numbers and never asks for a quantity', async ({ browser }) => {
    test.setTimeout(150_000);
    const { context, page } = await device(browser, setup.customerCode, CUSTOMER_PIN);
    const asked = watch(page);

    // Straight to the look-up: no menu, no way to another screen.
    await expect(page).toHaveURL(LOOKUP);
    await expect(page.getByTestId('kiosk-frame')).toBeVisible();
    await expect(page.getByTestId('price-lookup')).toHaveAttribute('data-mode', 'customer');
    // The company has not said that shoppers' devices hide the other screens, so this is the look-up it always was: no full screen, no set-up panel, and the hold on the title still signs out.
    await expect(page.getByTestId('price-lookup')).toHaveAttribute('data-kiosk', 'off');
    await expect(page.getByTestId('kiosk-tap')).toHaveCount(0);
    await expect(page.getByTestId('pc-setup')).toHaveCount(0);
    await expect(page.getByTestId('lookup-start')).toContainText('Scan an item');
    for (const id of ['main-nav', 'nav-open', 'header-search', 'help-menu', 'breadcrumb', 'user-name', 'sign-out', 'lookup-mode', 'lookup-sign-out']) await expect(page.getByTestId(id), id).toHaveCount(0);

    // A direct visit to any other screen is brought back to the look-up.
    for (const path of ['/app/dashboard', '/app/inventory/items', '/app/pos', '/app/staff']) {
      await page.goto(path);
      await expect(page, path).toHaveURL(LOOKUP);
    }

    // It never locks: the lock is switched on, short, as the other specs do, and nothing locks or warns.
    await page.evaluate(() => localStorage.setItem('zp.idle.seconds', '3'));
    await page.waitForTimeout(8_000);
    await expect(page.getByTestId('lock-screen')).toHaveCount(0);
    await expect(page.getByTestId('idle-warning')).toHaveCount(0);
    await expect(page.getByTestId('lookup-start')).toBeVisible();
    await page.evaluate(() => localStorage.removeItem('zp.idle.seconds'));

    // A scan with the cursor nowhere: the price, in large print, and the item's picture.
    await scan(page, CODE_LAGER);
    await expect(page.getByTestId('lookup-name')).toHaveText('Lookup Lager');
    await expect(page.getByTestId('lookup-price')).toContainText('1,500.00');
    await expect(page.getByTestId('lookup-availability')).toContainText('In stock');
    const fontSize = await page.getByTestId('lookup-price').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(fontSize, 'the price is huge').toBeGreaterThanOrEqual(48);
    const picture = page.getByTestId('lookup-picture').getByTestId('lookup-picture-image');
    await expect(picture).toBeVisible();
    await expect(picture).toHaveAttribute('alt', 'Lookup Lager');
    expect(await picture.getAttribute('src')).toMatch(/^blob:/);            // loaded with the device's own sign-in, never a token in an address
    expect(await picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);

    // The customer sees no quantity, no bin, no cost, and the page never asked the staff route.
    await expect(page.getByTestId('lookup-staff')).toHaveCount(0);
    await expect(page.getByTestId('lookup-staff-note')).toHaveCount(0);
    const text = (await page.getByTestId('price-lookup').innerText()).toLowerCase();
    for (const word of ['on hand', 'bin', 'cost', 'other branches', 'sellable']) expect(text, word).not.toContain(word);
    expect(text).not.toMatch(/\b24\b/);                                      // the 24 held is nowhere on the screen
    expect(asked.some((u) => u.endsWith('/staff'))).toBe(false);

    // A pack's barcode shows the pack's price, and the price of one on its own beside it.
    await scan(page, CODE_CASE);
    await expect(page.getByTestId('lookup-pack-name')).toContainText('Case');
    await expect(page.getByTestId('lookup-pack-name')).toContainText('12 in it');
    await expect(page.getByTestId('lookup-price')).toContainText('18,000.00');
    await expect(page.getByTestId('lookup-single-price')).toContainText('1,500.00');

    // A special price shows what it was and until when.
    await scan(page, CODE_TEA);
    await expect(page.getByTestId('lookup-name')).toHaveText('Lookup Tea');
    await expect(page.getByTestId('lookup-price')).toContainText('800.00');
    await expect(page.getByTestId('lookup-was')).toContainText('1,000.00');
    await expect(page.getByTestId('lookup-reduced')).toContainText('Special price');
    await expect(page.getByTestId('lookup-until')).toBeVisible();
    await expect(page.getByTestId('lookup-picture-placeholder')).toBeVisible();   // no picture on its stock card: a plain box, not a broken image
    await expect(page.getByTestId('lookup-picture-image')).toHaveCount(0);

    // A code nobody has: friendly words, no code and no error number, and the screen clears itself after about 8 seconds.
    await scan(page, CODE_UNKNOWN);
    const notFound = page.getByTestId('lookup-notfound');
    await expect(notFound).toContainText('We could not find that item.');
    await expect(notFound).toContainText('Try typing its name, or ask a member of staff.');
    await expect(notFound).not.toContainText('404');
    await expect(page.getByTestId('lookup-start')).toBeVisible({ timeout: 14_000 });

    // An answer is forgotten after about 20 seconds with nobody touching the screen, so the next shopper starts clean.
    await scan(page, CODE_SODA);
    await expect(page.getByTestId('lookup-name')).toHaveText('Lookup Soda');
    await expect(page.getByTestId('lookup-start')).toBeVisible({ timeout: 30_000 });

    // Search by name: the matches come up by themselves with their pictures (or the plain box), and one opens.
    await page.getByTestId('lookup-search').fill('Lookup');
    await expect(page.getByTestId('lookup-result')).toHaveCount(3);
    await expect(page.getByTestId('lookup-result').filter({ hasText: 'Lookup Lager' }).getByTestId('lookup-picture-image')).toBeVisible();
    await expect(page.getByTestId('lookup-result').filter({ hasText: 'Lookup Soda' }).getByTestId('lookup-picture-placeholder')).toBeVisible();
    await expect(page.getByTestId('lookup-result').filter({ hasText: 'Lookup Tea' })).toContainText('800.00');
    await page.getByTestId('lookup-result').filter({ hasText: 'Lookup Soda' }).click();
    await expect(page.getByTestId('lookup-name')).toHaveText('Lookup Soda');
    await expect(page.getByTestId('lookup-price')).toContainText('500.00');
    await page.getByTestId('lookup-back').click();
    await expect(page.getByTestId('lookup-result')).toHaveCount(3);
    await page.getByTestId('lookup-clear').click();
    await expect(page.getByTestId('lookup-start')).toBeVisible();
    await page.getByTestId('lookup-search').fill('Lookup Nothing At All');
    await expect(page.getByTestId('lookup-notfound')).toBeVisible();

    // No staff route was asked at any point of all that, and no sign-out button sits there to be pressed.
    expect(asked.some((u) => u.endsWith('/staff'))).toBe(false);
    expect(asked.some((u) => u.includes('/scan'))).toBe(true);
    await expect(page.getByTestId('lookup-sign-out')).toHaveCount(0);

    // Signing out: a press and hold on the title for two seconds (a short press does nothing).
    await expect(page.getByTestId('lookup-sign-out-keyboard')).toHaveCount(1);
    const title = page.getByTestId('lookup-title');
    await title.hover();
    await page.mouse.down();
    await page.waitForTimeout(600);
    await page.mouse.up();
    await expect(page).toHaveURL(LOOKUP);
    await page.mouse.down();
    await page.waitForTimeout(2_600);
    await page.mouse.up();
    await expect(page).toHaveURL(/\/login/);
    await context.close();
  });

  test('the customer screen has a Tab-reachable Sign out for a keyboard, hidden from the eye until it has the focus', async ({ browser }) => {
    const { context, page } = await device(browser, setup.customerCode, CUSTOMER_PIN);
    await expect(page).toHaveURL(LOOKUP);
    const button = page.getByTestId('lookup-sign-out-keyboard');
    await expect(button).toHaveCount(1);
    expect((await button.boundingBox())!.width, 'clipped to a point while not focused').toBeLessThanOrEqual(2);
    await button.focus();
    expect((await button.boundingBox())!.width, 'seen when it has the focus').toBeGreaterThan(40);
    await button.click();
    await expect(page).toHaveURL(/\/login/);
    await context.close();
  });

  test('the staff screen shows the quantity after the price, keeps its answer, has a visible Sign out and no lock', async ({ browser }) => {
    test.setTimeout(150_000);
    const { context, page } = await device(browser, setup.staffCode, STAFF_PIN);
    const asked = watch(page);
    await expect(page).toHaveURL(LOOKUP);
    await expect(page.getByTestId('kiosk-frame')).toBeVisible();
    await expect(page.getByTestId('main-nav')).toHaveCount(0);
    await expect(page.getByTestId('price-lookup')).toHaveAttribute('data-mode', 'staff');
    await expect(page.getByTestId('lookup-mode')).toHaveText('Staff view');
    await expect(page.getByTestId('lookup-sign-out')).toBeVisible();
    await expect(page.getByTestId('lookup-sign-out-keyboard')).toHaveCount(0);
    await page.goto('/app/dashboard');
    await expect(page).toHaveURL(LOOKUP);

    // The same card as the customer's, with the staff panel after it: what is on hand here comes from the server's staff route.
    const staffAnswer = page.waitForResponse((r) => /\/api\/v1\/price-lookup\/items\/[^/]+\/staff/.test(r.url()) && r.status() === 200);
    await scan(page, CODE_LAGER);
    await expect(page.getByTestId('lookup-price')).toContainText('1,500.00');
    await staffAnswer;
    const panel = page.getByTestId('lookup-staff');
    await expect(panel).toBeVisible();
    await expect(page.getByTestId('lookup-onhand')).toContainText('24');
    await expect(page.getByTestId('lookup-staff-note')).toHaveCount(0);
    expect(asked.filter((u) => u.endsWith('/staff'))).toHaveLength(1);
    expect(asked.findIndex((u) => u.includes('/scan'))).toBeLessThan(asked.findIndex((u) => u.endsWith('/staff')));   // the price is asked first
    // This person's role has no cost right, so there is no cost in the panel.
    await expect(page.getByTestId('lookup-cost')).toHaveCount(0);

    // It keeps its answer (the customer's clears after 20 seconds) and never locks.
    await page.evaluate(() => localStorage.setItem('zp.idle.seconds', '3'));
    await page.waitForTimeout(22_000);
    await expect(page.getByTestId('lookup-name')).toHaveText('Lookup Lager');
    await expect(page.getByTestId('lock-screen')).toHaveCount(0);
    await expect(page.getByTestId('idle-warning')).toHaveCount(0);

    await page.getByTestId('lookup-sign-out').click();
    await expect(page).toHaveURL(/\/login/);
    await context.close();
  });

  test('the staff panel draws the bins and the other branches it is sent, and an item with a staff panel that cannot be had still shows its price', async ({ browser }) => {
    const { context, page } = await device(browser, setup.staffCode, STAFF_PIN);
    await expect(page).toHaveURL(LOOKUP);

    // Canned answer of the staff route (a second branch holding stock and bins is more set-up than this spec needs): the panel draws what it is sent.
    // The answer is held back for two seconds: the price card must be up first and never wait for the panel.
    await page.route(/\/api\/v1\/price-lookup\/items\/[^/]+\/staff/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2_000));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          result: { sellableUnits: 24, onHand: 24, unit: 'each', bins: [{ code: 'A-01', name: 'Back shelf', quantity: 14 }, { code: 'B-07', name: 'Cold room', quantity: 10 }], otherBranches: [{ branchId: '00000000-0000-0000-0000-000000000001', name: 'Ikeja branch', onHand: 5 }], costPrice: 900 },
          message: null, code: null, errors: null, successful: true
        })
      });
    });
    await scan(page, CODE_LAGER);
    await expect(page.getByTestId('lookup-price')).toContainText('1,500.00', { timeout: 1_500 });
    await expect(page.getByTestId('lookup-staff')).toHaveCount(0);
    await expect(page.getByTestId('lookup-staff-note')).toHaveCount(0);
    await expect(page.getByTestId('lookup-bins')).toContainText('A-01');
    await expect(page.getByTestId('lookup-bins')).toContainText('Cold room');
    await expect(page.getByTestId('lookup-branches')).toContainText('Ikeja branch');
    await expect(page.getByTestId('lookup-cost')).toContainText('900.00');

    // A refusal of the staff route (the module is off for the company, or the right was taken away): the price card is the answer and shows untouched, with no panel and no error
    // box, and one small line says why the panel is not there. Never silence.
    await page.unroute(/\/api\/v1\/price-lookup\/items\/[^/]+\/staff/);
    await page.route(/\/api\/v1\/price-lookup\/items\/[^/]+\/staff/, (route) => route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({ result: null, message: 'This is not included in your plan.', code: 'not_entitled', errors: null, successful: false })
    }));
    await scan(page, CODE_TEA);
    await expect(page.getByTestId('lookup-name')).toHaveText('Lookup Tea');
    await expect(page.getByTestId('lookup-price')).toContainText('800.00');
    await expect(page.getByTestId('lookup-staff-note')).toHaveText('Stock details are not switched on for this company.');
    await expect(page.getByTestId('lookup-staff')).toHaveCount(0);
    await expect(page.getByTestId('lookup-error')).toHaveCount(0);
    await expect(page.getByTestId('lookup-price')).toContainText('800.00');

    // Any other failure says it could not be loaded, and the next item starts with no note.
    await page.unroute(/\/api\/v1\/price-lookup\/items\/[^/]+\/staff/);
    await page.route(/\/api\/v1\/price-lookup\/items\/[^/]+\/staff/, (route) => route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ result: null, message: 'Something went wrong.', code: 'server_error', errors: null, successful: false })
    }));
    await scan(page, CODE_SODA);
    await expect(page.getByTestId('lookup-name')).toHaveText('Lookup Soda');
    await expect(page.getByTestId('lookup-price')).toContainText('500.00');
    await expect(page.getByTestId('lookup-staff-note')).toHaveText('Stock details could not be loaded.');
    await expect(page.getByTestId('lookup-error')).toHaveCount(0);
    await page.getByTestId('lookup-another').click();
    await expect(page.getByTestId('lookup-staff-note')).toHaveCount(0);
    await context.close();
  });

  test('on a 320 pixel wide screen the biggest price still fits with nothing sideways to scroll', async ({ browser }) => {
    const { context, page } = await device(browser, setup.customerCode, CUSTOMER_PIN, { width: 320, height: 640 });
    await expect(page).toHaveURL(LOOKUP);
    await scan(page, CODE_CASE);
    await expect(page.getByTestId('lookup-price')).toContainText('18,000.00');
    const widths = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, window: window.innerWidth }));
    expect(widths.page, 'no sideways scroll').toBeLessThanOrEqual(widths.window);
    const price = await page.getByTestId('lookup-price').boundingBox();
    expect(price!.x + price!.width).toBeLessThanOrEqual(320);
    await context.close();
  });
});
