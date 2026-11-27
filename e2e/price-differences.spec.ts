import { Browser, Page, expect, test } from '@playwright/test';
import { contrastOf, newContext } from './helpers';
import { fits } from './phone-helpers';
import { billOf, expectedCash, figure, makeBill, openShift, takeCashOffline } from './price-difference-helpers';
import { api, makeItem, ownerInApp } from './till-tax-helpers';

/**
 * Offline Price Differences (FND-247, the website's screen for the report and the clearing): where a till that was offline took cash that is not the total the server worked the bill out to.
 * The cash is replayed here the way a till sends it (`POST api/v1/sync`, `payment.cash` with `totalSeen`), so the server keeps all of it and records the difference.
 *
 *  - An excess (1,040.00 taken on a bill of 1,000.00) and a shortfall (950.00 taken): both are listed, the screen opens on what is open, and a manager clears each with a reason. The excess is
 *    recorded as paid back and the cash leaves the clearer's open shift (the person who took the payment may do it); the shortfall is forgiven and the bill is paid, by someone who did not take
 *    the payment. The server says each in its own words and the list follows.
 *  - The server's sentence is what the window shows when it refuses (a stale list: 409; the person who took the payment trying to forgive a shortfall: 403, the owner's rule of 2026-11-26 as the
 *    backend's batch B1b-2b has it), and the window stays open.
 *  - A supervisor (who approves voids but does not hold the refund right) clears an excess, with no shift open, is not offered the shortfall, and is refused by the server if the call is made
 *    another way; a cashier has no entry and the server refuses every call.
 *  - Loading, empty and error states; both themes at 4.5 to 1; a 390 px phone.
 */

async function openReport(page: Page): Promise<void> {
  await page.locator('[data-testid="main-nav"] [data-nav="reports.sell"]').click();
  await page.locator('[data-testid="hub-list"] [data-nav="pos.report.pricediffs"]').click();
  await expect(page.getByTestId('report-title')).toHaveText('Offline Price Differences');
  await expect(page.getByTestId('report-table')).toBeVisible();
}

interface Table { head: string[]; rows: Record<string, string>[] }

async function readTable(page: Page): Promise<Table> {
  return page.evaluate(() => {
    const table = document.querySelector('[data-testid="report-table"] table')!;
    const head = [...table.querySelectorAll('thead th')].map((h) => (h.textContent ?? '').replace(/[▲▼]/g, '').replace(/\s+/g, ' ').trim());
    const rows = [...table.querySelectorAll('tbody tr')].filter((tr) => tr.getAttribute('data-testid') !== 'report-totals' && tr.querySelectorAll('td').length > 2)
      .map((tr) => Object.fromEntries([...tr.querySelectorAll('td')].map((td, i) => [head[i] ?? String(i), (td.textContent ?? '').replace(/\s+/g, ' ').trim()])));
    return { head: head.filter((h) => h !== ''), rows };                                          // the last column of a row holds the Clear button and has no name
  });
}

async function metrics(page: Page): Promise<Record<string, number>> {
  const cards = await page.locator('[data-testid="report-summary"] > div').evaluateAll((els) => els.map((e) => [e.querySelector('p:nth-of-type(1)')?.textContent?.trim() ?? '', e.querySelector('p:nth-of-type(2)')?.textContent?.trim() ?? '']));
  return Object.fromEntries(cards.map(([label, value]) => [label, Number(value!.replace(/[^0-9.\-]/g, ''))]));
}

interface Made { excess: string; shortfall: string }

/**
 * An excess (1,040.00 taken on a bill of 1,000.00) and a shortfall (950.00 taken on another), both made the way an offline till's payments reach the server: the excess by the person signed in on
 * `page`, the shortfall by the person signed in on `shortTaker` (the same person unless another page is given). A shortfall is never forgiven by the person who took the payment.
 */
async function twoDifferences(page: Page, shortTaker: Page = page): Promise<Made> {
  await makeItem(page, 'Alpha', 1000);
  const excess = await makeBill(page, 'Excess bill', [['Alpha', 1]]);
  const shortfall = await makeBill(shortTaker, 'Short bill', [['Alpha', 1]]);
  const a = await takeCashOffline(page, excess, 1040, 1040);
  expect(a.outcome, a.message ?? '').toBe('applied');
  expect(a.message).toContain('A manager has been told');
  const b = await takeCashOffline(shortTaker, shortfall, 950, 950);
  expect(b.outcome, b.message ?? '').toBe('applied');
  return { excess, shortfall };
}

/** A person with a PIN and one ready-made role, signed in in a browser of their own (at the branch the owner is at). */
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

const clearButton = (page: Page, kind: 'excess' | 'shortfall') => page.locator(`[data-testid="pd-clear"][data-kind="${kind}"]`);

test.describe('Offline Price Differences', () => {
  test('an excess and a shortfall from offline cash are listed, and a manager clears each with a reason: paid back out of the open shift, forgiven so the bill is paid', async ({ page, browser }) => {
    test.setTimeout(420_000);
    const who = await ownerInApp(page);
    const shift = await openShift(page);
    expect(shift).toBeTruthy();
    // The shortfall was taken by a cashier, so that someone else (the owner) may forgive it; the owner took the excess and may pay it back all the same.
    const cashier = await staffIn(page, browser, who.slug, 'Cash Only', 'cashier', '7391');
    const made = await twoDifferences(page, cashier);
    const drawer = await expectedCash(page);

    await openReport(page);
    // It opens on what is open, whatever the date.
    await expect(page.getByTestId('filter-status')).toHaveValue('open');
    const t = await readTable(page);
    // The open list leaves out the columns that only a cleared item has, so Clear is in reach without scrolling sideways; the Columns menu still offers them.
    expect(t.head).toEqual(['Recorded', 'Branch', 'Bill', 'Taken by', 'Kind', 'Till total', 'Server total', 'Cash taken', 'Difference', 'Status']);
    expect(await page.getByTestId('report-table').evaluate((card) => card.scrollWidth - card.clientWidth), 'the open list does not scroll sideways at 1280 px').toBeLessThanOrEqual(1);
    await page.getByText('Columns', { exact: true }).click();
    await page.getByLabel('Reason', { exact: true }).check();
    expect((await readTable(page)).head).toContain('Reason');
    await page.getByLabel('Reason', { exact: true }).uncheck();
    expect((await readTable(page)).head).not.toContain('Reason');
    await page.getByText('Columns', { exact: true }).click();
    expect(t.rows).toHaveLength(2);
    const excess = t.rows.find((r) => r['Kind'].startsWith('Owed back'))!;
    const short = t.rows.find((r) => r['Kind'].startsWith('Short'))!;
    expect([figure(excess['Till total']), figure(excess['Server total']), figure(excess['Cash taken']), figure(excess['Difference']), excess['Status']]).toEqual([1040, 1000, 1040, 40, 'Open']);
    expect([figure(short['Till total']), figure(short['Server total']), figure(short['Cash taken']), figure(short['Difference']), short['Status']]).toEqual([950, 1000, 950, 50, 'Open']);
    expect(await metrics(page)).toEqual({ 'Owed back to customers, open': 40, 'Still to collect, open': 50, Listed: 2 });

    // The excess: the window says what clearing does, and the cash leaves this person's open shift.
    await clearButton(page, 'excess').click();
    const dialog = page.getByTestId('pd-dialog');
    await expect(dialog).toHaveAttribute('data-kind', 'excess');
    await expect(dialog.getByTestId('pd-fact-till')).toContainText('1,040.00');
    await expect(dialog.getByTestId('pd-fact-server')).toContainText('1,000.00');
    await expect(dialog.getByTestId('pd-fact-cash')).toContainText('1,040.00');
    await expect(dialog.getByTestId('pd-fact-difference')).toContainText('40.00');
    await expect(dialog.getByTestId('pd-explain')).toContainText('was paid back to the customer in cash');
    await expect(dialog.getByTestId('pd-explain')).toContainText('The cash comes out of your open shift');
    await expect(dialog.getByTestId('pd-explain')).toContainText('that shift will expect');
    await expect(dialog.getByTestId('pd-confirm')).toHaveText('Record as paid back');
    // A reason is needed: nothing can be sent without one, and a short one is told so.
    await expect(dialog.getByTestId('pd-confirm')).toBeDisabled();
    await dialog.getByTestId('pd-reason').fill('ab');
    await expect(dialog.getByTestId('pd-reason-error')).toHaveText('Say why, in at least 3 letters.');
    await expect(dialog.getByTestId('pd-confirm')).toBeDisabled();
    await dialog.getByTestId('pd-reason').fill('Handed back at the till');
    await expect(dialog.getByTestId('pd-reason-error')).toHaveCount(0);
    await dialog.getByTestId('pd-confirm').click();
    await expect(page.getByTestId('pd-dialog')).toHaveCount(0);
    await expect(page.locator('zp-toast-host').getByText('Recorded as paid back to the customer.')).toBeVisible();   // the server's own sentence
    // The list follows: only the shortfall is open now.
    await expect(clearButton(page, 'excess')).toHaveCount(0);
    await expect.poll(async () => (await metrics(page))['Owed back to customers, open']).toBe(0);
    expect((await readTable(page)).rows).toHaveLength(1);
    const paid = await billOf(page, made.excess);
    expect(paid.priceDifferences[0]).toMatchObject({ kind: 'OwedBack', amount: 40, status: 'Cleared', clearedHow: 'PaidBack' });
    expect(drawer - (await expectedCash(page))).toBeCloseTo(40, 2);                                           // the money went out of the manager's own shift

    // What was cleared is under Cleared, with how, by whom and why.
    await page.getByTestId('filter-status').selectOption('cleared');
    await page.getByTestId('filter-apply').click();
    await expect.poll(async () => (await readTable(page)).rows[0]?.['Status']).toBe('Cleared');            // the list was read again: the open one is gone and the cleared one is there
    const done = (await readTable(page)).rows[0]!;
    expect((await readTable(page)).rows).toHaveLength(1);
    expect((await readTable(page)).head).toEqual(['Recorded', 'Branch', 'Bill', 'Taken by', 'Kind', 'Till total', 'Server total', 'Cash taken', 'Difference', 'Status', 'Cleared as', 'Cleared by', 'Cleared at', 'Reason']);
    expect([done['Status'], done['Cleared as'], done['Reason']]).toEqual(['Cleared', 'Paid back', 'Handed back at the till']);
    expect(done['Cleared by']).toMatch(/\S/);

    // The shortfall: forgiven. The bill is then paid and the amount is booked as a discount given.
    await page.getByTestId('filter-status').selectOption('open');
    await page.getByTestId('filter-apply').click();
    await expect(clearButton(page, 'shortfall')).toBeVisible();
    await clearButton(page, 'shortfall').click();
    await expect(dialog).toHaveAttribute('data-kind', 'shortfall');
    await expect(dialog.getByTestId('pd-explain')).toContainText('Clearing forgives it: the bill counts as paid');
    await expect(dialog.getByTestId('pd-explain')).toContainText('Forgiving a shortfall is for the owner or a general manager, and never for the person who took the payment');
    await expect(dialog.getByTestId('pd-confirm')).toHaveText('Forgive the shortfall');
    await dialog.getByTestId('pd-reason').fill('Regular customer, the till was short by mistake');
    await dialog.getByTestId('pd-confirm').click();
    await expect(page.getByTestId('pd-dialog')).toHaveCount(0);
    await expect(page.getByTestId('report-empty')).toBeVisible();
    const forgiven = await billOf(page, made.shortfall);
    expect(forgiven).toMatchObject({ status: 'Paid', writtenOff: 50 });
    expect(forgiven.priceDifferences[0]).toMatchObject({ kind: 'Shortfall', status: 'Cleared', clearedHow: 'WrittenOff' });
    expect(await metrics(page)).toEqual({ 'Owed back to customers, open': 0, 'Still to collect, open': 0, Listed: 0 });
  });

  test('when the server refuses or the list is stale its own sentence is shown in the window, which stays open', async ({ page }) => {
    test.setTimeout(420_000);
    await ownerInApp(page);
    await openShift(page);
    const made = await twoDifferences(page);
    await openReport(page);

    // A stale list: someone else cleared the excess a moment ago (409, "already cleared"); the window keeps what was typed, says so, and the list is read again.
    await clearButton(page, 'excess').click();
    const dialog = page.getByTestId('pd-dialog');
    await dialog.getByTestId('pd-reason').fill('Paid back by my colleague');
    const id = (await billOf(page, made.excess)).priceDifferences[0]!.id;
    const early = await api(page, 'POST', `/api/v1/orders/price-differences/${id}/clear`, { reason: 'Cleared from another screen' });
    expect(early.status).toBe(200);
    await dialog.getByTestId('pd-confirm').click();
    await expect(dialog.getByTestId('pd-error')).toHaveText('That price difference was already cleared.');
    await expect(dialog.getByTestId('pd-reason')).toHaveValue('Paid back by my colleague');
    await expect(dialog.getByTestId('pd-confirm')).toBeEnabled();
    await dialog.getByTestId('pd-cancel').click();
    await expect(page.getByTestId('pd-dialog')).toHaveCount(0);
    await expect(clearButton(page, 'excess')).toHaveCount(0);                                                  // the list was read again
    expect((await billOf(page, made.excess)).priceDifferences[0]).toMatchObject({ status: 'Cleared', clearedHow: 'PaidBack' });   // and nothing was recorded twice

    // A refusal (403): the owner took this payment, so the owner may not forgive its shortfall (the owner's rule of 2026-11-26). The button is offered (the owner holds the refund right), the server
    // refuses in its own words, the window shows them and stays open, and nothing changes.
    await clearButton(page, 'shortfall').click();
    await dialog.getByTestId('pd-reason').fill('I would like to forgive it');
    await dialog.getByTestId('pd-confirm').click();
    await expect(dialog.getByTestId('pd-error')).toHaveText('A shortfall cannot be forgiven by the person who took the payment. Ask the owner or another general manager to clear it.');
    await expect(dialog.getByTestId('pd-confirm')).toBeEnabled();
    await dialog.getByTestId('pd-reason').fill('I would like to forgive it, please');
    await expect(dialog.getByTestId('pd-error')).toHaveCount(0);                                              // typing again takes the old refusal away
    await dialog.getByTestId('pd-cancel').click();
    expect((await billOf(page, made.shortfall)).priceDifferences[0]!.status).toBe('Open');
  });

  test('a supervisor, who approves voids but is not the owner or a general manager, clears an excess with no shift open, and is not offered the shortfall; a cashier has no entry and the server refuses every call', async ({ page, browser }) => {
    test.setTimeout(420_000);
    const who = await ownerInApp(page);
    const made = await twoDifferences(page);
    const supervisor = await staffIn(page, browser, who.slug, 'Sam Supervisor', 'supervisor', '4827');
    await supervisor.locator('[data-testid="main-nav"] [data-nav="reports.sell"]').click();
    await supervisor.locator('[data-testid="hub-list"] [data-nav="pos.report.pricediffs"]').click();
    await expect(supervisor.getByTestId('report-table')).toBeVisible();
    await expect(supervisor.locator('[data-testid="pd-clear"][data-kind="excess"]')).toBeVisible();
    await expect(supervisor.locator('[data-testid="pd-clear"][data-kind="shortfall"]')).toHaveCount(0);
    await expect(supervisor.getByTestId('pd-owner-only')).toHaveText('Owner or general manager');
    expect(await supervisor.getByTestId('pd-owner-only').count()).toBe(1);
    expect(await contrastOf(supervisor, '[data-testid="pd-owner-only"]'), 'the words that stand in for the button').toBeGreaterThanOrEqual(4.5);

    // The excess: the supervisor has no shift open, and the window says the cash is then counted in no drawer.
    await supervisor.locator('[data-testid="pd-clear"][data-kind="excess"]').click();
    const dialog = supervisor.getByTestId('pd-dialog');
    await expect(dialog.getByTestId('pd-explain')).toContainText('You have no shift open, so the cash will be counted in no drawer.');
    await dialog.getByTestId('pd-reason').fill('Returned in cash by the supervisor');
    await dialog.getByTestId('pd-confirm').click();
    await expect(supervisor.getByTestId('pd-dialog')).toHaveCount(0);
    expect((await billOf(page, made.excess)).priceDifferences[0]).toMatchObject({ status: 'Cleared', clearedHow: 'PaidBack' });
    // The same refusal by the server when the call is made another way: a supervisor does not hold the refund right.
    const shortId = (await billOf(page, made.shortfall)).priceDifferences[0]!.id;
    const forgiven = await api(supervisor, 'POST', `/api/v1/orders/price-differences/${shortId}/clear`, { reason: 'I would like to forgive it' });
    expect(forgiven.status).toBe(403);
    expect(forgiven.body.message).toBe('A shortfall can be forgiven only by the owner or a general manager. Ask one of them to clear it.');
    expect((await billOf(page, made.shortfall)).priceDifferences[0]!.status).toBe('Open');

    const cashier = await staffIn(page, browser, who.slug, 'Cash Only', 'cashier', '7391');
    await expect(cashier.locator('a[href="/app/pos/reports/price-differences"]')).toHaveCount(0);
    await cashier.goto('/app/pos/reports/price-differences');
    await expect(cashier).not.toHaveURL(/price-differences/);
    expect((await api(cashier, 'GET', '/api/v1/pos/reports/price-differences')).status).toBe(403);
    const id = (await billOf(page, made.shortfall)).priceDifferences[0]!.id;
    const refused = await api(cashier, 'POST', `/api/v1/orders/price-differences/${id}/clear`, { reason: 'I would like to clear it' });
    expect(refused.status).toBe(403);
    expect((await billOf(page, made.shortfall)).priceDifferences[0]!.status).toBe('Open');                    // nothing was cleared
  });

  test('loading, empty and error: the page says so, a company with nothing open is told, and Try again works', async ({ page }) => {
    test.setTimeout(240_000);
    await ownerInApp(page);
    // Empty: a real company with no difference at all.
    await openReport(page);
    await expect(page.getByTestId('report-empty')).toHaveText('Nothing matches these filters.');
    await expect(page.getByTestId('report-count')).toHaveText('No rows');
    expect(await metrics(page)).toEqual({ 'Owed back to customers, open': 0, 'Still to collect, open': 0, Listed: 0 });
    await expect(page.getByTestId('report-notes')).toContainText('A manager clears an item with a reason');

    // Loading, then an error with the server's words, then Try again.
    let hold: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { hold = resolve; });
    let mode: 'slow' | 'broken' | 'real' = 'slow';
    await page.route('**/api/v1/pos/reports/price-differences**', async (route) => {
      if (mode === 'slow') await gate;
      if (mode === 'broken') return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ successful: false, message: 'The list could not be read. Try again.', code: 'error', errors: null, result: null }) });
      return route.continue();
    });
    await page.goto('/app/pos/reports/price-differences');
    await expect(page.getByTestId('report-loading')).toBeVisible();
    mode = 'broken';
    hold();
    await expect(page.getByTestId('report-error')).toContainText('The list could not be read. Try again.');
    mode = 'real';
    await page.getByTestId('report-error').getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByTestId('report-table')).toBeVisible();
  });

  async function readable(page: Page, theme: 'dark' | 'light', selectors: string[]): Promise<void> {
    const luminance = await page.evaluate(() => {
      for (let e: Element | null = document.querySelector('main h1') ?? document.body; e; e = e.parentElement) {
        const c = getComputedStyle(e).backgroundColor.match(/[\d.]+/g)!.map(Number);
        if ((c[3] ?? 1) > 0.9) return (0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!) / 255;
      }
      return 1;
    });
    expect(luminance < 0.5 ? 'dark' : 'light').toBe(theme);
    for (const selector of selectors) expect(await contrastOf(page, selector), `${theme}: ${selector}`).toBeGreaterThanOrEqual(4.5);
  }

  /** The report with both kinds, then the window of the shortfall with a refusal on show, in the signed-in company. */
  async function everythingOnShow(page: Page): Promise<void> {
    await openShift(page);
    await twoDifferences(page);
    await page.goto('/app/pos/reports/price-differences');
    await expect(page.getByTestId('report-table')).toBeVisible();
    await expect(clearButton(page, 'shortfall')).toBeVisible();
  }

  test('in a dark and a light company the report, the window and its refusal meet 4.5 to 1', async ({ page, browser }) => {
    test.setTimeout(420_000);
    const looks = async (target: Page, theme: 'dark' | 'light'): Promise<void> => {
      await everythingOnShow(target);
      await readable(target, theme, ['[data-testid="report-table"] thead th', '[data-testid="report-table"] tbody td', '[data-testid="pd-clear"]', '[data-testid="report-summary"] p', '[data-testid="report-notes"] li', '[data-testid="report-title"]']);
      await clearButton(target, 'shortfall').click();                                                          // the owner took this payment: the server refuses, and its sentence is on show
      const dialog = target.getByTestId('pd-dialog');
      await dialog.getByTestId('pd-reason').fill('A reason');
      await dialog.getByTestId('pd-confirm').click();
      await expect(dialog.getByTestId('pd-error')).toBeVisible();
      await readable(target, theme, ['[data-testid="pd-facts"] dt', '[data-testid="pd-facts"] dd', '[data-testid="pd-explain"]', '[data-testid="pd-dialog"] label', '[data-testid="pd-error"]', '[data-testid="pd-confirm"]', '[data-testid="pd-cancel"]']);
    };
    await ownerInApp(page);                                                      // a bar is dark
    await looks(page, 'dark');
    const light = await newContext(browser);
    await ownerInApp(light.page, 'Restaurant');                                  // a restaurant is light
    await looks(light.page, 'light');
    await light.context.close();
  });

  test('on a 390 px phone nothing is wider than the screen: the report and the window', async ({ page }) => {
    test.setTimeout(420_000);
    await ownerInApp(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await everythingOnShow(page);
    await fits(page, 'the Offline Price Differences report on a phone');
    await clearButton(page, 'excess').click();
    const dialog = page.getByTestId('pd-dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByTestId('pd-reason').fill('A reason');
    await fits(page, 'the window to clear a difference on a phone');
    for (const id of ['pd-facts', 'pd-explain', 'pd-reason', 'pd-confirm']) {
      const box = (await dialog.getByTestId(id).boundingBox())!;
      expect(box.x, id).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, id).toBeLessThanOrEqual(390.5);
    }
  });
});
