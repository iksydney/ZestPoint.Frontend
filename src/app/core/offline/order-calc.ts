import type { LocalOrder, OrderLineDto } from '../models/ops.model';
import type { TaxSummaryRowDto } from '../models/tax.model';
import { ZERO, add, calculateOrder, cmp, dec, div, fromCents, max, min, mul, num, round, sign, sub, toCents } from '../tax-math';
import type { Exact, LineInput, TaxContext } from '../tax-math';
import { linePartsOf, roundingRuleOf, treatmentOf } from './till-tax';

/**
 * Local mirror of the server's OrderCalculator (ZestPoint.Service/Domain/OrderCalculator.cs). It exists ONLY so the POS can show
 * totals while offline; the server recomputes everything when the order syncs and its figures replace these.
 * Rounding: two decimals, half away from zero, once per figure. Every figure is worked out in exact arithmetic by `core/tax-math.ts` (constitution Hard stop 7: no floating
 * point for money); the numbers the screens hold are read as the decimals they print as, and handed back as the numbers those decimals print as.
 * A line is taxed at the rate it was added with (`line.tax`, copied from the catalogue; a line from before rates has none and takes the bill's own old rate), a package that has shares
 * by rate carries them as `package.parts`, and the bill is rounded by the rule it was opened under (`order.rounding`; the standard rule when it has none): the same inputs as the server's
 * `OrderCalculator`, so the figures are estimates that the server's own replace when the bill syncs.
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

/** `amount` divided by `by`, to two decimals, exactly (money into points at what a point is worth). Nothing for a `by` of 0 or less: 0. */
export const over2 = (amount: number, by: number): number => (sign(dec(by)) > 0 ? money(div(dec(amount), dec(by))) : 0);

/** Several prices times quantities added up, exactly, and rounded once to the cent (a package's parts, a basket): the products are not rounded one by one. */
export const sumOfProducts2 = (pairs: readonly (readonly [number, number])[]): number => money(pairs.reduce((total, [a, b]) => add(total, mul(dec(a), dec(b))), ZERO));

/** How far `price` is above `cost`, in percent to two decimals, exactly. Nothing when there is no cost to compare with (0 or less). */
export const markupPercent2 = (price: number, cost: number): number | null => (sign(dec(cost)) > 0 ? money(div(mul(sub(dec(price), dec(cost)), dec(100)), dec(cost))) : null);

/** What `cost` comes to with `percent` added, to the cent, exactly. */
export const priceAtMarkup2 = (cost: number, percent: number): number => money(mul(dec(cost), add(dec(1), div(dec(percent), dec(100)))));

/** `amount` divided by `by`, to four decimals (the places a unit cost has), exactly. Nothing for a `by` of 0 or less: 0. */
export const over4 = (amount: number, by: number): number =>
  (sign(dec(by)) > 0 ? Number(round(mul(div(dec(amount), dec(by)), dec(10000)), 'HalfUp')) / 10000 : 0);

/**
 * One bill line as the tax maths takes it: the rate it was added with (none for a line from before rates), the shares of a package by rate when it has them, and, for an old mixed package,
 * the three shares of its price that follow other rules (each share says what it is; the shares by rate win when both are there).
 */
function lineInputOf(l: OrderLineDto): LineInput {
  const p = l.package;
  return {
    unitPrice: l.unitPrice, modifierPerUnit: l.modifierTotal, quantity: l.quantity, discount: l.discountAmount,
    taxExempt: l.taxExempt ?? false, noOrderDiscount: l.blockDiscount ?? false,
    split: p?.mixed ? { exempt: p.splitExempt, noDiscount: p.splitNoDiscount, exemptNoDiscount: p.splitExemptNoDiscount } : null,
    tax: l.tax ? treatmentOf(l.tax) : null, parts: linePartsOf(p?.parts)
  };
}

/** The bill's tax by rate as the screens hold it (whole cents, the percentage as the number it prints as). */
const summaryOf = (rows: ReturnType<typeof calculateOrder>['summary']): TaxSummaryRowDto[] =>
  rows.map((r) => ({ rateId: r.rateId, name: r.name, percent: num(r.percent), isExempt: r.isExempt, net: money(r.net), tax: money(r.tax), gross: money(r.gross) }));

export function recalculate(order: LocalOrder): LocalOrder {
  // The bill's own old rate and mode are what a line from before rates is taxed at; a line with its own rate takes that. The rule is the branch's, as it was when the bill was opened.
  const context: TaxContext = { defaultName: order.taxName, defaultPercent: order.taxRatePercent, defaultInclusive: order.taxInclusive, rule: roundingRuleOf(order.rounding) };
  const totals = calculateOrder(order.lines.filter((l) => l.status !== 'Voided').map(lineInputOf), order.orderDiscount, order.tipAmount, context);

  let next = 0;
  const lines: OrderLineDto[] = order.lines.map((l) => (l.status === 'Voided' ? { ...l, lineTotal: 0 } : { ...l, lineTotal: money(totals.lineTotals[next++]!) }));

  const total = fromCents(toCents(totals.total));
  // A shortfall a manager forgave counts as paid, as it does on the server.
  const paid = dec(order.amountPaid);
  const covered = add(paid, dec(order.writtenOff ?? 0));
  const editable = order.status === 'Open' || order.status === 'PartiallyPaid';
  let status = order.status;
  if (editable) status = sign(paid) <= 0 ? 'Open' : cmp(covered, total) >= 0 && sign(total) > 0 ? 'Paid' : 'PartiallyPaid';

  return {
    ...order,
    lines,
    subtotal: money(totals.subtotal),
    discountTotal: money(totals.lineDiscounts),
    orderDiscount: money(totals.orderDiscount),
    taxTotal: money(totals.tax),
    taxIncludedTotal: money(totals.taxIncluded),
    roundingAdjustment: money(totals.roundingAdjustment),
    taxSummary: summaryOf(totals.summary),
    tipAmount: Math.max(0, order.tipAmount),
    total: num(total),
    balance: num(fromCents(toCents(max(ZERO, sub(total, covered))))),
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
 * Lines with the same key are the same thing at the same price and the same tax, and the bill shows them as one row however many times the item was
 * added or sent. A serial-numbered unit is always a row of its own.
 */
export function lineKey(l: OrderLineDto): string {
  if (l.serialNumber) return l.id;
  return [
    l.productId, l.sellingUnitId ?? '', l.unitPrice, l.modifierTotal, l.itemDiscountPerUnit ?? 0, l.seat ?? '', l.notes ?? '',
    l.modifiers.map((m) => m.id).sort().join(','), (l.package?.contents ?? []).map((c) => `${c.name}:${c.quantity}`).join(','),
    // Two lines taxed differently (the rate changed between two adds) are never one row, as on the receipt.
    l.tax ? `${l.tax.rateId ?? l.tax.name}:${l.tax.isExempt ? 'exempt' : l.tax.percent}:${l.tax.inclusive}` : ''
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
