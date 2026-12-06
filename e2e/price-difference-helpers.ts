import { Page, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { api } from './till-tax-helpers';

/**
 * What the specs of the Sales Tax Report and Offline Price Differences share: bills made through the API (the till has its own specs), a cash payment replayed the way a till that was offline
 * sends it (`POST api/v1/sync`, the route that marks a payment as replayed, so the server keeps the cash whole), and an open shift for the signed-in owner. Everything is done as whoever is
 * signed in on the page (their own session), against the throw-away database.
 */

export interface BillFigures { id: string; number: number; label: string | null; status: string; total: number; amountPaid: number; balance: number; writtenOff: number; priceDifferences: { id: string; kind: string; amount: number; status: string; clearedHow: string | null }[] }

export async function headBranch(page: Page): Promise<string> {
  const branches = (await api(page, 'GET', '/api/v1/branches')).body.result as { id: string; isHeadOffice: boolean }[];
  return branches.find((b) => b.isHeadOffice)!.id;
}

/** The id of a menu item by its name (an item made through the stock card is also a product the till sells). */
export async function productId(page: Page, name: string): Promise<string> {
  const found = (await api(page, 'GET', `/api/v1/catalog/products?search=${encodeURIComponent(name)}&pageSize=20`)).body.result.items as { id: string; name: string }[];
  const product = found.find((p) => p.name === name);
  expect(product, `the menu has ${name}`).toBeTruthy();
  return product!.id;
}

/** An open bill with these lines (item name and quantity), made through the API; answers the bill's id. */
export async function makeBill(page: Page, label: string, lines: readonly (readonly [string, number])[]): Promise<string> {
  const id = randomUUID();
  const made = await api(page, 'POST', '/api/v1/orders', { id, branchId: await headBranch(page), kind: 'Tab', label });
  expect(made.status, JSON.stringify(made.body).slice(0, 200)).toBeLessThan(300);
  for (const [name, quantity] of lines) {
    const added = await api(page, 'POST', `/api/v1/orders/${id}/lines`, { id: randomUUID(), productId: await productId(page, name), quantity, modifierIds: [] });
    expect(added.status, JSON.stringify(added.body).slice(0, 200)).toBeLessThan(300);
  }
  return id;
}

export async function billOf(page: Page, id: string): Promise<BillFigures> {
  return (await api(page, 'GET', `/api/v1/orders/${id}`)).body.result as BillFigures;
}

/**
 * The cash payment a till that was offline sends when its connection returns: through the sync, with what the till showed as the bill's total (`totalSeen`). The server keeps all the cash
 * and, when the till's total was not the server's, records a price difference. A payment needs the person's own open shift on every company (backend commit 472547b: the rule is on for every company),
 * so the person starts one first when they have none (their drawer is where the cash goes).
 */
export async function takeCashOffline(page: Page, orderId: string, amount: number, totalSeen: number | null): Promise<{ outcome: string; message: string | null }> {
  await ensureShift(page);
  const sent = await api(page, 'POST', '/api/v1/sync', {
    operations: [{ clientOperationId: randomUUID(), kind: 'payment.cash', payload: { orderId, method: 'Cash', amount, tip: 0, cashTendered: amount, totalSeen, idempotencyKey: `off-${randomUUID()}` } }]
  });
  expect(sent.status, JSON.stringify(sent.body).slice(0, 300)).toBe(200);
  return sent.body.result.results[0] as { outcome: string; message: string | null };
}

/** The signed-in owner starts a shift with a counted float of 0 (through the API; the shift box has its own specs). Answers the shift's id. */
export async function openShift(page: Page): Promise<string> {
  const opened = await api(page, 'POST', '/api/v1/pos/shifts/open', { id: randomUUID(), branchId: await headBranch(page), openingFloat: 0, openingFloatConfirmed: true });
  expect(opened.status, JSON.stringify(opened.body).slice(0, 200)).toBeLessThan(300);
  return opened.body.result.id as string;
}

/** The signed-in person has an open shift: the one they have, or a new one with a counted float of 0. */
export async function ensureShift(page: Page): Promise<void> {
  const current = await api(page, 'GET', '/api/v1/pos/shifts/current');
  if (current.status === 200 && current.body.result && current.body.result.status === 'Open') return;
  await openShift(page);
}

/** What the open shift expects to find in its drawer now. */
export async function expectedCash(page: Page): Promise<number> {
  return (await api(page, 'GET', '/api/v1/pos/shifts/current')).body.result.cash.expectedCash as number;
}

/** The figures of one cell of a table row, as the page writes them, read as a number ("$1,040.00" and "1,040.00" are 1040). */
export const figure = (text: string): number => Number(text.replace(/[^0-9.\-]/g, ''));
