import { BrowserContext, Locator, Page, expect } from '@playwright/test';
import { Registered, openPos, registerViaUi, setCompanyTax } from './helpers';

/** What the specs of the till's tax share: a call to the API as whoever is signed in, set-up through it (rates, items, a branch's rule), the till's own steps, and the server's stored bill to compare the till with. */

export interface Answer { status: number; body: { message?: string; result?: any; code?: string; errors?: Record<string, string[]> } }

/** A call to the API as whoever is signed in on the page (its own access token, renewed from the cookie): set-up that is not what a test is about, and what only the server can say. */
export async function api(page: Page, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: object): Promise<Answer> {
  return page.evaluate(async ([m, p, b]) => {
    const auth = await fetch('/api/v1/auth/refresh', { method: 'POST', headers: { 'X-Requested-With': 'ZestPoint' } });
    const token = (await auth.json()).result.accessToken as string;
    const r = await fetch(p as string, { method: m as string, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  }, [method, path, body ?? null] as const);
}

export async function ownerInApp(page: Page, type?: string): Promise<Registered> {
  const who = await registerViaUi(page, type ? { type } : {});
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
  return who;
}

export interface RateJson { id: string; name: string; isDefault: boolean; isExempt: boolean }
export const rates = async (page: Page): Promise<RateJson[]> => (await api(page, 'GET', '/api/v1/tax-rates')).body.result as RateJson[];

export async function makeRate(page: Page, name: string, percent: number): Promise<string> {
  const made = await api(page, 'POST', '/api/v1/tax-rates', { name, percent, isActive: true });
  expect(made.status, JSON.stringify(made.body).slice(0, 200)).toBe(201);
  return (await rates(page)).find((r) => r.name === name)!.id;
}

export async function makeItem(page: Page, name: string, price: number, extra: { taxRateId?: string | null; pricesIncludeTax?: boolean } = {}): Promise<void> {
  const made = await api(page, 'POST', '/api/v1/inventory/items', { name, kind: 'FinishedGood', baseUnit: 'Each', sellingPrice: price, minimumLevel: 0, reorderLevel: 0, targetDaysOfStock: 14, averageCost: 0, isActive: true, ...extra });
  expect(made.status, JSON.stringify(made.body).slice(0, 200)).toBe(201);
}

/** The company's default rate is "Std" at 7.5 %, prices exclude tax unless an item says otherwise. */
export async function standardRate(page: Page): Promise<void> {
  await setCompanyTax(page, 'Std', 7.5, false);
}

/** Makes the head-office branch round the bill's total as the rule says (the branch window of the Branches screen does the same). */
export async function branchRounds(page: Page, unit: number, mode = 'HalfUp', basis = 'PerBill', taxMode = 'HalfUp'): Promise<void> {
  const branch = ((await api(page, 'GET', '/api/v1/branches')).body.result as { id: string; name: string; code: string; address: string | null; timeZoneId: string | null; isActive: boolean; isHeadOffice: boolean }[]).find((b) => b.isHeadOffice)!;
  const saved = await api(page, 'PUT', `/api/v1/branches/${branch.id}`, { name: branch.name, code: branch.code, address: branch.address, timeZoneId: branch.timeZoneId, isActive: branch.isActive, rounding: { taxBasis: basis, taxMode, totalUnit: unit, totalMode: mode } });
  expect(saved.status, JSON.stringify(saved.body).slice(0, 200)).toBe(200);
}

export async function openTill(page: Page): Promise<void> {
  await openPos(page);
  await expect(page.getByTestId('product-grid')).toBeVisible();
}

export async function newBill(page: Page, label: string): Promise<void> {
  await page.getByTestId('new-bill').click();
  await page.getByTestId('nb-label').fill(label);
  await page.getByTestId('nb-create').click();
  await expect(page.getByTestId('current-bill')).toContainText(label);
}

/** Taps an item's tile `times` times, waiting for the bill to say so. */
export async function tap(page: Page, item: string, times = 1): Promise<void> {
  const quantity = page.getByTestId(`line-${item}`).getByTestId('line-qty');
  const before = (await quantity.count()) > 0 ? Number(await quantity.inputValue()) : 0;
  for (let i = 0; i < times; i++) await page.getByTestId(`product-${item}`).click();
  await expect(quantity).toHaveValue(String(before + times));
}

export const waitForSync = async (page: Page): Promise<void> => expect(page.getByTestId('sync-pending')).toHaveCount(0, { timeout: 45_000 });
export const goOffline = async (page: Page, context: BrowserContext): Promise<void> => { await context.setOffline(true); await expect(page.locator('[data-testid="sync-status"] [data-state="offline"]')).toBeVisible(); };

/** The three figures of a row of a tax table, as the page writes them. */
export async function figures(row: Locator): Promise<string[]> {
  return [await row.locator('[data-col="net"]').innerText(), await row.locator('[data-col="tax"]').innerText(), await row.locator('[data-col="gross"]').innerText()];
}

export interface ServerBill { id: string; subtotal: number; total: number; taxTotal: number; taxIncludedTotal: number; roundingAdjustment: number; amountPaid: number; balance: number; status: string; taxSummary: { name: string; percent: number; isExempt: boolean; net: number; tax: number; gross: number }[]; payments: { amount: number; owedBack: number }[]; priceDifferences: { kind: string; amount: number; serverTotal: number; taken: number; status: string }[]; refundedTax: number; refundTaxes: { name: string; tax: number }[] }

/** The bill the server holds under that name: the figures that are the price of record. */
export async function serverBill(page: Page, label: string): Promise<ServerBill> {
  const list = (await api(page, 'GET', `/api/v1/orders?search=${encodeURIComponent(label)}&pageSize=20`)).body.result.items as { id: string; label: string | null }[];
  const found = list.find((o) => o.label === label);
  expect(found, `the server has a bill called ${label}`).toBeTruthy();
  return (await api(page, 'GET', `/api/v1/orders/${found!.id}`)).body.result as ServerBill;
}

export const readFigure = (text: string): number => Number(text.replace(/[^0-9.\-]/g, ''));
