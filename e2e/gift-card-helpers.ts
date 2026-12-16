import { Page, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { ensureShift, headBranch } from './price-difference-helpers';
import { api } from './till-tax-helpers';

/**
 * What the specs of the gift card batch (W11: a card sale refunded, a lost card reissued at the till) share: a card sold and paid for through the API on the signed-in person's own shift, the code the
 * server showed once, and the number of the bill that sold it (what My Sales lists it under). The till's own selling is tested in gift-cards.spec.ts; these specs are about what comes after.
 */

export interface SoldCard {
  /** The bill that sold the card. */
  orderId: string;
  /** The bill's number, as My Sales and the refund buttons show it. */
  bill: number;
  /** The one payment on the bill. */
  payment: string;
  /** The card's id and number, for the Gift Cards screen and the server. */
  cardId: string;
  number: number;
  /** The code, shown once at the sale: 16 characters in groups of four. */
  code: string;
  amount: number;
}

/** Sells a card worth `amount` and takes the money in cash, as the signed-in person (who must be allowed to sell and take payments). Answers what the sale made. */
export async function sellCard(page: Page, amount: number, recipient = 'Bola Ade'): Promise<SoldCard> {
  await ensureShift(page);
  const orderId = randomUUID();
  const started = await api(page, 'POST', '/api/v1/orders/gift-card-sale', { orderId, branchId: await headBranch(page), amount, recipientName: recipient });
  expect(started.status, JSON.stringify(started.body).slice(0, 300)).toBeLessThan(300);
  const paid = await api(page, 'POST', `/api/v1/orders/${orderId}/payments`, { method: 'Cash', amount, tip: 0, cashTendered: amount, token: null, idempotencyKey: `pay-${randomUUID()}`, rowVersion: null });
  expect(paid.status, JSON.stringify(paid.body).slice(0, 300)).toBeLessThan(300);
  const issued = (paid.body.result.issuedGiftCards as { id: string; number: number; code: string }[] | null)?.[0];
  expect(issued, 'the payment issued the card and showed its code once').toBeTruthy();
  const bill = (await api(page, 'GET', `/api/v1/orders/${orderId}`)).body.result as { number: number; payments: { id: string }[] };
  return { orderId, bill: bill.number, payment: bill.payments[0]!.id, cardId: issued!.id, number: issued!.number, code: issued!.code, amount };
}

/** The refund route of a bill's payment, as the screen uses it: the ordinary one, or the one a manager's details approve. */
export const refundRoute = (card: SoldCard, authorised = false): string => `/api/v1/orders/${card.orderId}/payments/${card.payment}/refunds${authorised ? '/authorised' : ''}`;

/** The card as the Gift Cards report holds it (its state and balance), asked of the server. */
export async function cardOf(page: Page, card: SoldCard): Promise<{ state: string; balance: number; cancelReason: string | null; cancelledByName: string | null; replacedByNumber: number | null }> {
  const got = await api(page, 'GET', `/api/v1/gift-cards/${card.cardId}`);
  expect(got.status, JSON.stringify(got.body).slice(0, 200)).toBe(200);
  return got.body.result;
}

/** What the holder would see checking the card with no sign-in (the public balance page's own call). */
export async function publicState(page: Page, code: string): Promise<{ state: string; balance: number } | null> {
  const got = await api(page, 'POST', '/api/v1/public/gift-cards/balance', { code });
  return got.status === 200 ? got.body.result : null;
}
