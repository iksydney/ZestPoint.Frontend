import { Browser, Page, expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { contrastOf, newContext } from './helpers';
import { fits } from './phone-helpers';
import { figure } from './price-difference-helpers';
import { api, branchRounds, figures, makeItem, makeRate, newBill, openTill, ownerInApp, standardRate, tap, waitForSync } from './till-tax-helpers';

/**
 * The Sales Tax Report (FND-032, the website's part of the tax programme's reports): the tax on the sales of a period by rate and by the percentage each bill recorded, with the tax that
 * refunds gave back, from `GET api/v1/pos/reports/sales-tax`. The report framework draws whatever the server sends; the screen's own work is the filters, the "not recorded" cells of a bill
 * from before tax by rate was kept, the percentage with up to four decimals, the menu entry, the right and the words.
 *
 *  - A real bill with two rates (one of them included in the price) paid at the till and part refunded: every row of the report has the figures the till showed, the refund's tax is what the
 *    refund window said, the totals add up, the four views, the CSV, and the same Tax charged as the Summary Income Report.
 *  - A branch that rounds the bill's total: the Summary Income Report shows the Bill rounding line and column (and a branch that does not round shows neither).
 *  - A bill from before rates cannot be made here (nothing in the specs writes to the database), so the "not recorded" cells and the Basis column are shown from an answer written to look like the
 *    server's (the server's own rows for such a bill are held by the backend's `TaxReportsLedgerTests`); the loading, empty and error states are shown the same way.
 *  - Who may open it: an accountant reads and exports it; a cashier has no entry and is refused by the server.
 *  - Both themes at 4.5 to 1, and a 390 px phone.
 */

async function openReport(page: Page, key: string): Promise<void> {
  await page.locator('[data-testid="main-nav"] [data-nav="reports.sell"]').click();
  await page.locator(`[data-testid="hub-list"] [data-nav="${key}"]`).click();
  await expect(page.getByTestId('report-title')).toBeVisible();
  await expect(page.getByTestId('report-table')).toBeVisible();
}

interface Table { head: string[]; rows: Record<string, string>[]; totals: Record<string, string> | null }

/** The table as the page shows it: the column names, each row by column name, and the totals row. */
async function readTable(page: Page): Promise<Table> {
  return page.evaluate(() => {
    const table = document.querySelector('[data-testid="report-table"] table')!;
    const head = [...table.querySelectorAll('thead th')].map((h) => (h.textContent ?? '').replace(/[▲▼]/g, '').replace(/\s+/g, ' ').trim());
    const read = (tr: Element): Record<string, string> => Object.fromEntries([...tr.querySelectorAll('td')].map((td, i) => [head[i] ?? String(i), (td.textContent ?? '').replace(/\s+/g, ' ').trim()]));
    const rows = [...table.querySelectorAll('tbody tr')].filter((tr) => tr.getAttribute('data-testid') !== 'report-totals' && tr.querySelectorAll('td').length > 1).map(read);
    const totals = table.querySelector('[data-testid="report-totals"]');
    return { head, rows, totals: totals ? read(totals) : null };
  });
}

/** The headline figures above the table, by their label. */
async function metrics(page: Page): Promise<Record<string, number>> {
  const cards = await page.locator('[data-testid="report-summary"] > div').evaluateAll((els) => els.map((e) => [e.querySelector('p:nth-of-type(1)')?.textContent?.trim() ?? '', e.querySelector('p:nth-of-type(2)')?.textContent?.trim() ?? '']));
  return Object.fromEntries(cards.map(([label, value]) => [label, Number(value!.replace(/[^0-9.\-]/g, ''))]));
}

async function showBy(page: Page, view: string): Promise<void> {
  await page.getByTestId('filter-view').selectOption(view);
  await page.getByTestId('filter-apply').click();
}

test.describe('The Sales Tax Report', () => {
  test('a bill with two rates, paid at the till and part refunded, is in the report as the till showed it, with the refund\'s tax, in four views, as a CSV, and at the Summary Income Report\'s Tax charged', async ({ page }) => {
    test.setTimeout(420_000);
    await ownerInApp(page);
    await standardRate(page);                                         // the default rate: Std 7.5 %, prices exclude tax
    const zero = await makeRate(page, 'Zero', 0);
    await makeItem(page, 'Bread', 500, { taxRateId: zero });
    await makeItem(page, 'Soap', 1075, { pricesIncludeTax: true });   // the default rate, the price already includes the tax
    await makeItem(page, 'Cable', 2000);                              // the default rate, tax added
    await openTill(page);
    await newBill(page, 'Two rates');
    await tap(page, 'Bread', 2);
    await tap(page, 'Soap');
    await tap(page, 'Cable');
    const bill = page.getByTestId('current-bill');
    await expect(bill.getByTestId('bill-total')).toContainText('4,225.00');
    const tillStd = await figures(bill.getByTestId('tax-row-Std'));
    const tillZero = await figures(bill.getByTestId('tax-row-Zero'));
    expect(tillStd).toEqual(['3,000.00', '225.00', '3,225.00']);
    expect(tillZero).toEqual(['1,000.00', '0.00', '1,000.00']);
    await waitForSync(page);
    await page.getByTestId('pay').click();
    await page.getByTestId('pay-confirm').click();
    await expect(page.getByTestId('bill-status')).toHaveText('Paid');

    // A refund of 1,000.00, straight after paying: the refund window says how much of it was tax.
    await page.getByTestId('refund-open').click();
    const dialog = page.getByTestId('refund-dialog');
    await dialog.getByTestId('refund-open-0').click();
    await dialog.getByTestId('refund-amount').fill('1000');
    await dialog.getByTestId('refund-reason').fill('One loaf was stale');
    await dialog.getByTestId('refund-submit').click();
    await expect(dialog.getByTestId('refund-done')).toContainText('53.25 of it was tax.');

    await dialog.getByTestId('refund-done').waitFor();
    await page.keyboard.press('Escape');
    await openReport(page, 'pos.report.tax');
    await expect(page.getByTestId('report-title')).toHaveText('Sales Tax Report');
    const t = await readTable(page);
    expect(t.head).toEqual(['Rate', 'Percent', 'Net sales', 'Tax charged', 'Gross sales', 'Tax refunded', 'Net tax', 'Basis']);
    expect(t.rows.map((r) => r['Rate'])).toEqual(['Zero', 'Std']);
    const row = (name: string): Record<string, string> => t.rows.find((r) => r['Rate'] === name)!;
    // Each row is what the till showed for that rate.
    expect([row('Std')['Percent'], row('Zero')['Percent']]).toEqual(['7.5%', '0%']);
    expect([figure(row('Std')['Net sales']), figure(row('Std')['Tax charged']), figure(row('Std')['Gross sales'])]).toEqual(tillStd.map(figure));
    expect([figure(row('Zero')['Net sales']), figure(row('Zero')['Tax charged']), figure(row('Zero')['Gross sales'])]).toEqual(tillZero.map(figure));
    // The refund's share of the tax (225.00 x 1,000.00 / 4,225.00), and what is left of the tax charged.
    expect([figure(row('Std')['Tax refunded']), figure(row('Std')['Net tax'])]).toEqual([53.25, 171.75]);
    expect([figure(row('Zero')['Tax refunded']), figure(row('Zero')['Net tax'])]).toEqual([0, 0]);
    expect(row('Std')['Basis']).toBe('');
    // Net plus tax is gross on every row, and the totals row adds the rows up.
    for (const r of t.rows) expect(figure(r['Net sales']) + figure(r['Tax charged'])).toBeCloseTo(figure(r['Gross sales']), 2);
    expect(t.totals).not.toBeNull();
    expect(t.totals!['Rate']).toBe('Total');
    expect([figure(t.totals!['Net sales']), figure(t.totals!['Tax charged']), figure(t.totals!['Gross sales']), figure(t.totals!['Tax refunded']), figure(t.totals!['Net tax'])]).toEqual([4000, 225, 4225, 53.25, 171.75]);
    expect(await metrics(page)).toEqual({ 'Tax charged': 225, 'Tax refunded': 53.25, 'Net tax': 171.75 });
    await expect(page.getByTestId('report-notes')).toContainText('tax charged here is the same figure as Tax charged on the Summary Income Report');
    await expect(page.getByTestId('report-count')).toHaveText('Showing 1-2 of 2');

    // The four views: the first column names the branch, the business day or the month, and the figures are the same.
    await showBy(page, 'branch');
    await expect.poll(async () => (await readTable(page)).head[0]).toBe('Branch');
    expect((await readTable(page)).rows).toHaveLength(2);
    await showBy(page, 'day');
    await expect.poll(async () => (await readTable(page)).head[0]).toBe('Business date');
    const byDay = await readTable(page);
    expect(byDay.rows[0]!['Business date']).toMatch(/^\d{2} [A-Z][a-z]{2} \d{4}$/);
    expect(byDay.rows.map((r) => figure(r['Tax charged']))).toEqual([0, 225]);
    await showBy(page, 'month');
    await expect.poll(async () => (await readTable(page)).head[0]).toBe('Month');
    expect((await readTable(page)).rows[0]!['Month']).toMatch(/^\d{4}-\d{2}$/);
    await showBy(page, 'rate');
    await expect.poll(async () => (await readTable(page)).head[0]).toBe('Rate');

    // The CSV: the same report, with the same filters.
    const download = page.waitForEvent('download');
    await page.getByTestId('report-export').click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('sales-tax.csv');
    const csv = readFileSync((await file.path())!, 'utf8');
    expect(csv).toContain('Sales Tax Report');                                                          // the file names the report, then lists its columns and rows
    expect(csv).toContain('Tax refunded');
    const std = csv.split(/\r?\n/).find((line) => line.includes('Std'))!;
    expect(std, 'a row for Std').toBeTruthy();
    expect(std).toContain('53.25');
    expect(std).toContain('171.75');

    // The Summary Income Report's Tax charged is the same figure, and a company whose branches do not round has no Bill rounding line.
    await openReport(page, 'pos.report.income');
    const income = page.getByTestId('report-table');
    await expect(income.locator('tr', { hasText: 'Tax charged' }).first()).toContainText('225.00');
    await expect(income).not.toContainText('Bill rounding');
  });

  test('a branch that rounds the bill\'s total: the Summary Income Report shows the Bill rounding line and column, and its Tax charged is the Sales Tax Report\'s', async ({ page }) => {
    test.setTimeout(420_000);
    await ownerInApp(page);
    await standardRate(page);
    await makeItem(page, 'Odd', 99.99);                               // 99.99 + 7.5 % = 107.49 (7.49925 is 7.50), rounded to the nearest 0.05 it is 107.50
    await branchRounds(page, 0.05);
    await openTill(page);
    await newBill(page, 'Rounded');
    await tap(page, 'Odd');
    await expect(page.getByTestId('bill-total')).toContainText('107.50');
    await expect(page.getByTestId('bill-rounding')).toBeVisible();
    await waitForSync(page);
    await page.getByTestId('pay').click();
    await page.getByTestId('pay-confirm').click();
    await expect(page.getByTestId('bill-status')).toHaveText('Paid');

    await openReport(page, 'pos.report.income');
    const income = page.getByTestId('report-table');
    await expect(income.locator('tr', { hasText: 'Bill rounding' }).first()).toContainText('0.01');
    await expect(income.locator('tr', { hasText: 'Tax charged' }).first()).toContainText('7.50');
    await showBy(page, 'branch');
    await expect.poll(async () => (await readTable(page)).head).toContain('Bill rounding');
    const byBranch = await readTable(page);
    expect(byBranch.rows).toHaveLength(1);
    expect(figure(byBranch.rows[0]!['Bill rounding'])).toBe(0.01);

    await openReport(page, 'pos.report.tax');
    const t = await readTable(page);
    expect(t.rows).toHaveLength(1);
    expect(t.rows[0]!['Rate']).toBe('Std');
    expect(figure(t.rows[0]!['Tax charged'])).toBe(7.5);
    expect(figure(t.totals!['Tax charged'])).toBe(7.5);
    expect(t.head).not.toContain('Bill rounding');                     // the rounding is not tax: the tax report does not carry it
  });

  /** An answer written to look like the server's, for a period that holds a bill from before tax by rate was kept and a rate whose percentage has three decimals. */
  function answer(over: { rows?: object[]; total?: number } = {}): object {
    const col = (key: string, label: string, type = 'text') => ({ key, label, type, unit: null, sortable: false });
    const old = 'From before tax by rate was recorded: tax at the bill\'s one old rate; net and gross not recorded';
    const rows = over.rows ?? [
      { rate: 'VAT', percent: 7.5, net: null, tax: 150, gross: null, refunded: 0, netTax: 150, basis: old },
      { rate: 'Reduced', percent: 7.125, net: 1000, tax: 71.25, gross: 1071.25, refunded: 10, netTax: 61.25, basis: null }
    ];
    return {
      successful: true, message: null, code: null, errors: null,
      result: {
        key: 'sales-tax', title: 'Sales Tax Report', description: 'The tax on the sales of the period by rate and percentage.',
        columns: [col('rate', 'Rate'), col('percent', 'Percent', 'percent'), col('net', 'Net sales', 'money'), col('tax', 'Tax charged', 'money'), col('gross', 'Gross sales', 'money'), col('refunded', 'Tax refunded', 'money'), col('netTax', 'Net tax', 'money'), col('basis', 'Basis')],
        rows, totals: rows.length ? { rate: 'Total', net: 1000, tax: 221.25, gross: 1071.25, refunded: 10, netTax: 211.25 } : null,
        summary: [{ label: 'Tax charged', value: 221.25, type: 'money', hint: 'On sales closed in the period.' }, { label: 'Tax refunded', value: 10, type: 'money', hint: null }, { label: 'Net tax', value: 211.25, type: 'money', hint: null },
          { label: 'Bills from before tax by rate was recorded', value: 1, type: 'int', hint: 'Tax only: no net or gross.' }],
        notes: ['1 bill(s) in the period were closed before tax by rate was recorded. They are listed by the one rate they were charged at, with the tax only: their net and gross were not recorded, are left blank, and are left out of the Net and Gross totals.'],
        currencyCode: 'USD', timeZoneId: 'UTC', generatedAtUtc: new Date().toISOString(), from: '2026-11-01T00:00:00Z', to: '2026-11-30T00:00:00Z', filters: { view: 'rate' },
        page: 1, pageSize: 50, total: rows.length, truncated: false, integrationStatus: null
      }
    };
  }

  test('a bill from before tax by rate was kept shows its tax with Net and Gross as "not recorded" and its Basis; a percentage keeps its decimals; loading, empty and error states (the answers are written to look like the server\'s)', async ({ page }) => {
    test.setTimeout(240_000);
    await ownerInApp(page);
    let hold: () => void = () => undefined;
    let mode: 'normal' | 'slow' | 'empty' | 'broken' = 'slow';
    const gate = new Promise<void>((resolve) => { hold = resolve; });
    await page.route('**/api/v1/pos/reports/sales-tax**', async (route) => {
      if (mode === 'slow') await gate;
      if (mode === 'broken') return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ successful: false, message: 'The report could not be worked out. Try again.', code: 'error', errors: null, result: null }) });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mode === 'empty' ? answer({ rows: [] }) : answer()) });
    });

    // Loading: the page says so until the answer comes.
    await page.goto('/app/pos/reports/sales-tax');
    await expect(page.getByTestId('report-loading')).toBeVisible();
    mode = 'normal';
    hold();
    await expect(page.getByTestId('report-table')).toBeVisible();

    // The bill from before: only its tax is known.
    const t = await readTable(page);
    const old = t.rows.find((r) => r['Rate'] === 'VAT')!;
    expect([old['Net sales'], old['Gross sales']]).toEqual(['not recorded', 'not recorded']);
    expect(figure(old['Tax charged'])).toBe(150);
    expect(old['Basis']).toContain('net and gross not recorded');
    await expect(page.locator('[data-testid="report-table"] td[data-state="not-recorded"]')).toHaveCount(2);
    // A rate with a percentage of three decimals is not cut to one, and a recorded row has real figures and an empty Basis.
    const reduced = t.rows.find((r) => r['Rate'] === 'Reduced')!;
    expect(reduced['Percent']).toBe('7.125%');
    expect([figure(reduced['Net sales']), figure(reduced['Gross sales'])]).toEqual([1000, 1071.25]);
    expect(reduced['Basis']).toBe('');
    // The totals leave the old bill's net and gross out, so they are figures, not "not recorded", and the notes say so.
    expect(figure(t.totals!['Net sales'])).toBe(1000);
    await expect(page.getByTestId('report-notes')).toContainText('left out of the Net and Gross totals');
    expect((await metrics(page))['Bills from before tax by rate was recorded']).toBe(1);

    // Empty: a period with no sales says so plainly.
    mode = 'empty';
    await page.getByTestId('report-refresh').click();
    await expect(page.getByTestId('report-empty')).toHaveText('Nothing matches these filters.');
    await expect(page.getByTestId('report-count')).toHaveText('No rows');

    // Error: the server's sentence, and Try again works.
    mode = 'broken';
    await page.getByTestId('report-refresh').click();
    await expect(page.getByTestId('report-error')).toContainText('The report could not be worked out. Try again.');
    await expect(page.getByTestId('report-table')).toHaveCount(0);
    mode = 'normal';
    await page.getByTestId('report-error').getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByTestId('report-table')).toBeVisible();
  });

  /** A person with a PIN and one ready-made role, signed in in a browser of their own. */
  async function staffIn(page: Page, browser: Browser, slug: string, name: string, roleKey: string, pin: string): Promise<Page> {
    await page.goto('/app/staff');
    await page.getByTestId('add-staff').click();
    await page.getByTestId('new-name').fill(name);
    await page.getByTestId('new-pin').fill(pin);
    await page.getByTestId(`new-role-${roleKey}`).check();
    await page.getByTestId('create-staff').click();
    const code = (await page.getByTestId('staff-added-code').innerText()).trim();
    await page.getByTestId('staff-added-done').click();
    const own = await newContext(browser);
    await own.page.goto('/login');
    await own.page.getByTestId('login-slug').fill(slug);
    await own.page.getByTestId('mode-pin').click();
    await own.page.getByTestId('login-code').fill(code);
    await own.page.getByTestId('login-pin').fill(pin);
    await own.page.getByTestId('login-submit').click();
    await expect(own.page).toHaveURL(/\/app\//);
    return own.page;
  }

  test('an accountant reads and exports it; a cashier has no entry, is turned back from the address and is refused by the server (403 on the report, the CSV and the clearing of a price difference)', async ({ page, browser }) => {
    test.setTimeout(420_000);
    const who = await ownerInApp(page);

    const accountant = await staffIn(page, browser, who.slug, 'Ada Accountant', 'accountant', '4827');
    await accountant.locator('[data-testid="main-nav"] [data-nav="reports.sell"]').click();
    await expect(accountant.locator('[data-testid="hub-list"] [data-nav="pos.report.tax"]')).toBeVisible();
    await expect(accountant.locator('[data-testid="hub-list"] [data-nav="pos.report.pricediffs"]')).toHaveCount(0);   // approving voids is not an accountant's right
    await accountant.locator('[data-testid="hub-list"] [data-nav="pos.report.tax"]').click();
    await expect(accountant.getByTestId('report-table')).toBeVisible();
    await expect(accountant.getByTestId('report-export')).toBeVisible();
    expect((await api(accountant, 'GET', '/api/v1/pos/reports/sales-tax')).status).toBe(200);
    expect((await api(accountant, 'GET', '/api/v1/pos/reports/price-differences')).status).toBe(403);

    const cashier = await staffIn(page, browser, who.slug, 'Cash Only', 'cashier', '7391');
    await expect(cashier.locator('a[href="/app/pos/reports/sales-tax"]')).toHaveCount(0);
    await expect(cashier.locator('a[href="/app/pos/reports/price-differences"]')).toHaveCount(0);
    await cashier.goto('/app/pos/reports/sales-tax');
    await expect(cashier).not.toHaveURL(/sales-tax/);                                                                  // turned back by the screen's guard
    await cashier.goto('/app/pos/reports/price-differences');
    await expect(cashier).not.toHaveURL(/price-differences/);
    expect((await api(cashier, 'GET', '/api/v1/pos/reports/sales-tax')).status).toBe(403);
    expect((await api(cashier, 'GET', '/api/v1/pos/reports/sales-tax?format=csv')).status).toBe(403);
    expect((await api(cashier, 'GET', '/api/v1/pos/reports/price-differences')).status).toBe(403);
    const cleared = await api(cashier, 'POST', '/api/v1/orders/price-differences/00000000-0000-4000-8000-000000000001/clear', { reason: 'I would like to' });
    expect(cleared.status).toBe(403);
  });

  /** The report with the old bill and the three-decimal rate, in whichever company is signed in, so every kind of cell is on show. */
  async function onShow(page: Page): Promise<void> {
    await page.route('**/api/v1/pos/reports/sales-tax**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer()) }));
    await page.goto('/app/pos/reports/sales-tax');
    await expect(page.getByTestId('report-table')).toBeVisible();
    await expect(page.locator('[data-testid="report-table"] td[data-state="not-recorded"]')).toHaveCount(2);
  }

  async function readable(page: Page, theme: 'dark' | 'light'): Promise<void> {
    const luminance = await page.evaluate(() => {
      for (let e: Element | null = document.querySelector('main h1') ?? document.body; e; e = e.parentElement) {
        const c = getComputedStyle(e).backgroundColor.match(/[\d.]+/g)!.map(Number);
        if ((c[3] ?? 1) > 0.9) return (0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!) / 255;
      }
      return 1;
    });
    expect(luminance < 0.5 ? 'dark' : 'light').toBe(theme);
    for (const selector of [
      '[data-testid="report-table"] thead th', '[data-testid="report-table"] tbody td', '[data-testid="report-table"] td[data-state="not-recorded"]', '[data-testid="report-totals"] td',
      '[data-testid="report-summary"] p', '[data-testid="report-notes"] li', '[data-testid="report-count"]', '[data-testid="report-title"]'
    ]) expect(await contrastOf(page, selector), `${theme}: ${selector}`).toBeGreaterThanOrEqual(4.5);
  }

  test('in a dark and a light company every cell of the report, the figures above it and its notes meet 4.5 to 1, and a 390 px phone has no sideways scroll', async ({ page, browser }) => {
    test.setTimeout(420_000);
    await ownerInApp(page);                                                         // a bar is dark
    await onShow(page);
    await readable(page, 'dark');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(page.getByTestId('report-table')).toBeVisible();
    await fits(page, 'the Sales Tax Report on a phone');
    const light = await newContext(browser);
    await ownerInApp(light.page, 'Restaurant');                                    // a restaurant is light
    await onShow(light.page);
    await readable(light.page, 'light');
    await light.context.close();
  });
});
