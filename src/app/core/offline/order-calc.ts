import type { LocalOrder, OrderLineDto } from '../models/ops.model';
import { STANDARD_ROUNDING, ZERO, add, calculateOrder, cmp, dec, div, fromCents, max, min, mul, num, sign, sub, toCents } from '../tax-math';
import type { Exact, LineInput, TaxContext } from '../tax-math';

/**
 * Local mirror of the server's OrderCalculator (ZestPoint.Service/Domain/OrderCalculator.cs). It exists ONLY so the POS can show
 * totals while offline; the server recomputes everything when the order syncs and its figures replace these.
 * Rounding: two decimals, half away from zero, once per figure. Every figure is worked out in exact arithmetic by `core/tax-math.ts` (constitution Hard stop 7: no floating
 * point for money); the numbers the screens hold are read as the decimals they print as, and handed back as the numbers those decimals print as.
 */

/** A whole number of cents as the number a screen holds. */
const money = (x: Exact): number => num(fromCents(toCents(x)));

/** The amount rounded to the cent, half away from zero, read as the decimal it prints as (1.005 is 1.01, as on the server). */
export const round2 = (value: number): number => money(dec(value));

/** `a` times `b`, to the cent, exactly (a price times a quantity or a unit's size). */
export const times2 = (a: number, b: number): number => money(mul(dec(a), dec(b)));

/** The sum of the amounts, to the cent, exactly. A taking away is a negative amount. */
export const sum2 = (...amounts: number[]): number => money(amounts.reduce((total, a) => add(total, dec(a)), ZERO));

/** `percent` of `amount`, to the cent, exactly. */
export const percentOf2 = (amount: number, percent: number): number => money(div(mul(dec(amount), dec(percent)), dec(100)));

/** One bill line as the tax maths takes it. A mixed package keeps the three shares of its price that follow other rules (the old kind of package: each share says what it is). */
function lineInputOf(l: OrderLineDto): LineInput {
  const p = l.package;
  return {
    unitPrice: l.unitPrice, modifierPerUnit: l.modifierTotal, quantity: l.quantity, discount: l.discountAmount,
    taxExempt: l.taxExempt ?? false, noOrderDiscount: l.blockDiscount ?? false,
    split: p?.mixed ? { exempt: p.splitExempt, noDiscount: p.splitNoDiscount, exemptNoDiscount: p.splitExemptNoDiscount } : null
  };
}

export function recalculate(order: LocalOrder): LocalOrder {
  // One rate and one mode for the whole bill, the standard rounding rule, the line's own tick for what is exempt: how the till has always worked.
  const context: TaxContext = { defaultName: order.taxName, defaultPercent: order.taxRatePercent, defaultInclusive: order.taxInclusive, rule: STANDARD_ROUNDING };
  const totals = calculateOrder(order.lines.filter((l) => l.status !== 'Voided').map(lineInputOf), order.orderDiscount, order.tipAmount, context);

  let next = 0;
  const lines: OrderLineDto[] = order.lines.map((l) => (l.status === 'Voided' ? { ...l, lineTotal: 0 } : { ...l, lineTotal: money(totals.lineTotals[next++]!) }));

  const total = fromCents(toCents(totals.total));
  const paid = dec(order.amountPaid);
  const editable = order.status === 'Open' || order.status === 'PartiallyPaid';
  let status = order.status;
  if (editable) status = sign(paid) <= 0 ? 'Open' : cmp(paid, total) >= 0 && sign(total) > 0 ? 'Paid' : 'PartiallyPaid';

  return {
    ...order,
    lines,
    subtotal: money(totals.subtotal),
    discountTotal: money(totals.lineDiscounts),
    orderDiscount: money(totals.orderDiscount),
    taxTotal: money(totals.tax),
    tipAmount: Math.max(0, order.tipAmount),
    total: num(total),
    balance: num(fromCents(toCents(max(ZERO, sub(total, paid))))),
    status
  };
}

/**
 * What the item's own discount takes off one unit sold at `unitPrice` (same rule as the server): the percentage, but never taking the
 * unit below its minimum price. `floor` is for the same unit: a case's floor is its singles' floor times what it holds, so for a case give
 * the singles' minimum price as `floor` and what the case holds as `floorSize`.
 */
export function itemDiscountPerUnit(unitPrice: number, percent: number, floor: number | null | undefined, floorSize = 1): number {
  if (!(percent > 0) || !(unitPrice > 0)) return 0;
  const price = dec(unitPrice);
  const unitFloor = floor == null ? ZERO : mul(dec(floor), dec(floorSize));
  const cents = (x: Exact): Exact => fromCents(toCents(x));
  return num(max(ZERO, min(cents(div(mul(price, dec(percent)), dec(100))), cents(sub(price, min(price, unitFloor))))));
}

/** The item's-own-discount part of a line's discount at a given quantity. */
export const itemDiscountOf = (line: OrderLineDto, quantity: number): number => times2(line.itemDiscountPerUnit ?? 0, quantity);

/**
 * Lines with the same key are the same thing at the same price, and the bill shows them as one row however many times the item was
 * added or sent. A serial-numbered unit is always a row of its own.
 */
export function lineKey(l: OrderLineDto): string {
  if (l.serialNumber) return l.id;
  return [
    l.productId, l.sellingUnitId ?? '', l.unitPrice, l.modifierTotal, l.itemDiscountPerUnit ?? 0, l.seat ?? '', l.notes ?? '',
    l.modifiers.map((m) => m.id).sort().join(','), (l.package?.contents ?? []).map((c) => `${c.name}:${c.quantity}`).join(',')
  ].join('|');
}

/** Splits an amount into equal shares that sum exactly to it (remainder cents go to the first shares). */
export function splitEvenly(amount: number, parts: number): number[] {
  if (!Number.isInteger(parts) || parts < 1) return [];
  const cents = toCents(dec(amount));
  const count = BigInt(parts);
  const base = cents / count;
  const remainder = cents % count;
  return Array.from({ length: parts }, (_, i) => num(fromCents(base + (BigInt(i) < remainder ? 1n : 0n))));
}
