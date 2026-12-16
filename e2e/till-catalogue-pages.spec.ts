import { Page, expect, test } from '@playwright/test';
import { openPos } from './helpers';
import { ownerInApp, api, openTill, newBill } from './till-tax-helpers';

/**
 * FND-233, website half (W11). The till read the catalogue once, as one page of 500 items, so a shop with more items could not sell the 501st: its tile was missing and a scan of its barcode said there was
 * no such item. The server now lists the catalogue in a total order (the name, then the id) and clamps a page to 500, and it answers a barcode on its own (`catalog/products/barcode/{code}?branchId`). The
 * till therefore reads the pages one after the other until the items it has reached the `total` the server gave, saves all of them for working offline, and asks the server about a barcode it does not
 * know (an item made a moment ago on another screen is not in what the till read). With no connection it can only say so.
 *
 * The first test uses the real server: 530 items, with prices and barcodes, are brought in through the real file import, the item that must be reachable sorts after all of them ("Zulu Item", the 530th, where
 * the old read stopped at the 500th). The others make up the server's pages, because a server that repeats an item, ends early or fails on the second page cannot be made to on demand: they test what the
 * till does with each page it is given.
 */

const TOTAL = 530;
const bulk = (n: number): string => `Bulk Item ${String(n).padStart(3, '0')}`;
const code = (n: number): string => `9${String(n).padStart(11, '0')}`;
const LATE = 'Zulu Item';
const LATE_CODE = code(900);

/** The company's 530 items through the real import: 529 "Bulk Item nnn" and "Zulu Item", each with a price and a barcode. */
async function importCatalogue(page: Page): Promise<void> {
  const rows = Array.from({ length: TOTAL - 1 }, (_, i) => ({ name: bulk(i + 1), unit: 'each', sellingPrice: '100', barcode: code(i + 1) }));
  rows.push({ name: LATE, unit: 'each', sellingPrice: '250', barcode: LATE_CODE });
  const branches = (await api(page, 'GET', '/api/v1/branches')).body.result as { id: string }[];
  const done = await api(page, 'POST', '/api/v1/inventory/items/import', { branchId: branches[0]!.id, dryRun: false, rows });
  expect(done.status, JSON.stringify(done.body).slice(0, 300)).toBe(200);
  expect(done.body.result.imported).toBe(true);
}

/** How many items the device kept for working offline (what the till saved at its last read), or -1 when it kept none. */
const keptItems = (page: Page): Promise<number> => page.evaluate(() => new Promise<number>((resolve, reject) => {
  const open = indexedDB.open('zestpoint');
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const db = open.result;
    const all = db.transaction('lookups').objectStore('lookups').getAll();
    all.onerror = () => reject(all.error);
    all.onsuccess = () => {
      const row = (all.result as { key: string; data: unknown }[]).find((r) => r.key.endsWith(':products'));
      db.close();
      resolve(Array.isArray(row?.data) ? (row!.data as unknown[]).length : -1);
    };
  };
}));

const listUrl = /\/api\/v1\/catalog\/products\?/;
const barcodeUrl = /\/api\/v1\/catalog\/products\/barcode\//;
const pageOf = (url: string): number => Number(new URL(url).searchParams.get('page') ?? '1');
const envelope = (result: unknown) => ({ result, message: null, code: null, errors: null, successful: true });

/** The server's own shape of an item (one real one is read), for the made-up pages. */
async function realProduct(page: Page): Promise<Record<string, unknown>> {
  const made = await api(page, 'POST', '/api/v1/inventory/items', { name: 'Seed Item', kind: 'FinishedGood', baseUnit: 'Each', sellingPrice: 100, minimumLevel: 0, reorderLevel: 0, targetDaysOfStock: 14, averageCost: 0, isActive: true });
  expect(made.status, JSON.stringify(made.body).slice(0, 200)).toBe(201);
  const list = await api(page, 'GET', '/api/v1/catalog/products?search=Seed%20Item&pageSize=5');
  return (list.body.result.items as Record<string, unknown>[])[0]!;
}

test.describe('The till reads the whole catalogue, page by page (FND-233)', () => {
  test('a shop with 530 items can sell the last one, scan an item made after the till read, and say so when a barcode is unknown', async ({ page }) => {
    test.setTimeout(240_000);
    await ownerInApp(page);
    await importCatalogue(page);

    const lists: number[] = [];
    const sizes = new Set<string>();
    const scanned: string[] = [];
    page.on('request', (r) => {
      if (listUrl.test(r.url()) && !barcodeUrl.test(r.url())) { lists.push(pageOf(r.url())); sizes.add(new URL(r.url()).searchParams.get('pageSize') ?? ''); }
      if (barcodeUrl.test(r.url())) scanned.push(decodeURIComponent(new URL(r.url()).pathname.split('/').pop()!) + '|' + new URL(r.url()).searchParams.get('branchId'));
    });

    await openTill(page);
    await newBill(page, 'Pages');

    // The first page is not all of it: page 2 was asked for, and a page 3 was not (530 items are two pages of at most 500).
    // (Page 2 is asked for a moment after page 1 is answered, so the till can be up before the request has gone: wait for the read to end, then look at what was asked.)
    await expect.poll(() => keptItems(page), { message: 'the read ended with every item saved', timeout: 30_000 }).toBe(TOTAL);
    expect(lists, 'the till asked for page 1 and for page 2').toEqual(expect.arrayContaining([1, 2]));
    expect(lists.every((n) => n <= 2), 'and for no page past the last').toBe(true);
    expect([...sizes], 'each page asks for the most the server gives').toEqual(['500']);

    // The 530th item, by name, is on the till and can be sold; the old read stopped at the 500th.
    await page.getByTestId('product-search').fill('Zulu');
    await expect(page.getByTestId(`product-${LATE}`)).toBeVisible();
    await page.getByTestId(`product-${LATE}`).click();
    await expect(page.getByTestId(`line-${LATE}`)).toBeVisible();
    await page.getByTestId('product-search').fill('');

    // An item among the first read is found by its barcode on the device: the server is not asked.
    const before = scanned.length;
    await page.getByTestId('barcode').fill(code(7));
    await page.getByTestId('barcode').press('Enter');
    await expect(page.getByTestId(`line-${bulk(7)}`)).toBeVisible();
    expect(scanned.length, 'a barcode the till already knows is not asked of the server').toBe(before);

    // The device kept all of them for working offline, not the first page.
    await expect.poll(() => keptItems(page), { message: 'what the device saved for working offline' }).toBe(TOTAL);

    // An item made a moment ago on another screen is not among those read: scanning it asks the server, which finds it, and it goes on the bill.
    const branchId = ((await api(page, 'GET', '/api/v1/branches')).body.result as { id: string }[])[0]!.id;
    const made = await api(page, 'POST', '/api/v1/inventory/items', { name: 'Late Arrival', kind: 'FinishedGood', baseUnit: 'Each', sellingPrice: 320, barcode: '5551234000017', minimumLevel: 0, reorderLevel: 0, targetDaysOfStock: 14, averageCost: 0, isActive: true });
    expect(made.status, JSON.stringify(made.body).slice(0, 200)).toBe(201);
    await page.getByTestId('barcode').fill('5551234000017');
    await page.getByTestId('barcode').press('Enter');
    await expect(page.getByTestId('line-Late Arrival')).toBeVisible();
    expect(scanned, 'the server was asked about that one barcode, for this branch').toContain(`5551234000017|${branchId}`);
    await expect(page.getByTestId('product-Late Arrival'), 'what the server found is on the till from now on').toBeVisible();

    // A barcode no item has: the server says so, and the till says it in words, adds nothing, and keeps the bill.
    const billBefore = await page.getByTestId('current-bill').innerText();
    await page.getByTestId('barcode').fill('0000000000000');
    await page.getByTestId('barcode').press('Enter');
    await expect(page.getByText('No product has the barcode 0000000000000.')).toBeVisible();
    expect(await page.getByTestId('current-bill').innerText(), 'nothing was added').toBe(billBefore);

    // An item the branch does not sell is not a missing item: the server's own sentence is shown. (A second new item, switched off for this branch before the till ever read it: the first one is on the till now.)
    const madeOff = await api(page, 'POST', '/api/v1/inventory/items', { name: 'Off Arrival', kind: 'FinishedGood', baseUnit: 'Each', sellingPrice: 150, barcode: '5551234000024', minimumLevel: 0, reorderLevel: 0, targetDaysOfStock: 14, averageCost: 0, isActive: true });
    expect(madeOff.status, JSON.stringify(madeOff.body).slice(0, 200)).toBe(201);
    const off = (await api(page, 'GET', '/api/v1/catalog/products?search=Off%20Arrival&pageSize=5')).body.result.items[0] as { id: string };
    const switched = await api(page, 'POST', '/api/v1/prices/availability', { branchId, productIds: [off.id], available: false, reason: 'Not sold here' });
    expect(switched.status, JSON.stringify(switched.body).slice(0, 300)).toBe(200);
    await page.getByTestId('barcode').fill('5551234000024');
    await page.getByTestId('barcode').press('Enter');
    await expect(page.getByText('That item is not sold at this branch.').first()).toBeVisible();

    // With no way to reach the server (the catalogue read fails too), the till opens on what the device kept: all 530, the last one included; an unknown barcode says it cannot ask.
    await page.route(/\/api\/v1\/catalog\/products(\/|\?)/, (route) => route.abort('connectionrefused'));
    await page.reload();
    await expect(page.getByTestId('product-grid')).toBeVisible();
    await page.getByTestId('product-search').fill('Zulu');
    await expect(page.getByTestId(`product-${LATE}`), 'the saved copy holds the 530th item').toBeVisible();
    await page.getByTestId('product-search').fill('');
    await page.getByTestId('new-bill').click();
    await page.getByTestId('nb-label').fill('Offline');
    await page.getByTestId('nb-create').click();
    await expect(page.getByTestId('current-bill')).toContainText('Offline');
    await page.getByTestId('barcode').fill('7770000000001');
    await page.getByTestId('barcode').press('Enter');
    await expect(page.getByText('No item on this device has the barcode 7770000000001, and there is no connection to ask the server.')).toBeVisible();
    await page.getByTestId('barcode').fill(code(8));
    await page.getByTestId('barcode').press('Enter');
    await expect(page.getByTestId(`line-${bulk(8)}`), 'a barcode the device knows still sells with no signal').toBeVisible();
  });

  test('made-up pages: more than two pages are all read, an item met twice is kept once, and the read ends when a page comes back empty', async ({ page }) => {
    test.setTimeout(150_000);
    await ownerInApp(page);
    const seed = await realProduct(page);
    const item = (n: number) => ({ ...seed, id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, name: `Made ${String(n).padStart(4, '0')}`, barcode: `8${String(n).padStart(11, '0')}`, sellingPrice: 100 });

    const asked: number[] = [];
    // 1,100 items: three pages (500, 500, 100). The server says the total on each.
    await page.route(listUrl, async (route) => {
      const url = new URL(route.request().url());
      const pg = Number(url.searchParams.get('page') ?? '1');
      asked.push(pg);
      const from = (pg - 1) * 500;
      const items = Array.from({ length: Math.max(0, Math.min(500, 1100 - from)) }, (_, i) => item(from + i + 1));
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(envelope({ items, total: 1100, page: pg, pageSize: 500 })) });
    });
    await openTill(page);
    await newBill(page, 'Made up');
    await expect.poll(() => keptItems(page), { message: 'all three pages were saved' }).toBe(1100);
    expect(asked.slice(0, 3), 'pages 1, 2 and 3 were asked for, in that order').toEqual([1, 2, 3]);
    expect(Math.max(...asked), 'and nothing past the last').toBe(3);
    await page.getByTestId('product-search').fill('Made 1100');
    await expect(page.getByTestId('product-Made 1100'), 'the last item of the last page is on the till').toBeVisible();

    // The same till, but the server repeats an item between pages (one was added while the pages were read) and then has nothing more: the till keeps the item once and stops.
    await page.unroute(listUrl);
    const asked2: number[] = [];
    await page.route(listUrl, async (route) => {
      const url = new URL(route.request().url());
      const pg = Number(url.searchParams.get('page') ?? '1');
      asked2.push(pg);
      const items = pg === 1 ? Array.from({ length: 500 }, (_, i) => item(i + 1)) : pg === 2 ? [item(500), ...Array.from({ length: 10 }, (_, i) => item(501 + i))] : [];
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(envelope({ items, total: 600, page: pg, pageSize: 500 })) });
    });
    await page.reload();
    await expect(page.getByTestId('product-grid')).toBeVisible();
    await expect.poll(() => keptItems(page), { message: 'the repeated item is kept once' }).toBe(510);
    expect(Math.max(...asked2), 'the read stopped at the empty page instead of asking for ever').toBeLessThanOrEqual(3);
    await page.getByTestId('product-search').fill('Made 0500');
    await expect(page.getByTestId('product-Made 0500')).toHaveCount(1);
  });

  test('made-up failure: a second page that fails fails the whole read, and half a catalogue is neither shown nor saved', async ({ page }) => {
    test.setTimeout(150_000);
    await ownerInApp(page);
    const seed = await realProduct(page);
    const item = (n: number) => ({ ...seed, id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, name: `Half ${String(n).padStart(4, '0')}`, barcode: `7${String(n).padStart(11, '0')}`, sellingPrice: 100 });
    await page.route(listUrl, async (route) => {
      const pg = Number(new URL(route.request().url()).searchParams.get('page') ?? '1');
      if (pg === 1) {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(envelope({ items: Array.from({ length: 500 }, (_, i) => item(i + 1)), total: 700, page: 1, pageSize: 500 })) });
      } else {
        await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ result: null, message: 'The items could not be listed just now.', code: 'server_error', errors: null, successful: false }) });
      }
    });
    await openPos(page);
    await expect(page.getByTestId('catalog-problem')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('catalog-problem')).toContainText('The items could not be read');
    await expect(page.getByTestId('product-Half 0001'), 'the first page alone is not shown as if it were the catalogue').toHaveCount(0);
    expect(await keptItems(page), 'and nothing was saved for working offline').toBe(-1);
  });
});
