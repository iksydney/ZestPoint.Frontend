import { Page, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { putSettings } from './controls-helpers';
import { api } from './till-tax-helpers';

/** What the specs of the second-person batch (W12) share: the company's second-person limit, a person who may confirm, and the stock of an item as the server holds it. Everything is done as whoever is signed in on the page. */

/** Sets the company's second-person limit (a number), or takes it away (null), as the settings screen does. */
export async function setSecondLimit(page: Page, limit: number | null): Promise<void> {
  const answer = await putSettings(page, limit === null ? { secondPersonLimit: null, clearSecondPersonLimit: true } : { secondPersonLimit: limit });
  expect(answer.status, JSON.stringify(answer.body).slice(0, 300)).toBe(200);
}

/** A custom role holding exactly `permissions` (plus the dashboard, so a person can sign in to something); answers its id. */
export async function roleOf(page: Page, name: string, permissions: readonly string[]): Promise<string> {
  const made = await api(page, 'POST', '/api/v1/roles', { name, description: null, permissions: ['dashboard.view', ...permissions] });
  expect(made.status, JSON.stringify(made.body).slice(0, 300)).toBeLessThan(300);
  return (made.body.result as { id: string }).id;
}

/** What the server holds for an item: its id, what is on hand and its average cost, by name. */
export async function itemFigures(page: Page, name: string): Promise<{ id: string; onHand: number; averageCost: number | null }> {
  const found = await api(page, 'GET', `/api/v1/inventory/items?search=${encodeURIComponent(name)}&pageSize=20`);
  const row = (found.body.result.items as { id: string; name: string; onHand: number; averageCost?: number | null }[]).find((i) => i.name === name);
  expect(row, `${name} is in the company's items`).toBeTruthy();
  return { id: row!.id, onHand: row!.onHand, averageCost: row!.averageCost ?? null };
}

/** The branch the signed-in person works at (the company's first). */
export async function firstBranchId(page: Page): Promise<string> {
  const branches = (await api(page, 'GET', '/api/v1/branches')).body.result as { id: string }[];
  expect(branches.length).toBeGreaterThan(0);
  return branches[0].id;
}

/** A supplier (goods without an order name one); answers its id. */
export async function makeSupplier(page: Page, name: string): Promise<string> {
  const made = await api(page, 'POST', '/api/v1/inventory/suppliers', { name, paymentTermsDays: 30, isActive: true });
  expect(made.status, JSON.stringify(made.body).slice(0, 300)).toBeLessThan(300);
  return (made.body.result as { id: string }).id;
}

/** Goods without an order, as the Goods without an order screen sends them: one line of `quantity` at `cost` for the item, booked in one step. Answers the server's answer (200 booked, 202 waiting). */
export async function bookDirect(page: Page, itemId: string, branchId: string, supplierId: string, quantity: number, cost: number): Promise<Awaited<ReturnType<typeof api>>> {
  return api(page, 'POST', '/api/v1/purchasing/direct-receipts', {
    order: { documentType: 'DirectConsignment', branchId, supplierId, taxInclusive: false, idempotencyKey: null, lines: [{ inventoryItemId: itemId, quantity, unitCost: cost, discountPercent: 0, taxRatePercent: 0 }] },
    receipt: { idempotencyKey: randomUUID(), lines: [{ purchaseOrderLineId: '00000000-0000-0000-0000-000000000000', acceptedQuantity: quantity, rejectedQuantity: 0 }] }
  });
}
