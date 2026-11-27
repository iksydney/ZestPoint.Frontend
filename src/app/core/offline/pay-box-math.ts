import type { PaymentMethod } from '../models/ops.model';
import { over2, round2, sum2, times2 } from './order-calc';

/**
 * The sums of the till's pay box: the amount to share out, what is left to share, the change, a tip typed in the box, an amount typed into one part of a split, a part taken away, and what part
 * of a payment goes to points or a gift card. Every figure is worked out in exact arithmetic (`order-calc.ts`, on `tax-math.ts`) and handed back as the number it prints as, so
 * 0.1 + 0.2 is 0.3 and a bill of 1,234.57 split in 3 or 7 parts adds up to 1,234.57 to the cent (constitution Hard stop 7; FND-265). The screen (`pos-billing.component.ts`) decides what to
 * show and what to send; the server checks every amount again and its figures are the ones of record.
 */

/** One part of a split payment: how it is paid, how much, and (cash) what was handed over or (card, transfer) its reference. */
export interface PayPart { readonly method: PaymentMethod; readonly amount: number; readonly tendered: number; readonly reference: string }

/** What the parts of a split must add up to: the balance, and the tip when one was typed. */
export const toAllocate = (balance: number, tip: number): number => sum2(balance, tip);

/** What the parts add up to. */
export const partsTotal = (parts: readonly PayPart[]): number => sum2(...parts.map((p) => p.amount));

/** Positive: still to share out. Negative: the parts are too much. Zero: they balance. */
export const splitLeft = (allocate: number, parts: readonly PayPart[]): number => sum2(allocate, ...parts.map((p) => -p.amount));

/** The change owed on a cash payment: what was handed over less the amount, never below nothing. */
export const changeOf = (tendered: number, amount: number): number => Math.max(0, sum2(tendered, -amount));

/** A tip as typed: a whole number of cents, and never negative or not a number. */
export const cleanTip = (typed: number): number => (Number.isFinite(typed) && typed > 0 ? round2(typed) : 0);

/** A single payment's amount after the tip typed with it changed from `oldTip` to `newTip`: the amount without the tip stays, the new tip is added to it. */
export function amountAfterTip(amount: number, oldTip: number, newTip: number): number {
  return sum2(Math.max(0, sum2(amount, -oldTip)), newTip);
}

/** The parts of a split after the tip changed: the last part takes the difference (and the cash handed over follows it, for a cash part); no part goes below nothing. */
export function partsAfterTip(parts: readonly PayPart[], oldTip: number, newTip: number): readonly PayPart[] {
  const change = sum2(newTip, -oldTip);
  return parts.map((p, n) => {
    if (n !== parts.length - 1) return p;
    const amount = Math.max(0, sum2(p.amount, change));
    return { ...p, amount, tendered: p.method === 'Cash' ? amount : p.tendered };
  });
}

/**
 * An amount typed into part `i`: the last part takes up the difference so the parts keep adding up, unless the last part is the one being typed, or that would make it negative (then
 * the line under the parts says how much is over or still to share).
 */
export function partsAfterTyping(parts: readonly PayPart[], i: number, typed: number, allocate: number): readonly PayPart[] {
  const amount = Number.isFinite(typed) && typed > 0 ? round2(typed) : 0;
  const next = parts.map((p, n) => (n === i ? { ...p, amount, tendered: p.method === 'Cash' ? amount : p.tendered } : p));
  const last = next.length - 1;
  if (i === last) return next;
  const rest = sum2(allocate, ...next.slice(0, last).map((p) => -p.amount));
  return rest < 0 ? next : next.map((p, n) => (n === last ? { ...p, amount: rest, tendered: p.method === 'Cash' ? rest : p.tendered } : p));
}

/** The parts after part `i` was taken away: the last part takes what it had. */
export function partsAfterRemoving(parts: readonly PayPart[], i: number): readonly PayPart[] {
  const gone = parts[i]?.amount ?? 0;
  const next = parts.filter((_, n) => n !== i);
  const last = next.length - 1;
  return next.map((p, n) => {
    if (n !== last) return p;
    const amount = sum2(p.amount, gone);
    return { ...p, amount, tendered: p.method === 'Cash' ? amount : p.tendered };
  });
}

/** How much of the payment goes to one method: its parts when the bill is split, else the amount when the single payment is by that method. */
export function amountBy(method: PaymentMethod, parts: readonly PayPart[], single: PaymentMethod, singleAmount: number): number {
  return parts.length ? sum2(...parts.filter((p) => p.method === method).map((p) => p.amount)) : single === method ? round2(singleAmount) : 0;
}

/** What a customer's points are worth in money. */
export const pointsWorth = (points: number, valueOfOne: number): number => times2(points, valueOfOne);

/** How many points a sum of money takes, at what one is worth (nothing when a point has no value). */
export const pointsFor = (amount: number, valueOfOne: number): number => over2(amount, valueOfOne);
