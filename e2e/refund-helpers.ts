import { Page, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { choose, openPos } from './helpers';
import { ensureShift, makeBill } from './price-difference-helpers';
import { api } from './till-tax-helpers';

/** What the specs of the refund slip and of the reports after a refund share: the slip as the server sends it, a paid bill made through the API, the refund window, staff with a PIN, and the beans of the demonstration data. */

export const fmt = (n: number): string => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const cents = (n: number): number => Math.round(n * 100);

export interface Slip {
  id: string; number: number; refundId: string; orderNumber: number; amount: number; goods: number; tax: number; tip: number; taxByRate: { name: string; percent: number; tax: number }[];
  method: string; howItWentBack: string; refundedBy: string; approvedBy: string | null; billTotal: number; refundedSoFar: number; shareToken: string | null; linkSwitchedOff: boolean; reason: string | null;
}
export interface RefundAnswer { id: string; refundSlip: Slip | null; refundSlips: Slip[] }

/** The slip the server answered a refund with, as the page read it (set the waiter before the click that sends the refund). */
export const refundAnswer = (page: Page): Promise<RefundAnswer> =>
  page.waitForResponse((r) => /\/payments\/[0-9a-f-]{36}\/refunds\/authorised$/.test(r.url()) && r.request().method() === 'POST').then(async (r) => ((await r.json()) as { result: RefundAnswer }).result);

/** A paid bill made through the API (the till has its own specs): its id and its first payment's id. */
export async function paidBill(page: Page, label: string, lines: readonly (readonly [string, number])[], tip: number): Promise<{ id: string; payment: string; total: number }> {
  await ensureShift(page);   // a payment needs the person's own open shift on every company (backend commit 472547b)
  const id = await makeBill(page, label, lines);
  const total = ((await api(page, 'GET', `/api/v1/orders/${id}`)).body.result as { total: number }).total;
  const paid = await api(page, 'POST', `/api/v1/orders/${id}/payments`, { method: 'Cash', amount: total + tip, tip, cashTendered: total + tip, token: null, idempotencyKey: `pay-${randomUUID()}`, rowVersion: null });
  expect(paid.status, JSON.stringify(paid.body).slice(0, 200)).toBeLessThan(300);
  const bill = (await api(page, 'GET', `/api/v1/orders/${id}`)).body.result as { payments: { id: string }[] };
  return { id, payment: bill.payments[0]!.id, total };
}

/** Opens the refund window of the bill in My Sales that carries this label. */
export async function openRefund(page: Page, label: string, staff?: string): Promise<void> {
  await page.goto('/app/pos/my-sales');
  if (staff) await choose(page, 'filter-staff', staff);
  await page.getByTestId('filter-search').fill(label);
  await page.getByTestId('filter-apply').click();
  await page.locator('[data-testid^="sale-refund-"], [data-testid^="sale-slips-"]').first().click();
  await expect(page.getByTestId('refund-dialog')).toBeVisible();
}

export async function addPinStaff(page: Page, name: string, roleKey: string, pin: string): Promise<string> {
  await page.goto('/app/staff');
  await page.getByTestId('add-staff').click();
  await page.getByTestId('new-name').fill(name);
  await page.getByTestId('new-pin').fill(pin);
  await page.getByTestId(`new-role-${roleKey}`).check();
  await page.getByTestId('create-staff').click();
  const code = (await page.getByTestId('staff-added-code').innerText()).trim();
  await page.getByTestId('staff-added-done').click();
  return code;
}

export async function pinSignIn(page: Page, slug: string, code: string, pin: string): Promise<void> {
  await page.goto('/login');
  await page.getByTestId('login-slug').fill(slug);
  await page.getByTestId('mode-pin').click();
  await page.getByTestId('login-code').fill(code);
  await page.getByTestId('login-pin').fill(pin);
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(/\/app\/(dashboard|pos)/);
}

/** The company's demonstration data (Demo Canned Beans at 900) and a bill of so many tins at the till, paid in cash on the person's own shift. */
export async function seedBeans(page: Page): Promise<void> {
  await page.goto('/app/settings/operations');
  await page.getByTestId('seed-demo').click();
  await expect(page.getByTestId('demo-msg')).toContainText(/loaded|already/i);
}

export async function sellBeans(page: Page, label: string, count: number): Promise<void> {
  await openPos(page);
  await expect(page.getByTestId('product-grid')).toContainText('Demo Canned Beans');
  await page.getByTestId('new-bill').click();
  await page.getByTestId('nb-label').fill(label);
  await page.getByTestId('nb-create').click();
  await expect(page.getByTestId('current-bill')).toContainText(label);
  for (let i = 0; i < count; i++) await page.getByTestId('product-Demo Canned Beans').click();
  await expect(page.getByTestId('line-Demo Canned Beans').getByTestId('line-qty')).toHaveValue(String(count));
  await page.getByTestId('pay').click();
  await page.getByTestId('pay-confirm').click();
  await expect(page.getByTestId('bill-status')).toHaveText('Paid');
  await expect(page.getByTestId('refund-open')).toBeVisible({ timeout: 30_000 });   // the till offers Refund only for a bill the server has (FND-212, FND-236)
  await expect(page.getByTestId('sync-pending')).toHaveCount(0, { timeout: 30_000 });
}
