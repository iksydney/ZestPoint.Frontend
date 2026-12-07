import { Page, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { PASSWORD, Registered } from './helpers';
import { ensureShift, makeBill } from './price-difference-helpers';
import { api } from './till-tax-helpers';

/** What the specs of a layby's slips share: a layby with payments on it, made through the API (the till and the Laybys screen have their own specs), and its cancellation on the Laybys screen. */

/** A layby with a customer on the bill and these cash payments taken on it (the person's own shift is started first when they have none: a payment needs one on every company). The item `Sofa` must exist. Answers the layby and its bill. */
export async function layby(page: Page, label: string, payments: readonly number[]): Promise<{ id: string; orderId: string }> {
  await ensureShift(page);
  const customer = await api(page, 'POST', '/api/v1/customers', { name: `Ada ${label}`, phone: `0803${Math.floor(1000000 + Math.random() * 8999999)}` });
  expect(customer.status, JSON.stringify(customer.body).slice(0, 200)).toBeLessThan(300);
  const orderId = await makeBill(page, label, [['Sofa', 1]]);
  const attached = await api(page, 'PUT', `/api/v1/orders/${orderId}/customer`, { customerId: customer.body.result.id, rowVersion: null });
  expect(attached.status, JSON.stringify(attached.body).slice(0, 200)).toBeLessThan(300);
  const started = await api(page, 'POST', '/api/v1/laybys', { orderId });
  expect(started.status, JSON.stringify(started.body).slice(0, 200)).toBeLessThan(300);
  for (const amount of payments) {
    const paid = await api(page, 'POST', `/api/v1/orders/${orderId}/payments`, { method: 'Cash', amount, tip: 0, cashTendered: amount, token: null, idempotencyKey: `lb-${randomUUID()}`, rowVersion: null });
    expect(paid.status, JSON.stringify(paid.body).slice(0, 200)).toBeLessThan(300);
  }
  return { id: started.body.result.id as string, orderId };
}

/** Cancels the layby of `Ada <label>` on the Laybys screen with the owner's typed password (the way a supervisor's details are typed). The slips window that a cancel with money back opens is left open. */
export async function cancelLayby(page: Page, owner: Registered, label: string, reason: string): Promise<void> {
  await page.goto('/app/pos/laybys');
  await page.getByTestId(`lb-cancel-Ada ${label}`).click();
  await page.getByTestId('lb-reason').fill(reason);
  await page.getByTestId('auth-mode-password').click();
  await page.getByTestId('auth-email').fill(owner.email);
  await page.getByTestId('auth-password').fill(PASSWORD);
  await page.getByTestId('lb-cancel-confirm').click();
}
