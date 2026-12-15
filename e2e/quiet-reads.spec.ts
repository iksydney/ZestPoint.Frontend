import { Page, expect, test } from '@playwright/test';
import { startShiftWhenAsked } from './helpers';
import { api, ownerInApp } from './till-tax-helpers';

/**
 * Reads that failed and said nothing (FND-310, FND-311).
 *  - The purchase order screen reads the bins of the branch, the supplier's standing, the margin panel and the company's tax rates beside what it needs to open. When one failed it set an empty value
 *    and said nothing: no bins to choose from, a balance and credit limit of 0, no margin, no tax quick-pick, with no hint that the server did not answer. Each now has one quiet line with Try again
 *    (the form is never blocked, and a person who may not read one of them, the server's 403, is not told: that is their rights, as it always was).
 *  - The till's list of open bills said "No open bills." when its read failed with a server fault. It now says the bills could not be read, with Try again, and does not say there are none; a lost
 *    connection is still shown by the till's offline mark and not as a fault.
 * The server's answers are real; a failed answer is made by replacing one request in the page (a throw-away route), exactly the one the screen waits for.
 */

test.use({ actionTimeout: 30_000 });

const refused = (message: string, status = 500): { status: number; contentType: string; body: string } =>
  ({ status, contentType: 'application/json', body: JSON.stringify({ successful: false, message, code: 'failed', result: null }) });

const BINS = '**/api/v1/inventory/bins**';
const RATES = '**/api/v1/tax-rates';
const STANDING = '**/api/v1/purchasing/suppliers/*/standing';
const ANALYSIS = '**/api/v1/purchasing/analysis';
const ORDERS = /\/api\/v1\/orders\?/;

test.describe('The purchase order screen says when a read it does not need to open failed (FND-310)', () => {
  test('the bins and the tax rates: one quiet line each with Try again; the form is there all the time; a 403 says nothing', async ({ page }) => {
    test.setTimeout(240_000);
    await ownerInApp(page);
    let binsDown = true;
    let ratesDown = true;
    await page.route(BINS, async (route) => { if (route.request().method() === 'GET' && binsDown) await route.fulfill(refused('The bins are not available just now.')); else await route.fallback(); });
    await page.route(RATES, async (route) => { if (route.request().method() === 'GET' && ratesDown) await route.fulfill(refused('The tax rates are not available just now.')); else await route.fallback(); });

    await page.goto('/app/purchasing/orders/new');
    await expect(page.getByTestId('po-number')).toHaveText('NEW');
    await expect(page.getByTestId('po-supplier-new')).toBeVisible();                       // the form opens: these reads are not needed for that
    await expect(page.getByTestId('po-error')).toHaveCount(0);
    await expect(page.getByTestId('po-read-bins')).toContainText('The bins could not be read');
    await expect(page.getByTestId('po-read-rates')).toContainText('The tax rates could not be read');
    await expect(page.getByTestId('po-read-standing')).toHaveCount(0);                     // nothing was asked that failed
    await expect(page.getByTestId('po-read-margin')).toHaveCount(0);

    binsDown = false;
    await page.getByTestId('po-read-bins-retry').click();
    await expect(page.getByTestId('po-read-bins')).toHaveCount(0);
    await expect(page.getByTestId('po-read-rates')).toBeVisible();                         // the other line is its own
    ratesDown = false;
    await page.getByTestId('po-read-rates-retry').click();
    await expect(page.getByTestId('po-read-rates')).toHaveCount(0);
    await expect(page.getByTestId('po-read-notes')).toHaveCount(0);

    // A person who may not read them (the server answers 403) is not told anything is wrong.
    await page.unroute(BINS);
    await page.unroute(RATES);
    await page.route(BINS, async (route) => { if (route.request().method() === 'GET') await route.fulfill(refused('You do not have access to this action.', 403)); else await route.fallback(); });
    await page.route(RATES, async (route) => { if (route.request().method() === 'GET') await route.fulfill(refused('You do not have access to this action.', 403)); else await route.fallback(); });
    await page.goto('/app/purchasing/orders/new');
    await expect(page.getByTestId('po-number')).toHaveText('NEW');
    await expect(page.getByTestId('po-supplier-new')).toBeVisible();
    await expect(page.getByTestId('po-read-notes')).toHaveCount(0);
    await expect(page.getByTestId('po-error')).toHaveCount(0);
  });

  test('the supplier\'s balance and credit limit and the margin: one quiet line each with Try again, and the figures come when it is tried again', async ({ page }) => {
    test.setTimeout(300_000);
    await ownerInApp(page);
    const item = await api(page, 'POST', '/api/v1/inventory/items', { name: 'Woodford Reserve', barcode: '5000281000011', kind: 'FinishedGood', baseUnit: 'Each', sellingPrice: 100, minimumLevel: 0, reorderLevel: 0, targetDaysOfStock: 14, averageCost: 0, isActive: true });
    expect(item.status, JSON.stringify(item.body).slice(0, 200)).toBe(201);
    let standingDown = true;
    let analysisDown = true;
    await page.route(STANDING, async (route) => { if (standingDown) await route.fulfill(refused('The standing is not available just now.')); else await route.fallback(); });
    await page.route(ANALYSIS, async (route) => { if (analysisDown) await route.fulfill(refused('The margin is not available just now.')); else await route.fallback(); });

    await page.goto('/app/purchasing/orders/new');
    await expect(page.getByTestId('po-supplier-new')).toBeVisible();
    await expect(page.getByTestId('po-read-standing')).toHaveCount(0);
    await page.getByTestId('po-supplier-new').click();
    await page.getByTestId('supplier-name').fill('Highland Distillers');
    await page.getByTestId('supplier-save').click();
    await expect(page.getByTestId('po-supplier-name')).toHaveText('Highland Distillers');
    await expect(page.getByTestId('po-read-standing')).toContainText('The supplier\'s balance and credit limit could not be read');
    await page.getByTestId('po-scan').fill('5000281000011');
    await page.getByTestId('po-scan').press('Enter');
    await page.getByTestId('line-qty-0').fill('6');
    await page.getByTestId('line-cost-0').fill('20');
    await expect(page.getByTestId('po-read-margin')).toContainText('The margin could not be worked out just now');
    await expect(page.getByTestId('po-margin')).toHaveCount(0);
    await expect(page.getByTestId('po-error')).toHaveCount(0);

    standingDown = false;
    await page.getByTestId('po-read-standing-retry').click();
    await expect(page.getByTestId('po-read-standing')).toHaveCount(0);
    await expect(page.getByTestId('po-read-margin')).toBeVisible();
    analysisDown = false;
    await page.getByTestId('po-read-margin-retry').click();
    await expect(page.getByTestId('po-read-margin')).toHaveCount(0);
    await expect(page.getByTestId('po-margin')).toBeVisible();                               // the margin panel has its figures now
    await expect(page.getByTestId('po-read-notes')).toHaveCount(0);
  });
});

test.describe('The till says when the open bills could not be read (FND-311)', () => {
  test('a server fault shows one line with Try again and never "No open bills."; Try again reads them; a lost connection is not shown as a fault', async ({ page }) => {
    test.setTimeout(300_000);
    await ownerInApp(page);
    let mode: 'fault' | 'forbidden' | 'lost' | 'up' = 'fault';
    await page.route(ORDERS, async (route) => {
      if (route.request().method() !== 'GET') { await route.fallback(); return; }
      if (mode === 'fault') await route.fulfill(refused('The bills are busy.'));
      else if (mode === 'forbidden') await route.fulfill(refused('You do not have access to this action.', 403));
      else if (mode === 'lost') await route.abort('connectionrefused');
      else await route.fallback();
    });
    // Not openPos: its last step waits for the bill list to be visible, and with the read refused the list is an empty box, which is the point of this test.
    await page.goto('/app/pos');
    const gate = page.getByTestId('shift-box');
    await expect(gate.or(page.getByTestId('bills-problem'))).toBeVisible();
    if (await gate.isVisible()) await startShiftWhenAsked(page, '0');
    await expect(page.getByTestId('bills-problem')).toHaveText('The open bills could not be read: The bills are busy.');
    await expect(page.getByTestId('bills-retry')).toBeVisible();
    await expect(page.getByTestId('bill-list')).not.toContainText('No open bills.');

    // Asked again with the server answering: the line is gone and the list says what is true (nothing is open).
    mode = 'up';
    await page.getByTestId('bills-retry').click();
    await expect(page.getByTestId('bills-problem')).toHaveCount(0);
    await expect(page.getByTestId('bill-list')).toContainText('No open bills.');

    // A refusal is a fault too (it is not a lost connection), and asking again when it is allowed clears it.
    mode = 'forbidden';
    await page.goto('/app/pos');                                                           // the till is opened again (the shift is open, so no gate): it reads the list again
    await expect(page.getByTestId('bills-problem')).toContainText('The open bills could not be read');
    mode = 'up';
    await page.getByTestId('bills-retry').click();
    await expect(page.getByTestId('bills-problem')).toHaveCount(0);

    // A lost connection is not a fault: the till's Offline mark says it, and no line about a fault is drawn.
    mode = 'lost';
    await page.goto('/app/pos');
    await expect(page.getByTestId('sync-status').locator('[data-state="offline"]')).toBeVisible();
    await expect(page.getByTestId('bills-problem')).toHaveCount(0);
  });
});
