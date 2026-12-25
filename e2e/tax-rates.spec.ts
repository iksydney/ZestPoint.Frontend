import { Locator, Page, expect, test } from '@playwright/test';
import { Registered, contrastOf, newContext, registerViaUi } from './helpers';
import { fits } from './phone-helpers';

/**
 * Tax rates on the website (FND-032, website work package 7): the Tax Rates screen (a list of rates with dated percentages, a branch's own percentage, the Exempt and default rates
 * protected, the server's own words when it refuses), the default rate in Settings, the rate and "prices include tax" on the stock card, the new columns of the items file, the two new
 * properties of Bulk Changes, a branch's rounding rule with a worked example, and the quick pick on a purchase line. The server holds every rule; this walks the screens and proves what
 * is refused: a cashier, a branch-limited administrator, the protected rates. Both themes, a 390 px phone, the keyboard and the loading, empty, error and success states are looked at.
 *
 * What these screens do NOT show, and nothing here claims: that a bill is worked out with an item's rate. The order engine reads the rates in a later change, so no test here makes a bill.
 */

async function ownerInApp(page: Page, type?: string): Promise<Registered> {
  const who = await registerViaUi(page, type ? { type } : {});
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
  return who;
}

interface Answer { status: number; body: { message?: string; result?: any; code?: string; errors?: Record<string, string[]> } }

/** A call to the API as whoever is signed in on the page (its own access token, renewed from the cookie): for what only the server refuses, and for set-up that is not what a test is about. */
async function api(page: Page, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: object): Promise<Answer> {
  return page.evaluate(async ([m, p, b]) => {
    const auth = await fetch('/api/v1/auth/refresh', { method: 'POST', headers: { 'X-Requested-With': 'ZestPoint' } });
    const token = (await auth.json()).result.accessToken as string;
    const r = await fetch(p as string, { method: m as string, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  }, [method, path, body ?? null] as const);
}

async function addBranch(page: Page, name: string, code: string): Promise<void> {
  await page.goto('/app/settings/branches');
  await page.getByTestId('add-branch').click();
  await page.getByTestId('branch-name').fill(name);
  await page.getByTestId('branch-code').fill(code);
  await page.getByTestId('save-branch').click();
  await page.getByTestId('bp-done').click();
  await expect(page.getByTestId('branch-people')).toHaveCount(0);
}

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

/** The way a person gets there: Admin, Set-up, Tax Rates. */
async function openTaxRates(page: Page): Promise<void> {
  await page.locator('[data-nav="setup.admin"]').click();
  await page.locator('[data-testid="hub-list"] [data-nav="pos.taxrates"]').click();
  await expect(page.getByTestId('tax-rates')).toBeVisible();
  await expect(page.getByTestId('rates-table').locator('tbody tr[data-testid^="rate-row-"]').first()).toBeVisible();
}

const row = (page: Page, name: string): Locator => page.getByTestId(`rate-row-${name}`);

async function addRate(page: Page, name: string, percent: string): Promise<void> {
  await page.getByTestId('rate-add').click();
  await page.getByTestId('add-rate-name').fill(name);
  await page.getByTestId('add-rate-percent').fill(percent);
  await page.getByTestId('add-rate-save').click();
  await expect(row(page, name)).toBeVisible();
  await expect(page.getByTestId('add-rate-form')).toHaveCount(0);
}

const yearAhead = (): number => new Date().getUTCFullYear() + 1;

interface RateJson { id: string; name: string; isDefault: boolean; isExempt: boolean; isActive: boolean; percent: number; usedByItems: number }
const listRates = async (page: Page): Promise<RateJson[]> => (await api(page, 'GET', '/api/v1/tax-rates')).body.result as RateJson[];

test.describe('Tax Rates', () => {
  test('the two protected rates, a new rate, the words the server uses to refuse a name, a change from a date that is cancelled, a change now, a branch with its own percentage, rename, switch off and remove', async ({ page }) => {
    test.setTimeout(300_000);
    await ownerInApp(page);
    await addBranch(page, 'Lekki Terrace', 'LKT');
    await openTaxRates(page);

    // A company starts with two rates: Exempt, which cannot be touched, and the default rate made from its settings.
    const start = await listRates(page);
    const def = start.find((r) => r.isDefault)!;
    expect(start.length).toBe(2);
    const rows = page.getByTestId('rates-table').locator('tbody tr[data-testid^="rate-row-"]');
    await expect(rows).toHaveCount(2);
    await expect(row(page, 'Exempt')).toContainText('Always there');
    await expect(page.getByTestId('rate-now-Exempt')).toHaveText('No tax');
    await expect(row(page, 'Exempt').getByRole('button')).toHaveCount(1);              // History is all it has: no change, edit or remove
    await page.getByTestId('rate-details-Exempt').click();
    await expect(page.getByTestId('rate-panel-Exempt')).toContainText('cannot be renamed, changed, switched off or removed');
    await page.getByTestId('rate-details-Exempt').click();
    await expect(row(page, def.name)).toContainText('Default');
    await expect(page.getByTestId(`rate-change-${def.name}`)).toBeVisible();
    await expect(page.getByTestId(`rate-remove-${def.name}`)).toHaveCount(0);          // the default rate cannot be removed
    expect((await api(page, 'DELETE', `/api/v1/tax-rates/${def.id}`)).status).toBe(409);
    const exempt = start.find((r) => r.isExempt)!;
    expect((await api(page, 'PUT', `/api/v1/tax-rates/${exempt.id}`, { name: 'Other', isActive: true, sortOrder: 0, outputAccountId: null, rowVersion: null })).status).toBe(409);

    // A percentage typed badly is said at once and nothing is sent; the server's own words for a name it will not take are shown beside the box.
    let posts = 0;
    page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/v1/tax-rates')) posts++; });
    await page.getByTestId('rate-add').click();
    await page.getByTestId('add-rate-name').fill('Zero rated');
    for (const bad of ['abc', '100.5', '-1', '7.12345']) {
      await page.getByTestId('add-rate-percent').fill(bad);
      await page.getByTestId('add-rate-save').click();
      await expect(page.getByTestId('add-rate-percent-error')).toContainText('from 0 to 100');
    }
    expect(posts).toBe(0);
    await page.getByTestId('add-rate-percent').fill('0');
    await page.getByTestId('add-rate-save').click();
    await expect(row(page, 'Zero rated')).toBeVisible();
    await expect(page.getByTestId('rates-notice')).toHaveText('Zero rated added.');
    await expect(rows).toHaveCount(3);
    await expect(page.getByTestId('rate-now-Zero rated')).toHaveText('0%');
    expect(posts).toBe(1);

    await page.getByTestId('rate-add').click();
    await page.getByTestId('add-rate-name').fill('zero RATED');
    await page.getByTestId('add-rate-percent').fill('1');
    await page.getByTestId('add-rate-save').click();
    await expect(page.getByTestId('add-rate-name-error')).toContainText('A tax rate called "Zero rated" already exists.');
    await page.getByTestId('add-rate-name').fill('Zero rateds');
    await page.getByTestId('add-rate-save').click();
    await expect(page.getByTestId('add-rate-name-error')).toContainText('looks the same as the existing tax rate "Zero rated"');
    await page.getByTestId('add-rate-name').fill('Exempt');
    await page.getByTestId('add-rate-save').click();
    await expect(page.getByTestId('add-rate-name-error')).toBeVisible();                // the system's name is kept for the system's rate
    await page.getByTestId('add-rate-name').fill('Reduced');
    await page.getByTestId('add-rate-percent').fill('5');
    await page.getByTestId('add-rate-save').click();
    await expect(row(page, 'Reduced')).toBeVisible();
    await expect(page.getByTestId('rate-now-Reduced')).toHaveText('5%');
    await expect(page.getByTestId('rate-next-Reduced')).toHaveText('None set');

    // A change from a date: the percentage now stays, the next change is shown, and the history says where each stands.
    await page.getByTestId('rate-change-Reduced').click();
    await page.getByTestId('change-percent').fill('7.5');
    await page.getByTestId('change-date').check();
    await page.getByTestId('change-save').click();
    await expect(page.getByTestId('change-from-error')).toHaveText('Choose the date and time it starts.');
    await page.getByTestId('change-from').fill(`${yearAhead()}-06-01T09:00`);
    await page.getByTestId('change-save').click();
    await expect(page.getByTestId('change-form')).toHaveCount(0);
    await expect(page.getByTestId('rate-now-Reduced')).toHaveText('5%');
    await expect(page.getByTestId('rate-next-Reduced')).toContainText('7.5%');
    await expect(page.getByTestId('rate-next-Reduced')).toContainText(String(yearAhead()));
    await page.getByTestId('rate-details-Reduced').click();
    const versions = page.getByTestId('rate-versions-Reduced').locator('[data-testid="version-row"]');
    await expect(versions).toHaveCount(2);
    await expect(versions.first()).toHaveAttribute('data-state', 'scheduled');
    await expect(versions.last()).toHaveAttribute('data-state', 'current');
    // A start in the past is refused with the server's words, shown in the window.
    await page.getByTestId('rate-change-Reduced').click();
    await page.getByTestId('change-percent').fill('9');
    await page.getByTestId('change-date').check();
    await page.getByTestId('change-from').fill('2020-01-01T09:00');
    await page.getByTestId('change-save').click();
    await expect(page.getByTestId('change-from-error')).toContainText('cannot start in the past');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('change-form')).toHaveCount(0);

    // Cancel the scheduled change: asked first, then kept in the history marked cancelled, and no next change is shown.
    await page.getByTestId('version-cancel').click();
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId('rate-next-Reduced')).toHaveText('None set');
    await expect(page.getByTestId('rate-versions-Reduced').locator('[data-state="cancelled"]')).toHaveCount(1);
    await expect(page.getByTestId('version-cancel')).toHaveCount(0);
    // A change now takes effect now.
    await page.getByTestId('rate-change-Reduced').click();
    await page.getByTestId('change-percent').fill('6');
    await page.getByTestId('change-now').check();
    await page.getByTestId('change-save').click();
    await expect(page.getByTestId('rate-now-Reduced')).toHaveText('6%');
    await expect(page.getByTestId('rates-notice')).toHaveText('Reduced is now 6%.');
    // A change that changes nothing is refused in the server's words.
    await page.getByTestId('rate-change-Reduced').click();
    await page.getByTestId('change-percent').fill('6');
    await page.getByTestId('change-save').click();
    await expect(page.getByTestId('change-percent-error')).toContainText('nothing would change');
    await page.getByTestId('change-form').getByRole('button', { name: 'Cancel' }).click();

    // A branch's own percentage: given, shown on the list, changed and ended ("follow the company again"), and refused where there is none to end.
    await page.getByTestId('rate-branch-add-Reduced').click();
    await expect(page.getByTestId('branch-pick')).toBeVisible();
    await page.getByTestId('branch-save').click();
    await expect(page.getByTestId('branch-form').getByText('Choose the branch.')).toBeVisible();
    await page.getByTestId('branch-pick').selectOption({ label: 'Lekki Terrace' });
    await page.getByTestId('branch-percent').fill('4');
    await page.getByTestId('branch-save').click();
    await expect(page.getByTestId('branch-form')).toHaveCount(0);
    await expect(page.getByTestId('rate-branches-Reduced')).toContainText('Lekki Terrace 4%');
    const block = page.getByTestId('branch-block-Reduced-Lekki Terrace');
    await expect(block).toContainText('4% now');
    await expect(block.locator('[data-testid="branch-version-row"]').first()).toHaveAttribute('data-state', 'current');
    await page.getByTestId('branch-follow-Reduced-Lekki Terrace').click();
    await expect(page.getByTestId('branch-pick')).toHaveValue(/.+/);                    // the branch is already chosen
    await expect(page.getByTestId('branch-follow')).toBeChecked();
    await page.getByTestId('branch-save').click();
    await expect(page.getByTestId('rates-notice')).toContainText("Lekki Terrace follows the company's percentage for Reduced.");
    await expect(page.getByTestId('rate-branches-Reduced')).toContainText('follows the company');
    await expect(page.getByTestId('branch-follow-Reduced-Lekki Terrace')).toHaveCount(0);   // there is no own percentage left to end
    await page.getByTestId('rate-branch-add-Reduced').click();
    await page.getByTestId('branch-pick').selectOption({ label: 'Lekki Terrace' });
    await page.getByTestId('branch-follow').check();
    await page.getByTestId('branch-save').click();
    await expect(page.getByTestId('branch-error')).toContainText('already follows the company');   // the percentage box is not drawn here, so the server's words go in the box below
    await page.keyboard.press('Escape');

    // Rename, switch off, remove. A used rate cannot be removed and the server says why.
    await page.getByTestId('rate-edit-Reduced').click();
    await page.getByTestId('edit-rate-name').fill('Reduced rate');
    await page.getByTestId('edit-rate-save').click();
    await expect(row(page, 'Reduced rate')).toBeVisible();
    await expect(row(page, 'Reduced')).toHaveCount(0);
    await page.getByTestId('rate-edit-Zero rated').click();
    await page.getByTestId('edit-rate-active').uncheck();
    await page.getByTestId('edit-rate-save').click();
    await expect(row(page, 'Zero rated')).toContainText('Switched off');
    await page.getByTestId('rate-edit-Zero rated').click();
    await page.getByTestId('edit-rate-name').fill('Reduced rate');
    await page.getByTestId('edit-rate-save').click();
    await expect(page.getByTestId('edit-rate-name-error')).toContainText('A tax rate called "Reduced rate" already exists.');
    await page.keyboard.press('Escape');
    await page.getByTestId('rate-edit-' + def.name).click();
    await expect(page.getByTestId('edit-rate-active')).toBeDisabled();                  // the default rate cannot be switched off
    await page.keyboard.press('Escape');

    const rr = (await listRates(page)).find((r) => r.name === 'Reduced rate')!;
    const item = await api(page, 'POST', '/api/v1/inventory/items', { name: 'Taxed thing', kind: 'FinishedGood', baseUnit: 'Each', sellingPrice: 100, taxRateId: rr.id, minimumLevel: 0, reorderLevel: 0, targetDaysOfStock: 14, averageCost: 0, isActive: true });
    expect(item.status, JSON.stringify(item.body).slice(0, 200)).toBe(201);
    await page.reload();
    await expect(page.getByTestId('rate-items-Reduced rate')).toHaveText('1');
    await page.getByTestId('rate-remove-Reduced rate').click();
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId('rates-action-error')).toContainText('Items still use this rate');
    await expect(row(page, 'Reduced rate')).toBeVisible();
    await page.getByTestId('rate-remove-Zero rated').click();
    await page.getByTestId('confirm-ok').click();
    await expect(row(page, 'Zero rated')).toHaveCount(0);
    await expect(page.getByTestId('rates-notice')).toHaveText('Zero rated removed.');
    await expect(page.getByTestId('rates-action-error')).toHaveCount(0);               // the next action clears the last refusal
  });

  test('the default rate is chosen in Settings, which also says whether prices include tax', async ({ page }) => {
    test.setTimeout(180_000);
    await ownerInApp(page);
    const start = await listRates(page);
    const def = start.find((r) => r.isDefault)!;
    expect((await api(page, 'POST', '/api/v1/tax-rates', { name: 'Reduced', percent: 5, isActive: true })).status).toBe(201);
    expect((await api(page, 'POST', '/api/v1/tax-rates', { name: 'Old rate', percent: 12, isActive: false })).status).toBe(201);

    await page.goto('/app/settings/operations');
    const choice = page.getByTestId('default-tax-rate');
    await expect(choice).toBeVisible();
    await expect(page.getByTestId('default-tax-now')).toContainText(`${def.name} is`);
    await expect(choice.locator('option')).toHaveText([def.name, 'Reduced']);        // Exempt and a switched-off rate cannot be the default
    await expect(page.getByTestId('tax-name')).toHaveCount(0);                        // the name and percentage are kept on Tax Rates now
    await expect(page.getByTestId('tax-rates-link')).toHaveAttribute('href', '/app/settings/tax-rates');
    await choice.selectOption({ label: 'Reduced' });
    await page.getByTestId('tax-inclusive').check();
    await page.getByTestId('settings-save').click();
    await expect(page.getByTestId('settings-msg')).toHaveText('Saved.');
    await expect(page.getByTestId('default-tax-now')).toContainText('Reduced is 5% now');
    const settings = (await api(page, 'GET', '/api/v1/settings/operations')).body.result;
    expect(settings.defaultTax.name).toBe('Reduced');
    expect(settings.taxName).toBe('Reduced');                                         // the mirror old clients read
    expect(settings.taxRatePercent).toBe(5);
    expect(settings.taxInclusive).toBe(true);
    await page.reload();
    await expect(page.getByTestId('default-tax-rate')).toHaveValue(/.+/);
    await expect(page.getByTestId('default-tax-rate').locator('option:checked')).toHaveText('Reduced');
    await expect(page.getByTestId('tax-inclusive')).toBeChecked();
    // The new default is protected on Tax Rates, and the old one can now be removed.
    await openTaxRates(page);
    await expect(row(page, 'Reduced')).toContainText('Default');
    await expect(page.getByTestId('rate-remove-Reduced')).toHaveCount(0);
    await expect(page.getByTestId(`rate-remove-${def.name}`)).toBeVisible();
  });

  test('the stock card offers the rates and the choice of tax in the price, keeps them, shows a switched-off rate until it is changed, and the items file and Bulk Changes carry the same two choices', async ({ page }) => {
    test.setTimeout(300_000);
    await ownerInApp(page);
    const def = (await listRates(page)).find((r) => r.isDefault)!;
    expect((await api(page, 'POST', '/api/v1/tax-rates', { name: 'Reduced', percent: 5, isActive: true })).status).toBe(201);
    expect((await api(page, 'POST', '/api/v1/tax-rates', { name: 'Seasonal', percent: 2, isActive: true })).status).toBe(201);
    const itemsOf = async (search: string): Promise<{ id: string; name: string; taxRateId: string | null; pricesIncludeTax: boolean | null; taxExempt: boolean }[]> =>
      (await api(page, 'GET', `/api/v1/inventory/items?search=${encodeURIComponent(search)}&pageSize=50`)).body.result.items;

    await page.goto('/app/inventory/items');
    await page.getByTestId('item-new').click();
    await page.getByTestId('item-name').fill('Rice');
    await page.getByTestId('item-price').fill('1000');
    const tax = page.getByTestId('item-tax');
    await expect(tax.locator('option')).toHaveText([`Company default (${def.name} ${def.percent}%)`, `${def.name} ${def.percent}%`, 'Reduced 5%', 'Seasonal 2%', 'Exempt']);
    await expect(page.getByTestId('item-tax-note')).toContainText(`Follows the company's default rate. ${def.name} is ${def.percent}% now`);
    await expect(page.getByTestId('item-tax-inclusive').locator('option').first()).toContainText('As the company says');
    await tax.selectOption({ label: 'Reduced 5%' });
    await expect(page.getByTestId('item-tax-note')).toContainText('Reduced is 5% now');
    await page.getByTestId('item-tax-inclusive').selectOption('yes');
    await page.getByTestId('item-save').click();
    await expect(page.getByTestId('stock-card')).toHaveCount(0);
    await page.getByTestId('item-saved-done').click();
    const rice = (await itemsOf('Rice'))[0]!;
    const reduced = (await listRates(page)).find((r) => r.name === 'Reduced')!;
    expect(rice.taxRateId).toBe(reduced.id);
    expect(rice.pricesIncludeTax).toBe(true);
    expect(rice.taxExempt).toBe(false);

    // Reopened it still has both. Saved again unchanged, the rate and mode are sent back as they were (a save that left them out would keep them, one that sent nothing true would reset them).
    await page.getByTestId('item-edit-Rice').click();
    await expect(page.getByTestId('item-tax').locator('option:checked')).toHaveText('Reduced 5%');
    await expect(page.getByTestId('item-tax-inclusive').locator('option:checked')).toContainText('Yes');
    await page.getByTestId('item-price').fill('1100');
    await page.getByTestId('item-save').click();
    await expect(page.getByTestId('stock-card')).toHaveCount(0);
    const again = (await itemsOf('Rice'))[0]!;
    expect([again.taxRateId, again.pricesIncludeTax]).toEqual([reduced.id, true]);

    // The Exempt rate is a rate in the list: the item is then the old "tax exempt" too, and "as the company says" puts the mode back.
    await page.getByTestId('item-edit-Rice').click();
    await page.getByTestId('item-tax').selectOption({ label: 'Exempt' });
    await expect(page.getByTestId('item-tax-note')).toContainText('Nothing is charged on an item with the Exempt rate.');
    await page.getByTestId('item-tax-inclusive').selectOption('');
    await page.getByTestId('item-save').click();
    await expect(page.getByTestId('stock-card')).toHaveCount(0);
    const exempt = (await itemsOf('Rice'))[0]!;
    expect(exempt.taxExempt).toBe(true);
    expect(exempt.pricesIncludeTax).toBeNull();
    await page.getByTestId('item-edit-Rice').click();
    await page.getByTestId('item-tax').selectOption({ label: 'Reduced 5%' });
    await page.getByTestId('item-save').click();
    await expect(page.getByTestId('stock-card')).toHaveCount(0);

    // A rate that is switched off is not offered for another item, and Rice, which holds it, still shows it until it is changed.
    const seasonal = (await listRates(page)).find((r) => r.name === 'Seasonal')!;
    await page.getByTestId('item-new').click();
    await page.getByTestId('item-name').fill('Pepper');
    await page.getByTestId('item-tax').selectOption({ label: 'Seasonal 2%' });
    await page.getByTestId('item-save').click();
    await expect(page.getByTestId('stock-card')).toHaveCount(0);
    await page.getByTestId('item-saved-done').click();
    expect((await api(page, 'PUT', `/api/v1/tax-rates/${seasonal.id}`, { name: 'Seasonal', isActive: false, sortOrder: 20, outputAccountId: null, rowVersion: null })).status).toBe(200);
    await page.getByTestId('item-edit-Pepper').click();
    await expect(page.getByTestId('item-tax').locator('option:checked')).toHaveText('Seasonal 2% (switched off)');
    await page.getByTestId('sc-close').click();
    await page.getByTestId('item-edit-Rice').click();
    await expect(page.getByTestId('item-tax').locator('option', { hasText: 'Reduced' })).toHaveCount(1);       // the list has been read
    await expect(page.getByTestId('item-tax').locator('option', { hasText: 'Seasonal' })).toHaveCount(0);
    await page.getByTestId('sc-close').click();

    // The items file: the template names the two new columns and no longer the old one; the new columns are checked by the server in its words, and the old column still works.
    await page.getByTestId('item-import').click();
    const dialog = page.getByTestId('import-dialog');
    await expect(dialog.getByTestId('import-columns')).toContainText('Tax rate');
    await expect(dialog.getByTestId('import-columns')).toContainText('Prices include tax');
    await expect(dialog.getByTestId('import-columns')).not.toContainText('Tax exempt');
    const download = page.waitForEvent('download');
    await dialog.getByTestId('import-template').click();
    const template = await (await download).createReadStream();
    const chunks: Buffer[] = [];
    for await (const c of template) chunks.push(c as Buffer);
    const header = Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, '').split(/\r?\n/)[0]!;
    expect(header.split(',')).toContain('Tax rate');
    expect(header.split(',')).toContain('Prices include tax');
    expect(header.split(',')).not.toContain('Tax exempt');
    const csv = (...lines: string[]) => Buffer.from(lines.join('\r\n'));
    await dialog.getByTestId('import-file').setInputFiles({ name: 'bad.csv', mimeType: 'text/csv', buffer: csv('Name,Tax rate,Prices include tax', 'Import A,No such rate,yes', 'Import B,Exempt,maybe', 'Import C,Seasonal,') });
    const errors = dialog.getByTestId('import-errors');
    await expect(errors).toContainText('Nothing was imported');
    await expect(errors).toContainText('Tax rate');
    await expect(errors).toContainText('Prices include tax');
    await expect(dialog.getByTestId('import-confirm')).toBeDisabled();
    await dialog.getByTestId('import-file').setInputFiles({ name: 'good.csv', mimeType: 'text/csv', buffer: csv('Name,Tax rate,Prices include tax', 'Import A,reduced,yes', 'Import B,Exempt,no', 'Import C,,') });
    await expect(dialog.getByTestId('import-ready')).toContainText('3 item(s) will be added');
    await expect(dialog.getByTestId('import-preview')).toContainText('Prices include tax');
    await dialog.getByTestId('import-confirm').click();
    await expect(dialog.getByTestId('import-done')).toContainText('3 item(s) added');
    await dialog.getByTestId('import-close').click();
    const a = (await itemsOf('Import A'))[0]!;
    const b = (await itemsOf('Import B'))[0]!;
    const c = (await itemsOf('Import C'))[0]!;
    expect([a.taxRateId, a.pricesIncludeTax]).toEqual([reduced.id, true]);
    expect([b.taxExempt, b.pricesIncludeTax]).toEqual([true, false]);
    expect([c.taxRateId, c.pricesIncludeTax]).toEqual([null, null]);
    await page.getByTestId('item-import').click();
    await page.getByTestId('import-file').setInputFiles({ name: 'old.csv', mimeType: 'text/csv', buffer: csv('Name,Tax exempt', 'Import D,yes') });
    await expect(page.getByTestId('import-ready')).toContainText('1 item(s) will be added');   // the old heading is still understood
    await page.getByTestId('import-close').click();

    // Bulk Changes: the two properties, previewed first, applied with a reason.
    await page.goto('/app/inventory/global-maintenance');
    await expect(page.getByTestId('global-field').locator('option')).toContainText(['Tax rate', 'Prices include tax']);
    await page.getByTestId('global-field').selectOption('tax_rate');
    await page.getByTestId('global-value').selectOption('default');
    await page.getByTestId('global-scope-search').fill('Import');
    await page.getByTestId('global-preview').click();
    await expect(page.getByTestId('global-summary')).toContainText('item(s) would change');
    await page.getByTestId('global-reason').fill('Back to the default rate');
    await page.getByTestId('global-apply').click();
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId('global-done')).toBeVisible();
    for (const name of ['Import A', 'Import B', 'Import C']) {
      const i = (await itemsOf(name))[0]!;
      expect([name, i.taxRateId, i.taxExempt]).toEqual([name, null, false]);
    }
    await page.getByTestId('global-field').selectOption('prices_include_tax');
    await page.getByTestId('global-value').selectOption('true');
    await page.getByTestId('global-scope-search').fill('Import');
    await page.getByTestId('global-preview').click();
    await page.getByTestId('global-reason').fill('Their prices have the tax in them');
    await page.getByTestId('global-apply').click();
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId('global-done')).toBeVisible();
    expect((await itemsOf('Import A'))[0]!.pricesIncludeTax).toBe(true);
  });

  test('a purchase line can take the percentage of a rate from a quick pick, starts from the rate the item is sold at, and the typed percentage is still what is kept', async ({ page }) => {
    test.setTimeout(240_000);
    await ownerInApp(page);
    const def = (await listRates(page)).find((r) => r.isDefault)!;
    const reduced = (await api(page, 'POST', '/api/v1/tax-rates', { name: 'Reduced', percent: 5, isActive: true })).body.result as RateJson;
    for (const [name, barcode, rateId] of [['Plain', '6001000000011', null], ['Cheap', '6001000000028', reduced.id], ['Free', '6001000000035', (await listRates(page)).find((r) => r.isExempt)!.id]] as const) {
      const made = await api(page, 'POST', '/api/v1/inventory/items', { name, barcode, kind: 'FinishedGood', baseUnit: 'Each', sellingPrice: 100, taxRateId: rateId, minimumLevel: 0, reorderLevel: 0, targetDaysOfStock: 14, averageCost: 10, isActive: true });
      expect(made.status, JSON.stringify(made.body).slice(0, 200)).toBe(201);
    }
    await page.goto('/app/purchasing/orders/new');
    await page.waitForLoadState('networkidle');
    await page.getByTestId('po-supplier-new').click();
    await page.getByTestId('supplier-name').fill('Highland Distillers');
    await page.getByTestId('supplier-save').click();
    await expect(page.getByTestId('po-supplier-name')).toHaveText('Highland Distillers');
    for (const [i, barcode, name] of [[0, '6001000000011', 'Plain'], [1, '6001000000028', 'Cheap'], [2, '6001000000035', 'Free']] as const) {
      await page.getByTestId('po-scan').fill(barcode);
      await page.getByTestId('po-scan').press('Enter');
      await expect(page.getByTestId(`line-${i}`)).toContainText(name);
    }
    // Each line starts from the rate its item is sold at: the default rate, Reduced, and 0 for Exempt.
    await expect(page.getByTestId('line-tax-0')).toHaveValue(String(def.percent));
    await expect(page.getByTestId('line-tax-1')).toHaveValue('5');
    await expect(page.getByTestId('line-tax-2')).toHaveValue('0');
    await expect(page.getByTestId('line-tax-rate-1').locator('option:checked')).toHaveText('Reduced 5%');
    // Picking a rate fills the percentage; a percentage typed by hand is kept and the pick says it is the buyer's own.
    await page.getByTestId('line-tax-rate-2').selectOption({ label: 'Reduced 5%' });
    await expect(page.getByTestId('line-tax-2')).toHaveValue('5');
    await page.getByTestId('line-tax-2').fill('8.25');
    await expect(page.getByTestId('line-tax-2')).toHaveValue('8.25');
    await expect(page.getByTestId('line-tax-rate-2').locator('option:checked')).toHaveText('Own percentage');
    await page.getByTestId('line-cost-2').fill('100');
    await page.getByTestId('line-qty-2').fill('2');
    await expect(page.getByTestId('line-total-2')).toHaveText('216.50');                // 200 + 8.25%: what is typed is what is worked out
  });
});

test.describe('A branch\'s rounding', () => {
  test('the choices show what they do by example, are saved for the branch and shown on the list, and a branch is sent its rule only when it was changed', async ({ page }) => {
    test.setTimeout(240_000);
    await ownerInApp(page);
    await addBranch(page, 'Lekki Terrace', 'LKT');
    await expect(page.getByTestId('branch-rounding-LKT')).toHaveText('Standard');

    await page.getByTestId('branch-LKT').getByRole('button', { name: 'Edit' }).click();
    await expect(page.getByTestId('rounding-section')).toBeVisible();
    await expect(page.getByTestId('round-example-total')).toContainText('The total is not rounded: a bill of 1,234.57 is charged 1,234.57.');
    await expect(page.getByTestId('round-total-mode')).toBeDisabled();                  // there is nothing to round the total by while its unit is a cent
    await page.getByTestId('round-unit').selectOption('0.05');
    await expect(page.getByTestId('round-example-total')).toHaveText('For example, with this rule: A bill of 1,234.57 is charged 1,234.55.');
    await expect(page.getByTestId('round-example-half')).toHaveCount(0);
    await page.getByTestId('round-unit').selectOption('0.50');
    await page.getByTestId('round-total-mode').selectOption('HalfEven');
    await expect(page.getByTestId('round-example-half')).toHaveText('A bill of 1,234.25, half way between two steps, is charged 1,234.00.');
    await page.getByTestId('round-total-mode').selectOption('HalfUp');
    await expect(page.getByTestId('round-example-half')).toHaveText('A bill of 1,234.25, half way between two steps, is charged 1,234.50.');
    await page.getByTestId('round-unit').selectOption('0.05');
    await expect(page.getByTestId('round-example-basis')).toHaveText('Three items of 1.10 taxed at 7.5% carry 0.2475 of tax: charged as 0.25.');
    await page.getByTestId('round-basis').selectOption('PerLine');
    await expect(page.getByTestId('round-example-basis')).toHaveText('Three items of 1.10 taxed at 7.5% carry 0.0825 of tax each: charged as 0.08 each, 0.24 in all.');
    await page.getByTestId('round-tax-mode').selectOption('HalfEven');
    await expect(page.getByTestId('round-example-mode')).toHaveText('An item of 0.25 taxed at 10% carries 0.025 of tax: charged as 0.02.');
    await page.getByTestId('save-branch').click();
    await expect(page.getByTestId('branch-rounding-LKT')).toHaveText('tax on each line, to the nearest, half to the even one; total to 0.05, to the nearest, half up');
    const saved = ((await api(page, 'GET', '/api/v1/branches')).body.result as { code: string; rounding: { taxBasis: string; taxMode: string; totalUnit: number; totalMode: string } }[]).find((b) => b.code === 'LKT')!;
    expect(saved.rounding).toEqual({ taxBasis: 'PerLine', taxMode: 'HalfEven', totalUnit: 0.05, totalMode: 'HalfUp' });

    // Reopened, the choices are what was saved; a rename alone sends no rule (the request has none) and the rule is still there.
    let sentRounding: boolean | null = null;
    page.on('request', (r) => { if (r.method() === 'PUT' && /\/api\/v1\/branches\//.test(r.url())) sentRounding = 'rounding' in (r.postDataJSON() as object); });
    await page.getByTestId('branch-LKT').getByRole('button', { name: 'Edit' }).click();
    await expect(page.getByTestId('round-unit')).toHaveValue('0.05');
    await expect(page.getByTestId('round-basis')).toHaveValue('PerLine');
    await page.getByTestId('branch-name').fill('Lekki Terrace Two');
    await page.getByTestId('save-branch').click();
    await expect(page.getByTestId('branch-LKT')).toContainText('Lekki Terrace Two');
    expect(sentRounding).toBe(false);
    await expect(page.getByTestId('branch-rounding-LKT')).toContainText('total to 0.05');

    // The server refuses a unit it does not know (a call no screen can make).
    const branches = (await api(page, 'GET', '/api/v1/branches')).body.result as { id: string; name: string; code: string }[];
    const lkt = branches.find((b) => b.code === 'LKT')!;
    const odd = await api(page, 'PUT', `/api/v1/branches/${lkt.id}`, { name: lkt.name, code: lkt.code, address: null, timeZoneId: null, isActive: true, rounding: { taxBasis: 'PerBill', taxMode: 'HalfUp', totalUnit: 0.03, totalMode: 'HalfUp' } });
    expect(odd.status).toBe(400);
  });

  test('a person who works at one branch is not shown another, the server refuses a change of its rounding, and at their own branch they can change it', async ({ page, browser }) => {
    test.setTimeout(300_000);
    const owner = await ownerInApp(page);
    await addBranch(page, 'Lekki Terrace', 'LKT');
    const adminCode = await addPinStaff(page, 'Branch Admin', 'company-admin', '5841', false);
    const mainId = ((await api(page, 'GET', '/api/v1/branches')).body.result as { id: string; code: string; name: string }[]).find((b) => b.name === 'Main branch')!.id;

    const admin = await newContext(browser);
    await pinSignIn(admin.page, owner.slug, adminCode, '5841');
    await admin.page.goto('/app/settings/branches');
    await expect(admin.page.getByRole('row').filter({ hasText: 'Main branch' })).toBeVisible();
    await expect(admin.page.getByTestId('branch-LKT')).toHaveCount(0);                  // the list names only the branches a person works at, so there is no way to open another's window
    const lkt = ((await api(page, 'GET', '/api/v1/branches')).body.result as { id: string; name: string; code: string }[]).find((b) => b.code === 'LKT')!;
    const refused = await api(admin.page, 'PUT', `/api/v1/branches/${lkt.id}`, { name: lkt.name, code: lkt.code, address: null, timeZoneId: null, isActive: true, rounding: { taxBasis: 'PerBill', taxMode: 'HalfUp', totalUnit: 0.1, totalMode: 'HalfUp' } });
    expect(refused.status).toBe(403);
    const untouched = ((await api(page, 'GET', '/api/v1/branches')).body.result as { code: string; rounding: { totalUnit: number } }[]).find((b) => b.code === 'LKT')!;
    expect(untouched.rounding.totalUnit).toBe(0.01);
    // Their own branch: allowed.
    await admin.page.getByRole('row').filter({ hasText: 'Main branch' }).getByRole('button', { name: 'Edit' }).click();
    await expect(admin.page.getByTestId('round-unit')).toBeEnabled();
    await admin.page.getByTestId('round-unit').selectOption('0.10');
    await admin.page.getByTestId('save-branch').click();
    await expect(admin.page.getByRole('row').filter({ hasText: 'Main branch' })).toContainText('total to 0.10');
    const mine = ((await api(page, 'GET', '/api/v1/branches')).body.result as { id: string; rounding: { totalUnit: number } }[]).find((b) => b.id === mainId)!;
    expect(mine.rounding.totalUnit).toBe(0.1);
    // The Tax Rates screen is theirs too (the right to manage the company's settings), and the list is the same for them.
    await admin.page.goto('/app/settings/tax-rates');
    await expect(admin.page.getByTestId('rates-table')).toBeVisible();
    await admin.context.close();
  });
});

test.describe('Who may change tax', () => {
  test('a cashier has no menu entry, sees no screen, may read the list the till needs and is refused every change', async ({ page, browser }) => {
    test.setTimeout(240_000);
    const owner = await ownerInApp(page);
    const cashierCode = await addPinStaff(page, 'Cash Only', 'cashier', '7391', false);
    const rates = await listRates(page);
    const branchId = ((await api(page, 'GET', '/api/v1/branches')).body.result as { id: string }[])[0]!.id;

    const c = await newContext(browser);
    await pinSignIn(c.page, owner.slug, cashierCode, '7391');
    await expect(c.page.locator('[data-nav="pos.taxrates"]')).toHaveCount(0);
    await expect(c.page.locator('[data-nav="setup.admin"]')).toHaveCount(0);
    await c.page.goto('/app/settings/tax-rates');
    await expect(c.page.getByTestId('tax-rates')).toHaveCount(0);                      // sent away, not shown a screen they may not use
    // The list is read by every signed-in person (the item card and the till need it), and carries no history and no counts for someone without the right.
    const list = await api(c.page, 'GET', '/api/v1/tax-rates');
    expect(list.status).toBe(200);
    expect((list.body.result as RateJson[]).length).toBe(rates.length);
    expect((list.body.result as { versions: unknown[]; usedByItems: number }[]).every((r) => r.versions.length === 0 && r.usedByItems === 0)).toBe(true);
    const before = JSON.stringify(rates);
    const def = rates.find((r) => r.isDefault)!;
    for (const [method, path, body] of [
      ['POST', '/api/v1/tax-rates', { name: 'Sneaky', percent: 1, isActive: true }],
      ['PUT', `/api/v1/tax-rates/${def.id}`, { name: 'Renamed', isActive: true, sortOrder: 0, outputAccountId: null, rowVersion: null }],
      ['DELETE', `/api/v1/tax-rates/${def.id}`, undefined],
      ['POST', `/api/v1/tax-rates/${def.id}/versions`, { percent: 99, effectiveFromUtc: null }],
      ['POST', `/api/v1/tax-rates/${def.id}/branches/${branchId}/versions`, { percent: 1, effectiveFromUtc: null }],
      ['PUT', `/api/v1/branches/${branchId}`, { name: 'Main branch', code: 'X', address: null, timeZoneId: null, isActive: true, rounding: { taxBasis: 'PerBill', taxMode: 'HalfUp', totalUnit: 1, totalMode: 'Up' } }]
    ] as const) {
      const r = await api(c.page, method, path, body as object | undefined);
      expect(r.status, `${method} ${path}`).toBe(403);
    }
    await c.context.close();
    expect(JSON.stringify(await listRates(page))).toBe(before);                         // nothing moved
    const branchNow = ((await api(page, 'GET', '/api/v1/branches')).body.result as { id: string; rounding: { totalUnit: number } }[]).find((b) => b.id === branchId)!;
    expect(branchNow.rounding.totalUnit).toBe(0.01);
  });
});

test.describe('The Tax Rates screen in every state', () => {
  test('it says it is loading, says when the list cannot be read and tries again, and says when there is nothing to show', async ({ page }) => {
    test.setTimeout(180_000);
    await ownerInApp(page);
    // Loading: the answer is held back.
    await page.route('**/api/v1/tax-rates', async (route) => { await new Promise((r) => setTimeout(r, 2500)); await route.continue(); });
    await page.goto('/app/settings/tax-rates');
    await expect(page.getByTestId('rates-empty')).toHaveText('Loading...');
    await expect(page.getByTestId('rate-add')).toBeDisabled();
    await expect(row(page, 'Exempt')).toBeVisible({ timeout: 15_000 });
    await page.unroute('**/api/v1/tax-rates');
    // Error: the first read fails; the screen says so in words and Try again reads it again.
    let failed = false;
    await page.route('**/api/v1/tax-rates', async (route) => { if (!failed) { failed = true; await route.abort('failed'); } else await route.continue(); });
    await page.goto('/app/settings/tax-rates');
    await expect(page.getByTestId('rates-error')).toBeVisible();                        // (what the line says for a lost connection is FND-251)
    await expect(page.getByTestId('rates-retry')).toBeVisible();
    await page.getByTestId('rates-retry').click();
    await expect(page.getByTestId('rates-error')).toHaveCount(0);
    await expect(row(page, 'Exempt')).toBeVisible();
    await page.unroute('**/api/v1/tax-rates');
    // Empty: a company whose list came back empty is told so, not shown a blank table.
    await page.route('**/api/v1/tax-rates', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: [] }) }));
    await page.goto('/app/settings/tax-rates');
    await expect(page.getByTestId('rates-empty')).toHaveText('No rates to show.');
    await page.unroute('**/api/v1/tax-rates');
    // A refusal on a row action is shown above the list in the server's words (a rate the books need cannot be removed).
    await page.goto('/app/settings/tax-rates');
    await expect(row(page, 'Exempt')).toBeVisible();
    await page.route('**/api/v1/tax-rates/*', (route) => route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ message: 'Bills and refunds were taxed at this rate, so it must stay in the books. Switch it off instead.', code: 'conflict' }) }), { times: 1 });
    await addRate(page, 'Temp', '3');
    await page.getByTestId('rate-remove-Temp').click();
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId('rates-action-error')).toHaveText('Bills and refunds were taxed at this rate, so it must stay in the books. Switch it off instead.');
    await expect(row(page, 'Temp')).toBeVisible();
  });

  test('it can be used from the keyboard: the dialog takes the focus, Enter saves, Escape puts it away and the focus goes back to the button', async ({ page }) => {
    test.setTimeout(180_000);
    await ownerInApp(page);
    await openTaxRates(page);
    await page.getByTestId('rate-add').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('add-rate-form')).toBeVisible();
    await expect(page.getByTestId('add-rate-name')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('add-rate-form')).toHaveCount(0);
    await expect(page.getByTestId('rate-add')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('add-rate-name')).toBeFocused();                             // the window has taken the focus before anything is typed
    await page.keyboard.type('Keyboard rate');
    await page.keyboard.press('Tab');
    await page.keyboard.type('4.5');
    await page.keyboard.press('Enter');
    await expect(row(page, 'Keyboard rate')).toBeVisible();
    await expect(page.getByTestId('rate-now-Keyboard rate')).toHaveText('4.5%');
    // The row's History button opens its panel by Enter and says so to a screen reader.
    const history = page.getByTestId('rate-details-Keyboard rate');
    await history.focus();
    await expect(history).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Enter');
    await expect(history).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('rate-panel-Keyboard rate')).toBeVisible();
  });
});

test.describe('The tax screens look right', () => {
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

  /** Every line of words a person reads on the tax screens, in the colours of the company's theme. */
  async function lookAtThem(page: Page, theme: 'dark' | 'light'): Promise<void> {
    await api(page, 'POST', '/api/v1/tax-rates', { name: 'Reduced', percent: 5, isActive: true });
    const reduced = (await listRates(page)).find((r) => r.name === 'Reduced')!;
    await api(page, 'POST', `/api/v1/tax-rates/${reduced.id}/versions`, { percent: 7.5, effectiveFromUtc: `${yearAhead()}-06-01T09:00:00Z` });
    await api(page, 'POST', '/api/v1/tax-rates', { name: 'Closed rate', percent: 1, isActive: true });
    const closed = (await listRates(page)).find((r) => r.name === 'Closed rate')!;
    await api(page, 'PUT', `/api/v1/tax-rates/${closed.id}`, { name: 'Closed rate', isActive: false, sortOrder: 90, outputAccountId: null, rowVersion: null });

    await page.goto('/app/settings/tax-rates');
    await expect(row(page, 'Reduced')).toBeVisible();
    await page.getByTestId('rate-details-Reduced').click();
    await readable(page, theme, ['main h1', '[data-testid="tax-rates"] > div > div > p', '[data-testid="rates-table"] th', '[data-testid="rate-now-Reduced"]', '[data-testid="rate-next-Reduced"]', '[data-testid="rate-items-Reduced"]',
      '[data-testid="rate-row-Reduced"] td:first-child', '[data-testid="rate-row-Closed rate"] td:first-child', '[data-testid="rate-row-Closed rate"] zp-status-badge span', '[data-testid="rate-row-Exempt"] zp-status-badge span',
      '[data-testid="rate-panel-Reduced"] h3', '[data-testid="rate-versions-Reduced"] th', '[data-testid="rate-versions-Reduced"] td', '[data-testid="rate-no-branches-Reduced"]', '[data-testid="rate-add"]', '[data-testid="rate-change-Reduced"]', '[data-testid="rate-details-Reduced"]']);
    await page.getByTestId('rate-change-Reduced').click();
    await page.getByTestId('change-date').check();
    await page.getByTestId('change-percent').fill('x');
    await page.getByTestId('change-save').click();
    await readable(page, theme, ['[role="dialog"] h2', '[data-testid="change-form"] label', '[data-testid="change-form"] > p', '[data-testid="change-percent-error"]', '[data-testid="change-save"]']);
    await page.keyboard.press('Escape');
    await page.getByTestId('rate-add').click();
    await page.getByTestId('add-rate-name').fill('Reduced');
    await page.getByTestId('add-rate-percent').fill('3');
    await page.getByTestId('add-rate-save').click();
    await expect(page.getByTestId('add-rate-name-error')).toBeVisible();                       // the server's answer has come back before the colours are measured
    await readable(page, theme, ['[data-testid="add-rate-name-error"]', '[data-testid="add-rate-form"] .app-hint', '[data-testid="add-rate-account-hint"]', '[data-testid="add-rate-form"] label']);
    await page.keyboard.press('Escape');

    await page.goto('/app/settings/operations');
    await expect(page.getByTestId('default-tax-now')).toBeVisible();
    await readable(page, theme, ['[data-testid="tax-section"] h2', '[data-testid="tax-section"] > p', '[data-testid="default-tax-now"]', '[data-testid="tax-section"] label', '[data-testid="tax-rates-link"]']);

    await page.goto('/app/inventory/items');
    await page.getByTestId('item-new').click();
    await page.getByTestId('item-tax').selectOption({ label: 'Reduced 5%' });
    await readable(page, theme, ['[data-testid="item-tax-note"]', 'label[for="sc-tax"]', 'label[for="sc-tax-inc"]']);
    await page.getByTestId('sc-close').click();

    await page.goto('/app/settings/branches');
    await page.getByRole('row').filter({ hasText: 'Main branch' }).getByRole('button', { name: 'Edit' }).click();
    await page.getByTestId('round-unit').selectOption('0.10');
    await readable(page, theme, ['[data-testid="rounding-section"] legend', '[data-testid="rounding-section"] > p', '[data-testid="rounding-section"] label', '[data-testid="round-example-total"]', '[data-testid="round-example-half"]', '[data-testid="round-example-basis"]', '[data-testid="round-example-mode"]']);
    await page.keyboard.press('Escape');
    await readable(page, theme, ['[data-testid^="branch-rounding-"]']);
  }

  test('in a dark and a light company every line of text meets 4.5 to 1', async ({ page, browser }) => {
    test.setTimeout(300_000);
    await ownerInApp(page);                                                              // a bar is dark
    await lookAtThem(page, 'dark');
    const light = await newContext(browser);
    await ownerInApp(light.page, 'Restaurant');                                         // a restaurant is light
    await lookAtThem(light.page, 'light');
    await light.context.close();
  });

  test('on a 390 px phone nothing is wider than the screen and every window fits', async ({ page }) => {
    test.setTimeout(240_000);
    await ownerInApp(page);
    await addBranch(page, 'Lekki Terrace', 'LKT');
    await page.setViewportSize({ width: 390, height: 844 });
    await api(page, 'POST', '/api/v1/tax-rates', { name: 'Reduced', percent: 5, isActive: true });
    await page.goto('/app/settings/tax-rates');
    await expect(row(page, 'Reduced')).toBeVisible();
    await fits(page, 'Tax Rates');
    await page.getByTestId('rate-details-Reduced').click();
    await fits(page, 'Tax Rates with a history open');
    const inside = async (testId: string): Promise<void> => {
      const box = (await page.getByTestId(testId).boundingBox())!;
      expect(box.x, testId).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, testId).toBeLessThanOrEqual(390.5);
    };
    for (const [open, form] of [['rate-add', 'add-rate-form'], ['rate-change-Reduced', 'change-form'], ['rate-edit-Reduced', 'edit-rate-form'], ['rate-branch-add-Reduced', 'branch-form']] as const) {
      await page.getByTestId(open).click();
      await inside(form);
      await fits(page, form);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId(form)).toHaveCount(0);
    }
    await page.goto('/app/settings/branches');
    await page.getByTestId('branch-LKT').getByRole('button', { name: 'Edit' }).click();
    await inside('rounding-section');
    await inside('round-unit');
    await fits(page, 'the branch window');
    await page.keyboard.press('Escape');
    await page.goto('/app/settings/operations');
    await expect(page.getByTestId('default-tax-rate')).toBeVisible();
    await fits(page, 'Settings');
    await page.goto('/app/inventory/items');
    await page.getByTestId('item-new').click();
    await expect(page.getByTestId('item-tax')).toBeVisible();
    await fits(page, 'the stock card');
  });
});
