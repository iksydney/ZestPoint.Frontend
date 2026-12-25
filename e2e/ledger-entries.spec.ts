import { Page, expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { Registered, choose, contrastOf, newContext, registerViaUi } from './helpers';
import { fits } from './phone-helpers';

/**
 * The ledger's own screens (FND-089, website work packages 8 and 9): Ledger Entries (six forms and a list with who and why), reversal, the period lock, the Balance Sheet and the
 * Account Statement, and the Chart of Accounts that no longer posts when it is opened. The server holds every rule and its sentences are what is shown when it refuses; this walks the whole
 * accountant's flow on the real screens, and the denials: a cashier and a Company Administrator (who does not hold the right to post), an accountant who works at one branch only, and
 * the owner-only way to open a closed period again. Both themes and a 390 px phone are looked at.
 */

const REASON = 'Entered from the accountant\'s workbook';

async function ownerInApp(page: Page): Promise<Registered> {
  const who = await registerViaUi(page);
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
  return who;
}

/** Adds a person with a PIN and one ready-made role. Without `everyBranch` they work at the branch the owner is at, only. Returns the staff code. */
async function addPinStaff(page: Page, name: string, roleKey: string, pin: string, everyBranch: boolean): Promise<string> {
  await page.goto('/app/staff');
  await page.getByTestId('add-staff').click();
  await page.getByTestId('new-name').fill(name);
  await page.getByTestId('new-pin').fill(pin);
  await page.getByTestId(`new-role-${roleKey}`).check();
  if (everyBranch) await page.getByTestId('new-all-branches').check();
  await page.getByTestId('create-staff').click();
  const code = (await page.getByTestId('staff-added-code').innerText()).trim();
  await page.getByTestId('staff-added-done').click();
  return code;
}

async function pinSignIn(page: Page, slug: string, code: string, pin: string): Promise<void> {
  await page.goto('/login');
  await page.getByTestId('login-slug').fill(slug);
  await page.getByTestId('mode-pin').click();
  await page.getByTestId('login-code').fill(code);
  await page.getByTestId('login-pin').fill(pin);
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(/\/app\//);
}

/** A second branch, so a person can be given one of the two ("Who works at ...?" is finished without keeping anybody at every branch). */
async function addBranch(page: Page, name: string, code: string): Promise<void> {
  await page.goto('/app/settings/branches');
  await page.getByTestId('add-branch').click();
  await page.getByTestId('branch-name').fill(name);
  await page.getByTestId('branch-code').fill(code);
  await page.getByTestId('save-branch').click();
  await page.getByTestId('bp-done').click();
  await expect(page.getByTestId('branch-people')).toHaveCount(0);
}

interface Answer { status: number; body: { message?: string; result?: any; code?: string; errors?: Record<string, string[]> } }

/** A call to the API as whoever is signed in on the page (its own access token, renewed from the cookie): for what only the server refuses, and for what no screen offers. */
async function api(page: Page, method: 'GET' | 'POST' | 'PUT', path: string, body?: object): Promise<Answer> {
  return page.evaluate(async ([m, p, b]) => {
    const auth = await fetch('/api/v1/auth/refresh', { method: 'POST', headers: { 'X-Requested-With': 'ZestPoint' } });
    const token = (await auth.json()).result.accessToken as string;
    const r = await fetch(p as string, { method: m as string, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  }, [method, path, body ?? null] as const);
}

const isoDay = (offset: number): string => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

const entryRows = (page: Page) => page.locator('[data-testid="entries-table"] tbody tr[data-status]');

/** Opens a form and returns its window. */
async function openForm(page: Page, kind: 'opening' | 'deposit' | 'tax' | 'expense' | 'journal') {
  await expect(page.getByTestId(`entry-new-${kind}`)).toBeEnabled();
  await page.getByTestId(`entry-new-${kind}`).click();
  const form = page.getByTestId('entry-form');
  await expect(form).toHaveAttribute('data-kind', kind);
  return form;
}

/** The number the server gave the entry just posted, read from its notice. */
async function postedNumber(page: Page): Promise<number> {
  const text = await page.getByTestId('entries-notice').innerText();
  const m = /Entry (\d+) posted/.exec(text);
  expect(m, `a notice that an entry was posted (got: ${text})`).not.toBeNull();
  return Number(m![1]);
}

test.describe('Ledger Entries', () => {
  test('an accountant types the books: opening balances, a deposit with a warning, an expense, a journal that is refused and one that balances, a reversal once, and a lost answer is posted once', async ({ page }) => {
    test.setTimeout(240_000);
    await ownerInApp(page);
    await page.goto('/app/ledger/entries');
    await expect(page.getByRole('heading', { name: 'Ledger Entries' })).toBeVisible();
    await expect(page.getByTestId('entries-intro')).toContainText('ZestPoint posts entries by itself');
    await expect(page.getByTestId('entries-lock')).toContainText('The books are open');
    await expect(page.getByTestId('entries-empty')).toContainText('Nothing has been typed into the ledger yet');
    for (const k of ['opening', 'deposit', 'tips', 'tax', 'expense', 'journal']) await expect(page.getByTestId(`entry-new-${k}`)).toBeVisible();   // the owner holds both rights
    await expect(page.getByTestId('entries-view-only')).toHaveCount(0);

    // ---- Opening balances: cash and bank (what the company has) and a debt; the difference goes to Opening balances. ------------------------------------------------------
    let form = await openForm(page, 'opening');
    await expect(form.getByTestId('entry-intro')).toContainText('kept by their own screens');
    await expect(form.getByTestId('entry-submit')).toBeDisabled();
    await choose(form, 'opening-account-0', '1000 Cash');
    await form.getByTestId('opening-amount-0').fill('150000');
    await form.getByTestId('opening-add').click();
    await choose(form, 'opening-account-1', '1010 Bank');
    await form.getByTestId('opening-amount-1').fill('2,400,000');                     // thousands may be separated by commas
    await form.getByTestId('opening-add').click();
    await choose(form, 'opening-account-2', '2100 Tax collected');
    await form.getByTestId('opening-amount-2').fill('40000');
    await expect(form.getByTestId('opening-side-0')).toHaveText('What the company has');
    await expect(form.getByTestId('opening-side-2')).toHaveText('What the company owes');
    await expect(form.getByTestId('opening-summary')).toContainText('The company has 2,550,000.00 and owes 40,000.00: 2,510,000.00 goes to Opening balances as a credit.');
    await form.getByTestId('opening-amount-1').fill('2400000.555');
    await expect(form.getByTestId('error-opening-amount-1')).toHaveText('Use no more than two decimal places.');
    await expect(form.getByTestId('entry-submit')).toBeDisabled();
    await form.getByTestId('opening-amount-1').fill('2400000');
    await expect(form.getByTestId('error-opening-amount-1')).toHaveCount(0);
    await form.getByTestId('entry-reason').fill('ab');
    await expect(form.getByTestId('error-reason')).toContainText('at least 5 characters');
    await form.getByTestId('entry-reason').fill(REASON);
    await form.getByTestId('entry-reference').fill('Workbook, sheet 1');
    await form.getByTestId('entry-submit').click();
    await expect(page.getByTestId('entry-form')).toHaveCount(0);
    await expect(page.getByTestId('entries-notice')).toContainText(/Entry \d+ posted\./);
    const openingNo = await postedNumber(page);
    await expect(entryRows(page)).toHaveCount(1);
    await expect(page.getByTestId(`entry-amount-${openingNo}`)).toHaveText('2,550,000.00');
    await expect(page.getByTestId(`entry-status-${openingNo}`)).toHaveText('Live');
    await expect(page.getByTestId(`entry-${openingNo}`)).toContainText('Ada Obi');
    await expect(page.getByTestId(`entry-${openingNo}`)).toContainText(REASON);

    // ---- A bank deposit: no warning for what cash holds, a warning for more than it holds, posted anyway once it was read. -----------------------------------------------
    form = await openForm(page, 'deposit');
    await form.getByTestId('entry-amount').fill('80000');
    await form.getByTestId('deposit-fee').fill('0');
    await expect(form.getByTestId('deposit-summary')).toHaveText('The bank receives 80,000.00.');
    await form.getByTestId('entry-reason').fill('Banked the weekend takings');
    await form.getByTestId('entry-reference').fill('slip 5531');
    await form.getByTestId('entry-submit').click();
    await expect(page.getByTestId('entries-notice')).toContainText(/Entry \d+ posted\./);
    await expect(entryRows(page)).toHaveCount(2);

    form = await openForm(page, 'deposit');
    await form.getByTestId('entry-amount').fill('100000');
    await form.getByTestId('deposit-fee').fill('1500');
    await expect(form.getByTestId('deposit-summary')).toHaveText('The bank receives 98,500.00 and 1,500.00 is booked as bank and card charges.');
    await form.getByTestId('entry-reason').fill('Banked the rest of the cash');
    await form.getByTestId('entry-submit').click();
    await expect(form.getByTestId('entry-warnings')).toContainText('holds 70000.00');
    await expect(form.getByTestId('entry-warnings')).toContainText('100000.00 is being banked');
    await expect(form.getByTestId('entry-submit')).toHaveText('Post anyway');
    await expect(entryRows(page)).toHaveCount(2);                                      // nothing was posted by the warning
    await form.getByTestId('entry-submit').click();
    await expect(page.getByTestId('entry-form')).toHaveCount(0);
    await expect(entryRows(page)).toHaveCount(3);

    // ---- An expense: rent with the tax on it, paid from the bank. -----------------------------------------------------------------------------------------------------
    form = await openForm(page, 'expense');
    await choose(form, 'expense-account', '5400 Rent');
    await form.getByTestId('entry-amount').fill('300000');
    await form.getByTestId('expense-tax').fill('22500');
    await form.getByTestId('expense-payee').fill('Landlord');
    await expect(form.getByTestId('expense-summary')).toHaveText('Paid in all: 322,500.00.');
    await form.getByTestId('entry-reason').fill('October rent');
    await form.getByTestId('entry-submit').click();
    await expect(page.getByTestId('entry-form')).toHaveCount(0);
    await expect(entryRows(page)).toHaveCount(4);
    const rent = entryRows(page).filter({ hasText: 'Expense: Rent' });
    await expect(rent).toHaveCount(1);
    await expect(rent).toContainText('Landlord');

    // ---- A journal: a control account is refused with the server's sentence and nothing is posted; an unbalanced one is refused with the difference; a balanced one posts. ----
    // The list now greys an account that another screen keeps and cannot be chosen (ledger-kept-accounts.spec.ts). The server's refusal is still the authority, so it is walked here with a list that
    // does not say who keeps an account (a server before 2026-11-27, or a list read before the account was marked): the account is offered, picked, and refused in the server's words.
    await page.route('**/api/v1/ledger/accounts?*', async (route) => {
      const real = await route.fetch();
      const body = await real.json();
      if (Array.isArray(body.result)) for (const a of body.result) { delete a.keptBy; delete a.keptByMessage; }
      await route.fulfill({ response: real, json: body });
    });
    await page.reload();
    await expect(page.getByTestId('entry-new-journal')).toBeEnabled();
    form = await openForm(page, 'journal');
    await form.getByTestId('journal-what').fill('Stock topped up by hand');
    await choose(form, 'journal-account-0', '1200 Stock');
    await form.getByTestId('journal-debit-0').fill('1000');
    await choose(form, 'journal-account-1', '1010 Bank');
    await form.getByTestId('journal-credit-1').fill('1000');
    await expect(form.getByTestId('journal-totals')).toHaveText('Debits 1,000.00, credits 1,000.00. In balance.');
    await form.getByTestId('entry-reason').fill('Trying the stock account');
    await form.getByTestId('entry-submit').click();
    await expect(form).toContainText('This account is kept by Stock. Change it there.');
    await expect(entryRows(page)).toHaveCount(4);
    await choose(form, 'journal-account-0', '5420 Utilities');
    await expect(form).not.toContainText('This account is kept by Stock');
    await form.getByTestId('journal-credit-1').fill('900');
    await expect(form.getByTestId('journal-totals')).toHaveText('Debits 1,000.00, credits 900.00. Not in balance yet: the difference is 100.00.');
    await expect(form.getByTestId('journal-totals')).toHaveAttribute('data-balanced', 'no');
    await form.getByTestId('journal-what').fill('Electricity bill');
    await form.getByTestId('entry-submit').click();
    await expect(form.getByTestId('error-lines')).toContainText('The entry does not balance: debits are 1000.00 and credits are 900.00, a difference of 100.00.');
    await expect(entryRows(page)).toHaveCount(4);
    await form.getByTestId('journal-credit-1').fill('1000');
    await expect(form.getByTestId('journal-totals')).toHaveAttribute('data-balanced', 'yes');
    await form.getByTestId('entry-reason').fill('Electricity bill for October');
    await form.getByTestId('entry-submit').click();
    await expect(page.getByTestId('entry-form')).toHaveCount(0);
    await expect(entryRows(page)).toHaveCount(5);

    // ---- A lost answer: the server posted it, the screen did not hear. The same press again is the same entry, and the server says so. --------------------------------------
    form = await openForm(page, 'expense');
    await choose(form, 'expense-account', '5440 Repairs');
    await form.getByTestId('entry-amount').fill('5000');
    await form.getByTestId('entry-reason').fill('Repaired the cold room door');
    let lost = false;
    await page.route('**/api/v1/ledger/entries/expense', async (route) => {
      if (!lost) { lost = true; await route.fetch(); await route.abort('failed'); } else await route.continue();
    });
    await form.getByTestId('entry-submit').click();
    await expect(form.getByTestId('entry-problem')).toContainText('Trying again is safe: the entry is posted once.');
    await form.getByTestId('entry-submit').click();
    await expect(page.getByTestId('entries-notice')).toHaveText('That entry was already posted.');
    await page.unroute('**/api/v1/ledger/entries/expense');
    await expect(entryRows(page)).toHaveCount(6);                                      // one new entry, not two
    await expect(entryRows(page).filter({ hasText: 'Expense: Repairs' })).toHaveCount(1);

    // ---- Details show the lines, each account leading to its statement. ------------------------------------------------------------------------------------------------
    const rentNo = Number((await rent.getAttribute('data-testid'))!.replace('entry-', ''));
    await page.getByTestId(`entry-details-${rentNo}`).click();
    await expect(page.getByTestId('entry-lines')).toContainText('5400');
    await expect(page.getByTestId('entry-lines')).toContainText('322,500.00');
    await expect(page.getByTestId('detail-reason')).toHaveText('October rent');
    await page.getByTestId('detail-close').click();

    // ---- Reversal: the reason is needed, the original stays and says it was reversed, both stay in the list, and a second reversal is refused. -----------------------------
    await page.getByTestId(`entry-reverse-${rentNo}`).click();
    await expect(page.getByTestId('reverse-submit')).toBeDisabled();
    await page.getByTestId('reverse-reason').fill('Posted in the wrong month');
    await page.getByTestId('reverse-submit').click();
    await expect(page.getByTestId('entries-notice')).toContainText(`Entry ${rentNo} reversed by entry`);
    await expect(entryRows(page)).toHaveCount(7);
    await expect(page.getByTestId(`entry-status-${rentNo}`)).toContainText(`Reversed by entry`);
    await expect(page.getByTestId(`entry-reverse-${rentNo}`)).toHaveCount(0);          // once
    const reversal = entryRows(page).filter({ hasText: 'Reversal of journal' });
    await expect(reversal).toHaveCount(1);
    await expect(reversal).toContainText('Posted in the wrong month');
    await expect(reversal.locator('[data-testid^="entry-status-"]')).toContainText(`Reverses entry ${rentNo}`);
    await expect(reversal.locator('[data-testid^="entry-reverse-"]')).toHaveCount(0);   // a reversal is not reversed

    const original = (await api(page, 'GET', '/api/v1/ledger/entries?kind=expense&status=reversed')).body.result.items[0] as { id: string; number: number; reversedByNumber: number };
    const again = await api(page, 'POST', `/api/v1/ledger/entries/${original.id}/reverse`, { id: randomUUID(), reason: 'A second time' });
    expect(again.status).toBe(409);
    expect(again.body.message).toBe(`Entry ${original.number} was already reversed by entry ${original.reversedByNumber}.`);
    const reversalId = (await api(page, 'GET', '/api/v1/ledger/entries?status=reversal')).body.result.items[0].id as string;
    const ofReversal = await api(page, 'POST', `/api/v1/ledger/entries/${reversalId}/reverse`, { id: randomUUID(), reason: 'Reverse the reversal' });
    expect(ofReversal.status).toBe(400);
    expect(ofReversal.body.message).toBe('A reversal cannot be reversed. Post a new entry instead.');

    // ---- The filters: kind and status narrow the list on the server. -------------------------------------------------------------------------------------------------
    await page.getByTestId('entries-filter-kind').selectOption('deposit');
    await page.getByTestId('entries-apply').click();
    await expect(entryRows(page)).toHaveCount(2);
    await page.getByTestId('entries-filter-kind').selectOption('');
    await page.getByTestId('entries-filter-status').selectOption('reversed');
    await page.getByTestId('entries-apply').click();
    await expect(entryRows(page)).toHaveCount(1);
    await page.getByTestId('entries-filter-status').selectOption('');
    await page.getByTestId('entries-filter-from').fill(isoDay(3));
    await page.getByTestId('entries-apply').click();
    await expect(page.getByTestId('entries-empty')).toContainText('No entry matches these filters.');
    await page.getByTestId('entries-reset').click();
    await expect(entryRows(page)).toHaveCount(7);

    // ---- The reports read what was typed. ----------------------------------------------------------------------------------------------------------------------------
    await page.goto('/app/ledger/reports/balance-sheet');
    await expect(page.getByRole('heading', { name: 'Balance Sheet' })).toBeVisible();
    await expect(page.getByTestId('report-summary')).toContainText('In balance');
    await expect(page.getByTestId('report-summary')).toContainText('Yes');
    await expect(page.getByTestId('report-notes')).toContainText(/management accounts/i);
    await expect(page.getByTestId('report-table')).toContainText('Profit since the books began');
    await expect(page.getByTestId('filter-asof')).toBeVisible();

    await page.goto('/app/ledger/accounts');
    await page.getByTestId('account-statement-1010').click();
    await expect(page.getByRole('heading', { name: 'Account Statement' })).toBeVisible();
    await expect(page.getByTestId('filter-account')).toHaveValue('1010 Bank');
    await expect(page.getByTestId('report-table')).toContainText('Balance brought forward');
    await expect(page.getByTestId('report-table')).toContainText('Closing balance');
    await expect(page.getByTestId('report-table')).toContainText('Bank deposit: cash banked');

    await page.goto('/app/ledger/reports/journal');
    await expect(page.getByTestId('report-table').getByRole('columnheader', { name: 'By', exact: true })).toHaveCount(1);
    await expect(page.getByTestId('report-table').getByRole('columnheader', { name: 'Why', exact: true })).toHaveCount(1);
    await expect(page.getByTestId('report-table')).toContainText('Posted in the wrong month');
  });

  test('Pay tax records a payment already made: the money paid is worked out as the person types, more claimed than settled is refused, the server warns about what the books hold, and it posts', async ({ page }) => {
    await ownerInApp(page);
    await page.goto('/app/ledger/entries');
    const form = await openForm(page, 'tax');
    await expect(form.getByTestId('entry-intro')).toContainText('ZestPoint pays nothing');
    await form.getByTestId('tax-settled').fill('240000');
    await form.getByTestId('tax-claimed').fill('90000');
    await expect(form.getByTestId('tax-summary')).toHaveText('Money paid from the bank: 150,000.00.');
    await form.getByTestId('tax-paid-from').selectOption('cash');
    await expect(form.getByTestId('tax-summary')).toHaveText('Money paid from cash: 150,000.00.');
    await form.getByTestId('tax-paid-from').selectOption('bank');
    await form.getByTestId('tax-claimed').fill('250000');
    await expect(form.getByTestId('tax-summary')).toHaveText('The tax claimed back cannot be more than the tax settled.');
    await form.getByTestId('entry-reason').fill('October tax paid to the revenue service');
    await expect(form.getByTestId('entry-submit')).toBeDisabled();
    await form.getByTestId('tax-claimed').fill('90000');
    await form.getByTestId('entry-reference').fill('Receipt 7781');
    await form.getByTestId('entry-submit').click();
    // A new company has collected no tax and has none to claim, so the server says so and waits for a yes.
    await expect(form.getByTestId('entry-warnings')).toContainText('Tax collected holds 0.00');
    await expect(form.getByTestId('entry-warnings')).toContainText('Tax on purchases holds 0.00');
    await expect(entryRows(page)).toHaveCount(0);
    await form.getByTestId('entry-submit').click();
    await expect(page.getByTestId('entries-notice')).toContainText(/Entry \d+ posted\./);
    const row = entryRows(page).filter({ hasText: 'Tax paid' });
    await expect(row).toHaveCount(1);
    await expect(row.locator('[data-testid^="entry-amount-"]')).toHaveText('240,000.00');
    await row.locator('[data-testid^="entry-details-"]').click();
    await expect(page.getByTestId('line-2100')).toContainText('240,000.00');
    await expect(page.getByTestId('line-1300')).toContainText('90,000.00');
    await expect(page.getByTestId('line-1010')).toContainText('150,000.00');
  });

  test('the list and the lock say when they are loading, when there is nothing, and when they could not be read, and Try again works', async ({ page }) => {
    await ownerInApp(page);
    const refused = { successful: false, message: 'The ledger is not available.', code: 'server_error', errors: null, result: null };
    let fail = true;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    for (const url of [/\/api\/v1\/ledger\/entries(\?|$)/, /\/api\/v1\/ledger\/lock$/]) {
      await page.route(url, async (route) => {
        await gate;
        if (fail) await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify(refused) });
        else await route.continue();
      });
    }
    await page.goto('/app/ledger/entries');
    await expect(page.getByTestId('entries-loading')).toBeVisible();
    await expect(page.getByTestId('entries-lock')).toContainText('Checking whether the books are closed');
    release();
    await expect(page.getByTestId('entries-error')).toContainText('The ledger is not available.');
    await expect(page.getByTestId('entries-lock')).toContainText('could not be read');
    fail = false;
    await page.getByTestId('entries-retry').click();
    await expect(page.getByTestId('entries-empty')).toHaveText('Nothing has been typed into the ledger yet.');
    await expect(page.getByTestId('entries-error')).toHaveCount(0);

    fail = true;
    await page.goto('/app/ledger/lock');
    await expect(page.getByTestId('lock-error')).toContainText('The ledger is not available.');
    await expect(page.getByTestId('lock-form')).toHaveCount(0);                          // nothing can be changed while the date is not known
    fail = false;
    await page.getByTestId('lock-retry').click();
    await expect(page.getByTestId('lock-through')).toHaveText('The books are open: nothing is closed.');
    await expect(page.getByTestId('lock-form')).toBeVisible();
    await expect(page.getByTestId('lock-error')).toHaveCount(0);
  });

  test('an account statement cannot be run without an account, and the account list is searched by code or name', async ({ page }) => {
    await ownerInApp(page);
    await page.goto('/app/ledger/reports/account-statement');
    await expect(page.getByRole('heading', { name: 'Account Statement' })).toBeVisible();
    await expect(page.getByTestId('report-needs-input')).toHaveText('Choose an account to see its statement.');
    await choose(page, 'filter-account', '4000');
    await page.getByTestId('filter-apply').click();
    await expect(page).toHaveURL(/accountId=[0-9a-f-]{36}/);
    await expect(page.getByTestId('report-needs-input')).toHaveCount(0);
    await expect(page.getByTestId('report-table')).toContainText('Balance brought forward');
    await page.reload();                                                                // the account is kept in the address
    await expect(page.getByTestId('filter-account')).toHaveValue('4000 Sales');
    await expect(page.getByTestId('report-table')).toContainText('Closing balance');
  });
});

test.describe('Chart of Accounts', () => {
  test('opening it posts nothing, says how far posting has got, and Bring up to date posts at once', async ({ page }) => {
    await ownerInApp(page);
    const posts: string[] = [];
    page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/ledger/accounts/sync')) posts.push(r.url()); });
    await page.goto('/app/ledger/accounts');
    await expect(page.getByTestId('account-4000')).toBeVisible();
    await expect(page.getByTestId('accounts-intro')).toContainText('ZestPoint posts most entries by itself');
    await expect(page.getByTestId('accounts-intro')).not.toContainText('Nobody types entries');
    await expect(page.getByTestId('ledger-status')).toContainText('Nothing has been posted yet');   // the throw-away server runs without its background worker, so nothing has posted
    expect(posts, 'opening the screen must not ask the server to post').toHaveLength(0);
    await page.getByTestId('ledger-sync').click();
    await expect(page.getByTestId('ledger-status')).toContainText('Posted up to');
    expect(posts).toHaveLength(1);
    await expect(page.getByTestId('link-entries')).toBeVisible();
    await expect(page.getByTestId('link-balance')).toBeVisible();
    await expect(page.getByTestId('account-statement-4000')).toHaveAttribute('href', /account-statement\?accountId=/);
    await expect(page.getByTestId('ledger-lock-banner')).toHaveCount(0);                          // nothing is closed
  });
});

test.describe('Period Lock', () => {
  test('the owner closes the books and opens them again; a late automatic entry goes to the first open day; an accountant can close further but not open again; the history keeps every change', async ({ page, browser }) => {
    test.setTimeout(240_000);
    const owner = await ownerInApp(page);
    const code = await addPinStaff(page, 'Ada Books', 'accountant', '4932', true);
    await page.goto('/app/ledger/lock');
    await expect(page.getByRole('heading', { name: 'Period Lock' })).toBeVisible();
    await expect(page.getByTestId('lock-through')).toHaveText('The books are open: nothing is closed.');
    await expect(page.getByTestId('lock-history-empty')).toHaveText('The books have never been closed.');
    await expect(page.getByTestId('lock-save')).toBeDisabled();

    // A date after yesterday is not accepted, and a reason is needed.
    await page.getByTestId('lock-date').fill(isoDay(2));
    await expect(page.getByTestId('error-lock-date')).toContainText('can be closed through yesterday');
    await page.getByTestId('lock-date').fill(isoDay(-2));
    await expect(page.getByTestId('error-lock-date')).toHaveCount(0);
    await expect(page.getByTestId('lock-save')).toBeDisabled();
    await page.getByTestId('lock-reason').fill('ab');
    await expect(page.getByTestId('error-lock-reason')).toContainText('at least 5 characters');
    await page.getByTestId('lock-reason').fill('The month agreed with the accountant');
    await expect(page.getByTestId('lock-save')).toBeEnabled();

    // Closing asks first, and what is said is what happens.
    await page.getByTestId('lock-save').click();
    await expect(page.getByRole('dialog', { name: 'Close the books?' })).toContainText('Only the owner can open it again');
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId('lock-notice')).toHaveText(`The books are closed through ${isoDay(-2)}.`);
    await expect(page.getByTestId('lock-through')).toHaveText(`The books are closed through ${isoDay(-2)}`);
    await expect(page.getByTestId('lock-by')).toContainText('Ada Obi');
    await expect(page.getByTestId('lock-by')).toContainText('The month agreed with the accountant');
    await expect(page.getByTestId('lock-change-text-0')).toHaveText(`Closed through ${isoDay(-2)}`);
    await expect(page.getByTestId('lock-clear')).toBeVisible();                        // the owner may open it again

    // The Chart of Accounts and the Entries screen say so.
    await page.goto('/app/ledger/accounts');
    await expect(page.getByTestId('ledger-lock-banner')).toContainText(isoDay(-2));
    await page.goto('/app/ledger/entries');
    await expect(page.getByTestId('entries-lock')).toContainText(`closed through ${isoDay(-2)}`);

    // An entry cannot be dated in a closed day: the form says so before it is sent (the day after the lock is the first it accepts), and the server's sentence is the same.
    let form = await openForm(page, 'expense');
    await expect(form.getByTestId('entry-date')).toHaveAttribute('min', isoDay(-1));
    await form.getByTestId('entry-date').fill(isoDay(-2));
    await expect(form.getByTestId('error-date')).toHaveText(`The books are locked up to ${isoDay(-2)}. Choose a later date.`);
    await expect(form.getByTestId('entry-submit')).toBeDisabled();
    await form.getByTestId('entry-date').fill(isoDay(-1));
    await expect(form.getByTestId('error-date')).toHaveCount(0);
    await page.keyboard.press('Escape');
    const chart = (await api(page, 'GET', '/api/v1/ledger/accounts')).body.result as { id: string; code: string }[];
    const idOf = (c: string): string => chart.find((a) => a.code === c)!.id;
    const refused = await api(page, 'POST', '/api/v1/ledger/entries/expense', { id: randomUUID(), date: isoDay(-2), reason: 'Rent for the closed month', expenseAccountId: idOf('5400'), amount: 100, paidFrom: 'bank', confirmWarnings: true });
    expect(refused.status).toBe(400);
    expect(refused.body.errors!['date']![0]).toBe(`The books are locked up to ${isoDay(-2)}. Choose a later date.`);

    // A late entry that ZestPoint posts itself (here a drawer movement whose till was offline three days ago) is not lost and does not touch the closed days: it is posted on the first open
    // day, with the true date in its description.
    const branch = ((await api(page, 'GET', '/api/v1/branches')).body.result as { id: string }[])[0]!.id;
    const shift = randomUUID();
    const open = await api(page, 'POST', '/api/v1/pos/shifts/open', { id: shift, branchId: branch, openingFloat: 0, openingFloatConfirmed: true, clientAtUtc: new Date(Date.now() - 3 * 86_400_000).toISOString() });
    expect(open.status, JSON.stringify(open.body)).toBe(200);
    const moved = await api(page, 'POST', `/api/v1/pos/shifts/${shift}/cash-movements`, { id: randomUUID(), kind: 'CashIn', amount: 5000, reason: 'Float from the safe', clientAtUtc: new Date(Date.now() - 2 * 86_400_000 - 3_600_000).toISOString() });
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    // The old shift is closed again, or the till's reminder to end a shift that is days old would stand over the page.
    const closed = await api(page, 'POST', `/api/v1/pos/shifts/${shift}/close`, { countedCash: 5000, confirm: true, notes: 'Closed by the check' });
    expect(closed.status, JSON.stringify(closed.body)).toBe(200);
    expect((await api(page, 'POST', '/api/v1/ledger/accounts/sync')).status).toBe(200);
    const journal = (await api(page, 'GET', `/api/v1/ledger/reports/journal?from=${isoDay(-1)}&to=${isoDay(0)}&search=period%20locked&pageSize=100`)).body.result.rows as { description: string; date?: string }[];
    expect(journal.length, 'the late drawer movement is in the books').toBeGreaterThan(0);
    for (const row of journal) expect(row.description).toMatch(/\(happened \d{4}-\d{2}-\d{2}, period locked\)$/);
    const closedDays = (await api(page, 'GET', `/api/v1/ledger/reports/journal?from=${isoDay(-8)}&to=${isoDay(-2)}&pageSize=100`)).body.result.total as number;
    expect(closedDays, 'nothing is dated in the closed days').toBe(0);

    // The accountant (who works at every branch) can close further, cannot open again, and is not offered how.
    const accountant = await newContext(browser);
    await pinSignIn(accountant.page, owner.slug, code, '4932');
    await accountant.page.goto('/app/ledger/lock');
    await expect(accountant.page.getByTestId('lock-through')).toHaveText(`The books are closed through ${isoDay(-2)}`);
    await expect(accountant.page.getByTestId('lock-form')).toBeVisible();
    await expect(accountant.page.getByTestId('lock-owner-only')).toContainText('Only the owner can open a closed period again');
    await expect(accountant.page.getByTestId('lock-clear')).toHaveCount(0);
    await expect(accountant.page.getByTestId('lock-date')).toHaveAttribute('min', isoDay(-1));
    await accountant.page.getByTestId('lock-date').fill(isoDay(-3));
    await expect(accountant.page.getByTestId('error-lock-date')).toHaveText('Only the owner can open a closed period again.');
    const denied = await api(accountant.page, 'PUT', '/api/v1/ledger/lock', { date: isoDay(-3), reason: 'Opening it again' });
    expect(denied.status).toBe(403);
    expect(denied.body.message).toBe('Only the owner can open a closed period again.');
    const deniedClear = await api(accountant.page, 'PUT', '/api/v1/ledger/lock', { date: null, reason: 'Opening everything' });
    expect(deniedClear.status).toBe(403);
    await accountant.page.getByTestId('lock-date').fill(isoDay(-1));
    await accountant.page.getByTestId('lock-reason').fill('Yesterday agreed too');
    await accountant.page.getByTestId('lock-save').click();
    await accountant.page.getByTestId('confirm-ok').click();
    await expect(accountant.page.getByTestId('lock-through')).toHaveText(`The books are closed through ${isoDay(-1)}`);
    await accountant.context.close();

    // The owner opens a period again: a date earlier than the lock, then every period; each change is kept.
    await page.goto('/app/ledger/lock');
    await expect(page.getByTestId('lock-through')).toHaveText(`The books are closed through ${isoDay(-1)}`);
    await page.getByTestId('lock-date').fill(isoDay(-3));
    await expect(page.getByTestId('lock-save')).toHaveText('Open the days after this date');
    await page.getByTestId('lock-reason').fill('A correction for the month before');
    await page.getByTestId('lock-save').click();
    await expect(page.getByRole('dialog', { name: 'Open a closed period again?' })).toBeVisible();
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId('lock-through')).toHaveText(`The books are closed through ${isoDay(-3)}`);
    await page.getByTestId('lock-reason').fill('Open everything for the audit');
    await page.getByTestId('lock-clear').click();
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId('lock-through')).toHaveText('The books are open: nothing is closed.');
    await expect(page.getByTestId('lock-history').locator('tbody tr')).toHaveCount(4);
    await expect(page.getByTestId('lock-change-text-0')).toContainText('Opened again');
    await expect(page.getByTestId('lock-change-text-3')).toHaveText(`Closed through ${isoDay(-2)}`);
  });

  test('an accountant who works at one branch cannot close the books and is told why; a Company Administrator can read but not post; a cashier sees none of it', async ({ page, browser }) => {
    test.setTimeout(240_000);
    const owner = await ownerInApp(page);
    await addBranch(page, 'Lekki Terrace', 'LKT');
    const one = await addPinStaff(page, 'Branch Books', 'accountant', '4932', false);
    const admin = await addPinStaff(page, 'Admin Reader', 'company-admin', '5841', true);
    const cashier = await addPinStaff(page, 'Cash Only', 'cashier', '7391', false);

    // The accountant at one branch: the screen says why nothing is offered, and the server refuses every way of closing.
    const a = await newContext(browser);
    await pinSignIn(a.page, owner.slug, one, '4932');
    await a.page.goto('/app/ledger/lock');
    await expect(a.page.getByTestId('lock-through')).toBeVisible();
    await expect(a.page.getByTestId('lock-branches')).toContainText('needs access to every branch');
    await expect(a.page.getByTestId('lock-form')).toHaveCount(0);
    const closing = await api(a.page, 'PUT', '/api/v1/ledger/lock', { date: isoDay(-1), reason: 'Trying to close it' });
    expect(closing.status).toBe(403);
    expect(closing.body.message).toBe('The books are closed for the whole company, so changing the date needs access to every branch.');
    // They can type entries for their own branch, and an entry for the whole company is refused.
    await a.page.goto('/app/ledger/entries');
    await expect(a.page.getByTestId('entry-new-opening')).toBeEnabled();
    await expect(a.page.getByTestId('entry-new-tips')).toHaveCount(0);                  // paying tips out needs the tips right too
    const chart = (await api(a.page, 'GET', '/api/v1/ledger/accounts')).body.result as { id: string; code: string }[];
    const whole = await api(a.page, 'POST', '/api/v1/ledger/entries/expense', { id: randomUUID(), date: isoDay(0), branchId: null, reason: 'For the whole company', expenseAccountId: chart.find((x) => x.code === '5400')!.id, amount: 100, paidFrom: 'bank', confirmWarnings: true });
    expect(whole.status).toBe(403);
    expect(whole.body.message).toBe('An entry for the whole company needs access to every branch. Choose your branch.');
    await a.context.close();

    // The Company Administrator holds ledger.view and not ledger.post: the screens can be read, nothing can be typed or closed, and the server refuses it.
    const b = await newContext(browser);
    await pinSignIn(b.page, owner.slug, admin, '5841');
    await b.page.goto('/app/ledger/entries');
    await expect(b.page.getByRole('heading', { name: 'Ledger Entries' })).toBeVisible();
    await expect(b.page.getByTestId('entries-view-only')).toContainText('Typing one needs the right to post ledger entries');
    await expect(b.page.getByTestId('entry-new-buttons')).toHaveCount(0);
    await expect(b.page.locator('[data-testid^="entry-new-"]')).toHaveCount(0);
    await b.page.goto('/app/ledger/lock');
    await expect(b.page.getByTestId('lock-view-only')).toContainText('needs the right to post ledger entries');
    await expect(b.page.getByTestId('lock-form')).toHaveCount(0);
    const chartB = (await api(b.page, 'GET', '/api/v1/ledger/accounts')).body.result as { id: string; code: string }[];
    expect((await api(b.page, 'POST', '/api/v1/ledger/entries/expense', { id: randomUUID(), date: isoDay(0), reason: 'No right to post', expenseAccountId: chartB.find((x) => x.code === '5400')!.id, amount: 100, paidFrom: 'bank', confirmWarnings: true })).status).toBe(403);
    expect((await api(b.page, 'POST', '/api/v1/ledger/entries/journal', { id: randomUUID(), date: isoDay(0), reason: 'No right to post', what: 'Nothing', lines: [] })).status).toBe(403);
    expect((await api(b.page, 'PUT', '/api/v1/ledger/lock', { date: isoDay(-1), reason: 'No right to close' })).status).toBe(403);
    expect((await api(b.page, 'GET', '/api/v1/ledger/entries')).status).toBe(200);        // reading is allowed
    await b.context.close();

    // A cashier: no Finance in the menu, no way in by address, and the server refuses everything.
    const c = await newContext(browser);
    await pinSignIn(c.page, owner.slug, cashier, '7391');
    await expect(c.page.getByTestId('nav-group-finance')).toHaveCount(0);
    for (const nav of ['ledger.accounts', 'ledger.entries']) await expect(c.page.locator(`[data-nav="${nav}"]`)).toHaveCount(0);
    await expect(c.page.locator('[data-nav^="setup.finance"]')).toHaveCount(0);
    for (const path of ['/app/ledger/entries', '/app/ledger/lock', '/app/ledger/reports/balance-sheet', '/app/ledger/reports/account-statement']) {
      await c.page.goto(path);
      await expect(c.page.getByTestId('entry-new-buttons'), path).toHaveCount(0);
      await expect(c.page.getByTestId('lock-form'), path).toHaveCount(0);
      await expect(c.page.getByTestId('report-table'), path).toHaveCount(0);
    }
    for (const [method, path] of [['GET', '/api/v1/ledger/entries'], ['GET', '/api/v1/ledger/lock'], ['GET', '/api/v1/ledger/accounts/status'], ['GET', '/api/v1/ledger/reports/balance-sheet'], ['POST', '/api/v1/ledger/entries/opening-balances'], ['POST', '/api/v1/ledger/entries/bank-deposit'], ['POST', '/api/v1/ledger/entries/tax-payment'], ['POST', '/api/v1/ledger/entries/expense'], ['POST', '/api/v1/ledger/entries/journal'], ['POST', '/api/v1/ledger/entries/tip-payout'], ['PUT', '/api/v1/ledger/lock']] as const) {
      const r = await api(c.page, method, path, method === 'GET' ? undefined : { id: randomUUID(), date: isoDay(0), reason: 'A cashier', lines: [], rows: [] });
      expect(r.status, `${method} ${path}`).toBe(403);
    }
    await c.context.close();
  });
});

test.describe('The ledger screens look right', () => {
  async function readable(page: Page, theme: 'dark' | 'light', selectors: string[]): Promise<void> {
    // The colour really behind the page's words: the first layer above the heading that is not see-through.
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

  /** Every line of text a person reads on the three ledger screens, in the colours of the theme the company has. */
  async function lookAtThem(page: Page, theme: 'dark' | 'light'): Promise<void> {
    await page.goto('/app/ledger/entries');
    await expect(page.getByTestId('entry-new-opening')).toBeEnabled();
    await readable(page, theme, ['[data-testid="entries-intro"]', '[data-testid="entries-lock"]', '[data-testid="entries-table"] th', '[data-testid="entries-empty"]', '[data-testid="entry-new-opening"]', '[data-testid="entry-new-journal"]']);
    await page.getByTestId('entry-new-deposit').click();
    const form = page.getByTestId('entry-form');
    await form.getByTestId('entry-amount').fill('1.234');
    await form.getByTestId('entry-reason').fill('ab');
    await readable(page, theme, ['[role="dialog"] h2', '[data-testid="entry-intro"]', '[data-testid="entry-form"] label.app-label', '[data-testid="error-amount"]', '[data-testid="error-reason"]', '[data-testid="deposit-summary"]', '[data-testid="entry-cancel"]']);
    await form.getByTestId('entry-amount').fill('1.23');
    await form.getByTestId('entry-reason').fill('Looking at the colours');
    await readable(page, theme, ['[data-testid="entry-submit"]']);
    await page.keyboard.press('Escape');
    await page.goto('/app/ledger/lock');
    await expect(page.getByTestId('lock-through')).toBeVisible();
    await readable(page, theme, ['[data-testid="lock-intro"]', '[data-testid="lock-through"]', '[data-testid="lock-form"] label.app-label', '[data-testid="lock-history"] th', '[data-testid="lock-history-empty"]']);
    await page.goto('/app/ledger/reports/balance-sheet');
    await expect(page.getByTestId('report-notes')).toBeVisible();
    await readable(page, theme, ['[data-testid="report-notes"] li', '[data-testid="report-summary"] p', '[data-testid="report-table"] th']);
  }

  test('in a dark and a light company every line of text meets 4.5 to 1', async ({ page, browser }) => {
    test.setTimeout(240_000);
    await ownerInApp(page);                                                              // a bar is dark
    await lookAtThem(page, 'dark');
    const light = await newContext(browser);
    const who = await registerViaUi(light.page, { type: 'Restaurant' });                // a restaurant is light
    expect(who.slug).toBeTruthy();
    await light.page.getByTestId('save-continue').click();
    await expect(light.page.getByTestId('brand-done')).toBeVisible();
    await light.page.goto('/app/staff');
    await lookAtThem(light.page, 'light');
    await light.context.close();
  });

  test('on a 390 px phone nothing is wider than the screen, the forms fill the width, and the buttons are big enough', async ({ page }) => {
    test.setTimeout(180_000);
    await ownerInApp(page);
    await page.setViewportSize({ width: 390, height: 844 });
    for (const [path, ready] of [['/app/ledger/entries', 'entries-table'], ['/app/ledger/lock', 'lock-state'], ['/app/ledger/accounts', 'accounts-table'], ['/app/ledger/reports/balance-sheet', 'report-filters'], ['/app/ledger/reports/account-statement', 'report-filters']] as const) {
      await page.goto(path);
      await expect(page.getByTestId(ready)).toBeVisible();
      await fits(page, path);
    }
    await page.goto('/app/ledger/entries');
    await expect(page.getByTestId('entry-new-journal')).toBeEnabled();
    await page.getByTestId('entry-new-journal').click();
    const frame = (await page.getByRole('dialog').boundingBox())!;
    expect(frame.x).toBeGreaterThanOrEqual(0);
    expect(frame.x + frame.width).toBeLessThanOrEqual(390);
    await fits(page, 'the journal form');
    for (const id of ['entry-submit', 'entry-cancel', 'journal-add']) {
      const b = (await page.getByTestId(id).boundingBox())!;
      expect(b.height, id).toBeGreaterThanOrEqual(32);
      expect(b.x + b.width, id).toBeLessThanOrEqual(390);
    }
    await page.keyboard.press('Escape');
    await page.goto('/app/ledger/entries');
    await expect(page.getByTestId('entry-new-buttons')).toBeVisible();
    await fits(page, 'the entries screen with its buttons');
  });

  test('an entry can be typed with the keyboard alone, and Escape puts the focus back where it was', async ({ page }) => {
    test.setTimeout(120_000);
    await ownerInApp(page);
    await page.goto('/app/ledger/entries');
    const button = page.getByTestId('entry-new-deposit');
    await expect(button).toBeEnabled();
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('entry-form')).toBeVisible();
    await expect(page.getByTestId('entry-date')).toBeFocused();                          // the window starts on its first field
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('entry-form')).toHaveCount(0);
    await expect(button).toBeFocused();                                                  // and gives the focus back
    await page.keyboard.press('Enter');
    await page.getByTestId('entry-amount').focus();
    await page.keyboard.type('250');
    await page.getByTestId('entry-reason').focus();
    await page.keyboard.type('Banked by keyboard');
    await page.keyboard.press('Enter');                                                  // Enter in a field sends the form: cash holds nothing yet, so the form warns first
    await expect(page.getByTestId('entry-warnings')).toContainText('holds 0.00');
    await page.keyboard.press('Enter');                                                  // and Enter again, having read it, posts it anyway
    await expect(page.getByTestId('entries-notice')).toContainText(/Entry \d+ posted\./);
  });
});

test.describe('Pay out tips from the ledger', () => {
  test('the shortcut is offered to a person who holds both rights, says when no tips are held, and is the Tips register\'s own entry', async ({ page }) => {
    await ownerInApp(page);
    await page.goto('/app/ledger/entries');
    await expect(page.getByTestId('entry-new-tips')).toBeEnabled();
    await page.getByTestId('entry-new-tips').click();
    await expect(page.getByTestId('tip-payout-intro')).toContainText('Tips register\'s own payout');
    await expect(page.getByTestId('tip-payout-none')).toContainText('No tips are being held for anyone');
    await expect(page.getByTestId('tip-payout-submit')).toBeDisabled();
    await page.getByTestId('tip-payout-cancel').click();
    await expect(page.getByTestId('tip-payout-form')).toHaveCount(0);

    // The server needs both rights: a payout nobody holds tips for is refused by the register's own rule, with its own sentence.
    const branch = ((await api(page, 'GET', '/api/v1/branches')).body.result as { id: string }[])[0]!.id;
    const me = ((await api(page, 'GET', '/api/v1/me/colleagues')).body.result as { id: string }[])[0]!.id;
    const refused = await api(page, 'POST', '/api/v1/ledger/entries/tip-payout', { id: randomUUID(), branchId: branch, kind: 'Staff', membershipId: me, amount: 500, paidOn: isoDay(0), method: 'Cash' });
    expect(refused.status).toBe(400);
    expect(refused.body.message ?? Object.values(refused.body.errors ?? {})[0]?.[0]).toBeTruthy();
    expect(refused.body.errors?.['id']).toBeUndefined();                                   // it is refused for the tips nobody holds, not for want of an id
  });
});
