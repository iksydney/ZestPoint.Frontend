/**
 * The arithmetic of a purchase document, worked out live as the person types. It is the same arithmetic as the server's
 * (ZestPoint.Business/Domain/PurchaseMath.cs): both are checked against the same worked examples, and the server recomputes on save, so
 * what the screen shows is never a different answer from what is recorded. Money is rounded to two places once per figure, half away from zero.
 * Every figure is worked out in exact arithmetic (`tax-math.ts`, as the till's are) and handed back as the number it prints as, because a price times a quantity worked out in floating
 * point falls on the wrong side of a half cent (0.011 x 5 is 0.05499999999999999, and the server's decimal says 0.055 and rounds it up): constitution Hard stop 7, FND-274.
 */

import { ZERO, add, dec, div, fromCents, mul, num, round, sub, toCents } from './tax-math';
import type { Dec, Exact } from './tax-math';

export const TARE_TOLERANCE_PERCENT = 1.5;

const ONE = dec(1);
const HUNDRED = dec(100);

/** A whole number of cents as the number a screen holds. */
const asMoney = (cents: bigint): number => num(fromCents(cents));

/** A value rounded to `places` decimals, half away from zero, as the number it prints as. */
function placesOf(value: Exact, places: number): number {
  const scale = 10 ** places;
  return Number(round(mul(value, dec(scale)), 'HalfUp')) / scale;
}

/** `percent` read as the fraction it stands for (7.5 is 0.075). */
const percentOf = (percent: Dec): Exact => div(dec(percent), HUNDRED);

/** Rounds half away from zero to cents, exactly: 1.005 is 1.01 (the decimal the number prints as), as the server's decimal type sees it. */
export function round2(value: number): number {
  return asMoney(toCents(dec(value)));
}

export interface LineInput { quantity: number; unitCost: number; discountPercent: number; taxRatePercent: number }

export interface LineResult {
  /** Quantity x cost. */
  gross: number;
  discount: number;
  /** Gross less discount (still contains the tax when prices include tax). */
  net: number;
  tax: number;
  /** What is payable for the line. */
  total: number;
}

export function lineAmounts(l: LineInput, taxInclusive: boolean): LineResult {
  const gross = toCents(mul(dec(l.quantity), dec(l.unitCost)));
  const grossE = fromCents(gross);
  const discount = toCents(mul(grossE, percentOf(l.discountPercent)));
  const net = gross - discount;
  const netE = fromCents(net);
  if (taxInclusive) {
    // The tax is taken out of the net: net less what the net would have been without it.
    const tax = toCents(sub(netE, div(netE, add(ONE, percentOf(l.taxRatePercent)))));
    return { gross: asMoney(gross), discount: asMoney(discount), net: asMoney(net), tax: asMoney(tax), total: asMoney(net) };
  }
  const added = toCents(mul(netE, percentOf(l.taxRatePercent)));
  return { gross: asMoney(gross), discount: asMoney(discount), net: asMoney(net), tax: asMoney(added), total: asMoney(net + added) };
}

export interface Totals { subtotal: number; discount: number; netInward: number; tax: number; total: number }

export function sumLines(lines: readonly LineResult[]): Totals {
  const sum = (pick: (l: LineResult) => number): bigint => lines.reduce((total, l) => total + toCents(dec(pick(l))), 0n);
  const subtotal = sum((l) => l.gross);
  const discount = sum((l) => l.discount);
  return { subtotal: asMoney(subtotal), discount: asMoney(discount), netInward: asMoney(subtotal - discount), tax: asMoney(sum((l) => l.tax)), total: asMoney(sum((l) => l.total)) };
}

/** The cost per base unit stock is valued at: after the line discount, without tax, four decimals. */
export function netUnitCost(unitCost: number, discountPercent: number, taxRatePercent: number, taxInclusive: boolean): number {
  const afterDiscount = mul(dec(unitCost), sub(ONE, percentOf(discountPercent)));
  const exTax = taxInclusive ? div(afterDiscount, add(ONE, percentOf(taxRatePercent))) : afterDiscount;
  return placesOf(exTax, 4);
}

/** One delivery line as the dock values it. */
export interface ValuedLine { quantity: number; unitCost: number; discountPercent: number; taxRatePercent: number }

/**
 * What the goods that did not arrive are worth in credit: each short quantity at the line's cost after its discount, with the line's tax added unless the prices include it, added up
 * and rounded once.
 */
export function shortfallValue(rows: readonly ValuedLine[], taxInclusive: boolean): number {
  const total = rows.reduce((n, r) => add(n, mul(mul(dec(r.quantity), dec(r.unitCost)), mul(sub(ONE, percentOf(r.discountPercent)), taxInclusive ? ONE : add(ONE, percentOf(r.taxRatePercent))))), ZERO);
  return asMoney(toCents(total));
}

/** What the goods that were accepted are worth with their tax: each accepted quantity at the net unit cost stock is valued at (four decimals), times one plus the tax, added up and rounded once. */
export function acceptedValue(rows: readonly ValuedLine[], taxInclusive: boolean): number {
  const total = rows.reduce((n, r) => add(n, mul(mul(dec(r.quantity), dec(netUnitCost(r.unitCost, r.discountPercent, r.taxRatePercent, taxInclusive))), add(ONE, percentOf(r.taxRatePercent)))), ZERO);
  return asMoney(toCents(total));
}

/** Whether a weighed tare is close enough to the expected one; null when either is unknown. */
export function tareWithinTolerance(measuredGrams: number | null | undefined, expectedGrams: number | null | undefined): boolean | null {
  if (measuredGrams == null || expectedGrams == null || expectedGrams <= 0) return null;
  return (Math.abs(measuredGrams - expectedGrams) / expectedGrams) * 100 <= TARE_TOLERANCE_PERCENT;
}

/** Quantity from packs: a case of 12 ordered twice is 24 base units. */
export function quantityFromPacks(packCount: number, packSize: number): number {
  return placesOf(mul(dec(packCount), dec(packSize)), 4);
}
