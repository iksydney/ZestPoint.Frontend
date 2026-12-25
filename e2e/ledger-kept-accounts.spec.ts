import { Locator, Page, expect, test } from '@playwright/test';
import { Registered, choose, newContext, registerViaUi } from './helpers';
import { addPinStaff, pinSignIn } from './refund-helpers';
import { api } from './till-tax-helpers';

/**
 * Accounts that another screen keeps, and the Accountant's right to add one (FND-243, FND-245; the website's half, FND-276).
 *
 * The server marks each ledger account that a hand entry cannot use (`keptBy`, with its own sentence in `keptByMessage`): Stock, what customers and suppliers owe, tips owed, gift cards,
 * consignment, the drawer's cash, the system's rounding, and an asset account that an item or a stock group holds its stock in. The Entries forms used to offer every account and show the
 * server's refusal after the pick; they now show such an account greyed, after the ones that can be used, with the server's sentence, and do not let it be chosen. The server's refusal is
 * still the authority (ledger-entries.spec.ts walks it with a list that does not say who keeps an account). The Accountant role now holds `ledger.accounts.manage`.
 */

interface Account { id: string; code: string; name: string; type: string; isActive: boolean; isSystem: boolean; keptBy: string | null; keptByMessage: string | null }

async function ownerInApp(page: Page): Promise<Registered> {
  const who = await registerViaUi(page);
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
  return who;
}

async function openForm(page: Page, kind: 'opening' | 'journal'): Promise<Locator> {
  await expect(page.getByTestId(`entry-new-${kind}`)).toBeEnabled();
  await page.getByTestId(`entry-new-${kind}`).click();
  const form = page.getByTestId('entry-form');
  await expect(form).toHaveAttribute('data-kind', kind);
  return form;
}

/** Opens the list of a searchable account box and says, for every entry, whether it is greyed, in the order the list shows them. */
async function entriesOf(form: Locator, testId: string): Promise<{ id: string; greyed: boolean; text: string }[]> {
  await form.getByTestId(testId).click();
  const list = form.getByTestId(`${testId}-list`);
  await expect(list.locator('[data-value]').first()).toBeVisible();
  const all = await list.locator('[data-value]').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-value') ?? '', greyed: e.getAttribute('data-disabled') === 'true' && e.getAttribute('aria-disabled') === 'true', text: (e.textContent ?? '').replace(/\s+/g, ' ').trim() })));
  return all.filter((e) => e.id !== '');                                               // the first entry, "Choose an account...", means nothing chosen and has no account
}

test.describe('Accounts that another screen keeps', () => {
  test('every account the server says another screen keeps is greyed, last in the list, with its sentence, and cannot be chosen by click or Enter; the others can, and an entry posts', async ({ page }) => {
    test.setTimeout(240_000);
    await ownerInApp(page);

    // What the server says: Stock is kept by Stock, with its sentence; Bank is an ordinary account. The company has several kept accounts, so the check below is over all of them.
    const accounts = (await api(page, 'GET', '/api/v1/ledger/accounts')).body.result as Account[];
    const stock = accounts.find((a) => a.code === '1200')!;
    expect([stock.keptBy, stock.keptByMessage]).toEqual(['Stock', 'This account is kept by Stock. Change it there.']);
    const bank = accounts.find((a) => a.code === '1010')!;
    expect([bank.keptBy, bank.keptByMessage]).toEqual([null, null]);
    const kept = accounts.filter((a) => a.isActive && a.keptBy);
    expect(kept.length, 'the ready-made chart has several accounts that other screens keep').toBeGreaterThan(4);

    await page.goto('/app/ledger/entries');
    await expect(page.getByRole('heading', { name: 'Ledger Entries' })).toBeVisible();

    // ---- The free journal: every account, the kept ones greyed and last. ------------------------------------------------------------------------------------------------
    let form = await openForm(page, 'journal');
    await expect(form.getByTestId('entry-intro')).toContainText('greyed at the foot of the list');
    const journal = await entriesOf(form, 'journal-account-0');
    const active = accounts.filter((a) => a.isActive);
    expect(journal.map((e) => e.id).sort()).toEqual(active.map((a) => a.id).sort());
    for (const a of active) expect(journal.find((e) => e.id === a.id)!.greyed, `${a.code} ${a.name} greyed exactly when the server says it is kept`).toBe(!!a.keptBy);
    const firstGreyed = journal.findIndex((e) => e.greyed);
    expect(firstGreyed, 'some account is greyed, and not the first').toBeGreaterThan(0);
    expect(journal.slice(firstGreyed).every((e) => e.greyed), 'nothing that can be used comes after a greyed account').toBe(true);
    const list = form.getByTestId('journal-account-0-list');
    const stockEntry = list.locator(`[data-value="${stock.id}"]`);
    await expect(stockEntry).toContainText('1200 Stock');
    await expect(stockEntry).toContainText('This account is kept by Stock. Change it there.');

    // Clicking it does nothing: the list is still open and nothing is chosen. Typing its code and pressing Enter does nothing either.
    await stockEntry.click({ force: true });                                           // Playwright would wait for an aria-disabled entry to become enabled: a person's click is made as it is
    await expect(list).toBeVisible();
    await form.getByTestId('journal-account-0').fill('1200');
    await form.getByTestId('journal-account-0').press('Enter');
    await expect(list).toBeVisible();
    await expect(list.locator('[data-value]')).toHaveCount(1);
    await form.getByTestId('journal-account-0').press('Escape');
    await expect(list).toHaveCount(0);
    await expect(form.getByTestId('journal-account-0')).toHaveValue('Choose an account...');           // nothing was chosen
    await form.getByTestId('journal-what').fill('Stock topped up by hand');
    await form.getByTestId('journal-debit-0').fill('1000');
    await choose(form, 'journal-account-1', '1010 Bank');
    await form.getByTestId('journal-credit-1').fill('1000');
    await form.getByTestId('entry-reason').fill('Trying the stock account');
    await expect(form.getByTestId('entry-submit')).toBeDisabled();                                     // a line with no account cannot be posted, and the kept one could not be put on it
    await expect(page.getByTestId('entries-empty')).toBeVisible();                                      // nothing was posted

    // An ordinary account is chosen as ever, and the entry posts.
    await choose(form, 'journal-account-0', '5420 Utilities');
    await form.getByTestId('journal-what').fill('Electricity bill');
    await form.getByTestId('entry-reason').fill('Electricity bill for October');
    await expect(form.getByTestId('journal-totals')).toHaveAttribute('data-balanced', 'yes');
    await form.getByTestId('entry-submit').click();
    await expect(page.getByTestId('entry-form')).toHaveCount(0);
    await expect(page.locator('[data-testid="entries-table"] tbody tr[data-status]')).toHaveCount(1);

    // ---- Opening balances: only assets and liabilities, the kept ones greyed and last again. ------------------------------------------------------------------------------
    form = await openForm(page, 'opening');
    const opening = await entriesOf(form, 'opening-account-0');
    const plain = accounts.filter((a) => a.isActive && (a.type === 'Asset' || a.type === 'Liability'));
    expect(opening.map((e) => e.id).sort()).toEqual(plain.map((a) => a.id).sort());
    for (const a of plain) expect(opening.find((e) => e.id === a.id)!.greyed, `${a.code} ${a.name}`).toBe(!!a.keptBy);
    const firstGreyedOpening = opening.findIndex((e) => e.greyed);
    expect(opening.slice(firstGreyedOpening).every((e) => e.greyed)).toBe(true);
    await form.getByTestId('opening-account-0-list').locator(`[data-value="${stock.id}"]`).click({ force: true });
    await expect(form.getByTestId('opening-account-0-list')).toBeVisible();
    await form.getByTestId('opening-account-0').press('Escape');
    await choose(form, 'opening-account-0', '1000 Cash');
    await expect(form.getByTestId('opening-account-0')).toHaveValue('1000 Cash on hand');
    await form.getByTestId('entry-cancel').click();

    // ---- The Account Statement names who keeps an account but still reads it: its statement is how what that screen posted is seen. -------------------------------------------
    await page.goto('/app/ledger/reports/account-statement');
    await page.getByTestId('filter-account').click();
    await expect(page.getByTestId('filter-account-list').locator(`[data-value="${stock.id}"]`)).toContainText('kept by Stock');
    await expect(page.getByTestId('filter-account-list').locator(`[data-value="${stock.id}"]`)).not.toHaveAttribute('aria-disabled', 'true');
    await page.getByTestId('filter-account').press('Escape');
    await choose(page, 'filter-account', '1200 Stock');
    await page.getByTestId('filter-apply').click();
    await expect(page.getByTestId('report-table')).toContainText('Closing balance');
  });

  test('a list that does not say who keeps an account (an older server) greys nothing, and the server still refuses with its own sentence', async ({ page }) => {
    test.setTimeout(180_000);
    await ownerInApp(page);
    await page.route('**/api/v1/ledger/accounts?*', async (route) => {
      const real = await route.fetch();
      const body = await real.json();
      if (Array.isArray(body.result)) for (const a of body.result) { delete a.keptBy; delete a.keptByMessage; }
      await route.fulfill({ response: real, json: body });
    });
    await page.goto('/app/ledger/entries');
    const form = await openForm(page, 'journal');
    const journal = await entriesOf(form, 'journal-account-0');
    expect(journal.some((e) => e.greyed)).toBe(false);
    await form.getByTestId('journal-account-0').press('Escape');
    await form.getByTestId('journal-what').fill('Stock topped up by hand');
    await choose(form, 'journal-account-0', '1200 Stock');
    await form.getByTestId('journal-debit-0').fill('1000');
    await choose(form, 'journal-account-1', '1010 Bank');
    await form.getByTestId('journal-credit-1').fill('1000');
    await form.getByTestId('entry-reason').fill('Trying the stock account');
    await form.getByTestId('entry-submit').click();
    await expect(form).toContainText('This account is kept by Stock. Change it there.');                // the server is the authority
    await expect(page.getByTestId('entries-empty')).toBeVisible();
  });
});

test.describe('The Accountant adds ledger accounts (FND-245)', () => {
  test('the ready-made Accountant role holds the right to add and change accounts on the Roles screen, an accountant adds one on Chart of Accounts, and an auditor cannot', async ({ page, browser }) => {
    test.setTimeout(300_000);
    const who = await ownerInApp(page);

    // The Roles screen: the ready-made Accountant role has the right ticked, and so has no role that was not meant to (the Auditor reads the ledger only).
    await page.goto('/app/staff');
    await page.getByTestId('tab-roles').click();
    await page.getByTestId('role-accountant').click();
    await expect(page.getByTestId('perm-ledger.accounts.manage')).toBeChecked();
    await expect(page.getByTestId('perm-ledger.post')).toBeChecked();
    await page.getByTestId('role-auditor').click();
    await expect(page.getByTestId('perm-ledger.accounts.manage')).not.toBeChecked();

    const accountantCode = await addPinStaff(page, 'Ada Accountant', 'accountant', '4827');
    const auditorCode = await addPinStaff(page, 'Aud Auditor', 'auditor', '5938');

    // An accountant adds the account the owner's drawings are posted to.
    const accountant = await newContext(browser);
    await pinSignIn(accountant.page, who.slug, accountantCode, '4827');
    await accountant.page.goto('/app/ledger/accounts');
    await expect(accountant.page.getByRole('heading', { name: 'Chart of Accounts' })).toBeVisible();
    await expect(accountant.page.getByTestId('account-new')).toBeVisible();
    await accountant.page.getByTestId('account-new').click();
    await accountant.page.getByTestId('account-code').fill('3100');
    await accountant.page.getByTestId('account-name').fill('Owner drawings');
    await accountant.page.getByTestId('account-type').selectOption({ index: 2 });             // the kinds are listed Asset, Liability, Equity, Income, Expense
    await accountant.page.getByTestId('account-save').click();
    await expect(accountant.page.getByTestId('account-3100')).toContainText('Owner drawings');
    await accountant.page.getByTestId('account-edit-3100').click();
    await accountant.page.getByTestId('account-name').fill('Owner drawings (cash)');
    await accountant.page.getByTestId('account-save').click();
    await expect(accountant.page.getByTestId('account-3100')).toContainText('Owner drawings (cash)');
    await accountant.context.close();

    // An auditor reads the chart and is offered nothing to add or change, and the server refuses the call as well.
    const auditor = await newContext(browser);
    await pinSignIn(auditor.page, who.slug, auditorCode, '5938');
    await auditor.page.goto('/app/ledger/accounts');
    await expect(auditor.page.getByRole('heading', { name: 'Chart of Accounts' })).toBeVisible();
    await expect(auditor.page.getByTestId('account-3100')).toContainText('Owner drawings (cash)');
    await expect(auditor.page.getByTestId('account-new')).toHaveCount(0);
    await expect(auditor.page.getByTestId('account-edit-3100')).toHaveCount(0);
    const refused = await api(auditor.page, 'POST', '/api/v1/ledger/accounts', { code: '3200', name: 'Nope', type: 'Equity', description: null, isActive: true });
    expect(refused.status).toBe(403);
    await auditor.context.close();
  });
});
