import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { LocalOrder, OrderLineDto } from '../src/app/core/models/ops.model';
import { itemDiscountPerUnit, recalculate, round2, splitEvenly, sum2, times2, percentOf2 } from '../src/app/core/offline/order-calc';
import {
  ALLOWED_TOTAL_UNITS, EXEMPT_TREATMENT, STANDARD_ROUNDING, ZERO, add, calculateOrder, calculateTax, cmp, dec, div, eq, floor, isAllowedTotalUnit, legacyContext, mul, nextChange, num,
  percentAt, round, show, sign, sub, toCents
} from '../src/app/core/tax-math';
import type { Exact, LineInput, RoundingBasis, RoundingMode, TaxBill, TaxLine, TaxRoundingRule, TaxTreatment, TaxVersionFact } from '../src/app/core/tax-math';

/**
 * The tax maths of the website's till (FND-032, work package 6), as pure arithmetic: no browser, no server, in the style of `food-cost-price.spec.ts`.
 *
 * `src/app/core/tax-math.ts` is the website's copy of the backend's exact tax engine (Ratio, TaxMath, OrderCalculator, TaxRateRules) and `order-calc.ts` (the till's offline bill maths)
 * runs on it. This spec proves three things:
 *  1. Every bill and every rate-version case of the SHARED FILE `e2e/data/tax-worked-examples.json` comes out as written, field by field (the backend and the phone run the same file).
 *     That file MIRRORS the backend's `ZestPoint.Tests/TestData/tax-worked-examples.json` BYTE FOR BYTE and must be kept in sync with it (its own `comment` says so); the parity test
 *     below fails when the two differ.
 *  2. A company that changes nothing gets the totals it always had: the till's `recalculate` agrees with the shared file on every old-style bill, and with 100,000 random old-style
 *     bills against the old formula (copied below unchanged from the commit before this change, floating point and all) and against an independent exact-arithmetic oracle.
 *  3. The sums hold for any bill: net + tax = gross on every row, the rows make the bill, whole cents, the total a multiple of the unit.
 */

// ---- the shared file ---------------------------------------------------------------------------------------------------------------------------------

interface JsonTax { id?: string | null; name: string; percent: string; inclusive: boolean; exempt: boolean }
interface JsonPart { tax: JsonTax | null; amount: string; noDiscount: boolean }
interface JsonSplit { exempt: string; noDiscount: string; exemptNoDiscount: string }
interface JsonLine {
  unitPrice: string; modifier: string; qty: string; discount: string; blockDiscount: boolean; tax: JsonTax | null;
  taxExemptLegacy?: boolean; split?: JsonSplit; parts?: JsonPart[] | null;
}
interface JsonGroup { name: string; percent: string; exempt: boolean; inclusive: boolean; net: string; tax: string; gross: string }
interface JsonRow { name: string; percent: string; exempt: boolean; net: string; tax: string; gross: string }
interface JsonCase {
  id: string; note: string;
  rule: { taxBasis: RoundingBasis; taxMode: RoundingMode; totalUnit: string; totalMode: RoundingMode };
  default: { name: string; percent: string; inclusive: boolean };
  lines: JsonLine[]; orderDiscount: string; tip: string; giftCard: string;
  expect: {
    subtotal: string; lineDiscounts: string; orderDiscount: string; taxTotal: string; taxIncluded: string; roundingAdjustment: string; total: string; lineTotals: string[];
    groups: JsonGroup[]; summary: JsonRow[]; summaryTotals: { net: string; tax: string; gross: string };
  };
}
interface JsonVersion { from: string; percent: string | null; cancelled: boolean; created?: string }
interface JsonRateCase {
  id: string; note: string; at: string; company: JsonVersion[]; branch: JsonVersion[] | null;
  expect: { percent: string; fromBranch: boolean; next: { from: string; percent: string } | null };
}
interface Examples { schema: number; comment: string; cases: JsonCase[]; rateCases: JsonRateCase[] }

const OWN_COPY = join(__dirname, 'data', 'tax-worked-examples.json');
const examples = JSON.parse(readFileSync(OWN_COPY, 'utf8')) as Examples;

/** The file names rates by short text ("std"); the maths wants an id. The same text gives the same id the backend's test gives it (an MD5 read as a .NET Guid), so ties between rates sort alike. */
function idOf(text: string): string {
  const b = createHash('md5').update(text, 'utf8').digest();
  const hex = (...at: number[]): string => at.map((i) => b[i]!.toString(16).padStart(2, '0')).join('');
  return `${hex(3, 2, 1, 0)}-${hex(5, 4)}-${hex(7, 6)}-${hex(8, 9)}-${hex(10, 11, 12, 13, 14, 15)}`;
}

const treatmentOf = (t: JsonTax | null): TaxTreatment | null =>
  t === null ? null : { rateId: typeof t.id === 'string' ? idOf(t.id) : null, name: t.name, percent: t.percent, inclusive: t.inclusive, isExempt: t.exempt };

const lineOf = (l: JsonLine): LineInput => ({
  unitPrice: l.unitPrice, modifierPerUnit: l.modifier, quantity: l.qty, discount: l.discount, taxExempt: l.taxExemptLegacy ?? false, noOrderDiscount: l.blockDiscount,
  split: l.split ?? null, tax: treatmentOf(l.tax), parts: l.parts ? l.parts.map((p) => ({ tax: treatmentOf(p.tax), amount: p.amount, noDiscount: p.noDiscount })) : null
});

const ruleOf = (r: JsonCase['rule']): TaxRoundingRule => ({ basis: r.taxBasis, taxMode: r.taxMode, totalUnit: r.totalUnit, totalMode: r.totalMode });

/** An exact figure as text, for a message (a fraction that is not a decimal is shown as a fraction). */
function text(x: Exact): string {
  try { return show(x); } catch { return `${x.n}/${x.d}`; }
}

function same(label: string, actual: Exact, expected: string): void {
  expect(eq(actual, dec(expected)), `${label}: got ${text(actual)}, the file says ${expected}`).toBe(true);
}

const utc = (iso: string): number => Date.parse(iso);

test.describe('The tax maths: the shared worked examples (pure checks, no browser)', () => {
  test('the shared file has the cases the design lists, and every id is different', () => {
    const ids = examples.cases.map((c) => c.id);
    expect(examples.schema).toBe(1);
    expect(ids.length).toBeGreaterThanOrEqual(100);
    expect(new Set(ids).size).toBe(ids.length);
    for (const must of ['legacy-anchor', 'perbill-three-lines', 'perline-three-lines', 'mixed-bill', 'discount-and-tip', 'mixed-package-hamper', 'split-drift-whole-perbill', 'gift-card-bill',
      'legacy-tick-and-split', 'branch-company-percent', 'branch-own-percent', 'rate-change-mid-bill', 'old-line-meets-new-line']) expect(ids).toContain(must);
    expect(ids.some((id) => id.startsWith('tax-mode-'))).toBe(true);
    expect(ids.some((id) => id.startsWith('total-rounding-'))).toBe(true);
    expect(ids.some((id) => id.startsWith('generated-'))).toBe(true);
    expect(examples.rateCases.length).toBeGreaterThanOrEqual(10);
  });

  for (const c of examples.cases) {
    test(`bill: ${c.id}`, () => {
      const got = calculateOrder(c.lines.map(lineOf), c.orderDiscount, c.tip, { defaultName: c.default.name, defaultPercent: c.default.percent, defaultInclusive: c.default.inclusive, rule: ruleOf(c.rule) }, c.giftCard);
      const want = c.expect;
      same('subtotal', got.subtotal, want.subtotal);
      same('lineDiscounts', got.lineDiscounts, want.lineDiscounts);
      same('orderDiscount', got.orderDiscount, want.orderDiscount);
      same('taxTotal', got.taxTotal, want.taxTotal);
      same('tax', got.tax, want.taxTotal);
      same('taxIncluded', got.taxIncluded, want.taxIncluded);
      same('roundingAdjustment', got.roundingAdjustment, want.roundingAdjustment);
      same('total', got.total, want.total);
      expect(got.lineTotals.length).toBe(want.lineTotals.length);
      want.lineTotals.forEach((t, i) => same(`lineTotals[${i}]`, got.lineTotals[i]!, t));

      expect(got.groups.length, `groups: got ${got.groups.map((g) => g.name).join(', ')}`).toBe(want.groups.length);
      want.groups.forEach((g, i) => {
        const r = got.groups[i]!;
        expect(r.name, `groups[${i}].name`).toBe(g.name);
        same(`groups[${i}].percent`, r.percent, g.percent);
        expect(r.isExempt, `groups[${i}].exempt`).toBe(g.exempt);
        expect(r.inclusive, `groups[${i}].inclusive`).toBe(g.inclusive);
        same(`groups[${i}].net`, r.net, g.net);
        same(`groups[${i}].tax`, r.tax, g.tax);
        same(`groups[${i}].gross`, r.gross, g.gross);
      });

      expect(got.summary.length, `summary: got ${got.summary.map((s) => s.name).join(', ')}`).toBe(want.summary.length);
      want.summary.forEach((row, i) => {
        const r = got.summary[i]!;
        expect(r.name, `summary[${i}].name`).toBe(row.name);
        same(`summary[${i}].percent`, r.percent, row.percent);
        expect(r.isExempt, `summary[${i}].exempt`).toBe(row.exempt);
        same(`summary[${i}].net`, r.net, row.net);
        same(`summary[${i}].tax`, r.tax, row.tax);
        same(`summary[${i}].gross`, r.gross, row.gross);
      });
      same('summaryTotals.net', got.summary.reduce((s, r) => add(s, r.net), ZERO), want.summaryTotals.net);
      same('summaryTotals.tax', got.summary.reduce((s, r) => add(s, r.tax), ZERO), want.summaryTotals.tax);
      same('summaryTotals.gross', got.summary.reduce((s, r) => add(s, r.gross), ZERO), want.summaryTotals.gross);
    });
  }

  const versions = (list: JsonVersion[] | null): TaxVersionFact[] =>
    (list ?? []).map((v) => {
      const created = utc(v.created ?? v.from);
      return { effectiveFromUtc: utc(v.from), percent: v.percent, cancelledAtUtc: v.cancelled ? created : null, createdAtUtc: created };
    });

  for (const c of examples.rateCases) {
    test(`which percentage applies: ${c.id}`, () => {
      const company = versions(c.company);
      const branch = c.branch === null ? null : versions(c.branch);
      const at = utc(c.at);
      const got = percentAt(company, branch, at);
      same('percent', got.percent, c.expect.percent);
      expect(got.fromBranch, 'fromBranch').toBe(c.expect.fromBranch);
      const next = nextChange(company, branch, at);
      if (c.expect.next === null) expect(next, 'next change').toBeNull();
      else {
        expect(next, 'next change').not.toBeNull();
        expect(next!.fromUtc, 'next change starts').toBe(utc(c.expect.next.from));
        same('next change percent', next!.percent, c.expect.next.percent);
      }
    });
  }
});

test.describe('The shared file is the backend file (parity)', () => {
  test('the website copy equals the backend copy, byte for byte once the line endings are the same', () => {
    // The backend repo is the sibling of this one (ZestPoint.Frontend and ZestPoint are side by side). A scratch copy of the website, or a machine with only this repo, has no sibling:
    // the check then says so and is skipped rather than passing without having looked. ZESTPOINT_BACKEND_DIR names the backend repo folder when it is somewhere else.
    const backend = join(process.env['ZESTPOINT_BACKEND_DIR'] || resolve(__dirname, '..', '..', 'ZestPoint'), 'ZestPoint.Tests', 'TestData', 'tax-worked-examples.json');
    test.skip(!existsSync(backend), `The backend's tax-worked-examples.json was not found at ${backend}, so the website's copy was not compared with it. Set ZESTPOINT_BACKEND_DIR to the backend repo folder.`);
    const lines = (file: string): string[] => readFileSync(file, 'utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n').split('\n');
    const theirs = lines(backend);
    const ours = lines(OWN_COPY);
    const at = theirs.findIndex((l, i) => l !== ours[i]);
    const differs = at >= 0 || theirs.length !== ours.length;
    expect(differs, differs ? `e2e/data/tax-worked-examples.json differs from the backend's file from line ${(at >= 0 ? at : Math.min(theirs.length, ours.length)) + 1}: copy the backend's file again (and the phone's) so the three agree.` : '').toBe(false);
  });
});

// ---- exact numbers -----------------------------------------------------------------------------------------------------------------------------------

test.describe('Exact numbers (pure checks, no browser)', () => {
  test('a decimal is read as the decimal it prints as, never by multiplying doubles', () => {
    expect(show(dec(1.005))).toBe('1.005');
    expect(show(dec(0.3))).toBe('0.30');
    expect(show(dec('7.50'))).toBe('7.50');
    expect(show(dec(-0.07))).toBe('-0.07');
    expect(show(dec(1e-7))).toBe('0.0000001');
    expect(show(dec(1.5e21))).toBe('1500000000000000000000.00');
    expect(show(dec('.5'))).toBe('0.50');
    expect(show(dec('5.'))).toBe('5.00');
    expect(eq(dec('7.5'), dec('7.50'))).toBe(true);
    expect(eq(add(dec(0.1), dec(0.2)), dec(0.3))).toBe(true);   // a double sum of these is 0.30000000000000004
    expect(eq(mul(dec(1.1), dec(3)), dec('3.3'))).toBe(true);    // 3.3000000000000003 in doubles
  });

  test('a figure that is not a figure is refused, not carried on as NaN', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) expect(() => dec(bad)).toThrow(RangeError);
    for (const bad of ['', ' ', 'abc', '1,5', '1.2.3', '--1', '1e', '1e999', '.']) expect(() => dec(bad), `"${bad}"`).toThrow(RangeError);
  });

  test('a fraction keeps every digit, and compares and divides exactly', () => {
    const third = div(dec(1), dec(3));
    expect(eq(add(add(third, third), third), dec(1))).toBe(true);
    expect(cmp(div(dec(1), dec(3)), div(dec(1), dec(2)))).toBe(-1);
    expect(cmp(div(dec(-1), dec(2)), div(dec(-1), dec(3)))).toBe(-1);
    expect(() => div(dec(1), ZERO)).toThrow(RangeError);
    expect(() => show(third)).toThrow(RangeError);   // a third has no finite decimal form: it is never shown as a made-up one
    expect(sign(dec('-0.01'))).toBe(-1);
    expect(floor(div(dec(5), dec(2)))).toBe(2n);
    expect(floor(div(dec(-5), dec(2)))).toBe(-3n);
    expect(floor(div(dec(-4), dec(2)))).toBe(-2n);
  });

  const MODES: [string, RoundingMode, bigint][] = [
    ['0.5', 'HalfUp', 1n], ['0.5', 'HalfEven', 0n], ['1.5', 'HalfEven', 2n], ['2.5', 'HalfEven', 2n], ['2.5', 'HalfUp', 3n], ['2.5', 'Down', 2n], ['2.5', 'Up', 3n], ['2.4999', 'HalfUp', 2n],
    ['2.0001', 'Up', 3n], ['2', 'Up', 2n], ['2.9999', 'Down', 2n], ['-0.5', 'HalfUp', -1n], ['-2.5', 'HalfEven', -2n], ['-2.5', 'Down', -2n], ['-2.1', 'Up', -3n]
  ];
  for (const [value, mode, expected] of MODES) {
    test(`${value} rounded ${mode} is ${expected}`, () => expect(round(dec(value), mode)).toBe(expected));
  }

  test('an unknown rounding mode or a rounding unit of nothing is refused, not guessed', () => {
    expect(() => round(dec(1), 'Sideways' as RoundingMode)).toThrow(RangeError);
    expect(() => calculateTax({ lines: [], orderDiscount: 0, tip: 0, giftCard: 0, rule: { ...STANDARD_ROUNDING, totalUnit: 0 } })).toThrow(RangeError);
  });

  test('only the five units a branch may choose are allowed', () => {
    for (const u of ALLOWED_TOTAL_UNITS) expect(isAllowedTotalUnit(u)).toBe(true);
    for (const u of [0, -0.05, 0.02, 0.25, 2, 0.001]) expect(isAllowedTotalUnit(u), String(u)).toBe(false);
    expect(isAllowedTotalUnit(0.05)).toBe(true);
    expect(isAllowedTotalUnit('1')).toBe(true);
  });
});

// ---- the till's money helpers --------------------------------------------------------------------------------------------------------------------------

test.describe('The till money helpers (pure checks, no browser)', () => {
  test('a half cent rounds away from zero from the decimal it prints as, large or small', () => {
    expect(round2(1.005)).toBe(1.01);          // 1.005 * 100 is 100.49999999999999 in doubles
    expect(round2(2.675)).toBe(2.68);
    expect(round2(-1.005)).toBe(-1.01);
    expect(round2(1234.565)).toBe(1234.57);    // the old nudge of one epsilon is lost from 2.56 up (the double spacing there is wider than the nudge)
    expect(round2(0.004)).toBe(0);
    expect(Object.is(round2(-0.004), 0)).toBe(true);   // never minus zero
    expect(round2(10)).toBe(10);
  });

  test('a product, a sum and a percentage are worked out exactly and then rounded once', () => {
    expect(times2(0.35, 0.3)).toBe(0.11);      // 0.105 exactly, rounded half up (0.35 * 0.3 is also 0.105 in doubles; 0.011 * 5 is the one that is 0.05499999999999999)
    expect(times2(10.5, 3)).toBe(31.5);
    expect(sum2(0.1, 0.2)).toBe(0.3);
    expect(sum2(0.3, -0.1)).toBe(0.2);
    expect(sum2()).toBe(0);
    expect(percentOf2(200, 7.5)).toBe(15);
    expect(percentOf2(1.1, 7.5)).toBe(0.08);   // 0.0825
    expect(percentOf2(0.1, 12.5)).toBe(0.01);  // 0.0125
    expect(() => times2(Number.NaN, 2)).toThrow(RangeError);
  });

  test('an amount is split into shares that add up to it, the odd cents to the first shares', () => {
    expect(splitEvenly(10, 3)).toEqual([3.34, 3.33, 3.33]);
    expect(splitEvenly(0.01, 3)).toEqual([0.01, 0, 0]);
    expect(splitEvenly(100, 4)).toEqual([25, 25, 25, 25]);
    expect(splitEvenly(1.005, 2)).toEqual([0.51, 0.5]);
    expect(splitEvenly(5, 0)).toEqual([]);
    for (const [amount, parts] of [[19.99, 7], [0.07, 5], [1234.56, 9]] as const) expect(sum2(...splitEvenly(amount, parts))).toBe(amount);
  });

  test('the item discount is the percentage, never taking the unit below its minimum price', () => {
    expect(itemDiscountPerUnit(100, 10, null)).toBe(10);
    expect(itemDiscountPerUnit(100, 10, 95)).toBe(5);        // only 5 of room above the minimum
    expect(itemDiscountPerUnit(100, 10, 120)).toBe(0);       // already below the minimum
    expect(itemDiscountPerUnit(240, 10, 95, 2)).toBe(24);    // a case of 2: its minimum is 190, there is room
    expect(itemDiscountPerUnit(200, 10, 95, 2)).toBe(10);    // the case's minimum is 190
    expect(itemDiscountPerUnit(0.35, 30, null)).toBe(0.11);  // 0.105 exactly
    expect(itemDiscountPerUnit(100, 0, null)).toBe(0);
    expect(itemDiscountPerUnit(0, 10, null)).toBe(0);
    expect(itemDiscountPerUnit(100, Number.NaN, null)).toBe(0);
  });
});

// ---- the till's order against the shared file ----------------------------------------------------------------------------------------------------------

const emptyOrder = (): LocalOrder => ({
  id: 'o', branchId: 'b', number: 0, kind: 'Tab', status: 'Open', label: null, tableLabel: null, customerName: null, notes: null, ownerMembershipId: 'm', ownerName: null, taxName: 'Tax',
  taxRatePercent: 0, taxInclusive: false, currencyCode: 'USD', subtotal: 0, discountTotal: 0, orderDiscount: 0, taxTotal: 0, tipAmount: 0, total: 0, amountPaid: 0, refundedTotal: 0, balance: 0,
  openedAtUtc: '2026-01-01T00:00:00Z', closedAtUtc: null, mergedIntoOrderId: null, lines: [], payments: [], hasPendingVoids: false, rowVersion: '', pendingSync: false, numberPending: false
});

interface BillLine {
  unitPrice: number; modifierTotal: number; quantity: number; discountAmount: number; taxExempt: boolean; blockDiscount: boolean; split: { exempt: number; noDiscount: number; exemptNoDiscount: number } | null;
  voided?: boolean;
}

function dtoLine(i: number, l: BillLine): OrderLineDto {
  return {
    id: `l${i}`, productId: `p${i}`, productName: `Item ${i}`, unitPrice: l.unitPrice, quantity: l.quantity, seat: null, notes: null, modifiers: [], modifierTotal: l.modifierTotal,
    discountAmount: l.discountAmount, lineTotal: 0, status: l.voided ? 'Voided' : 'Active', taxExempt: l.taxExempt, blockDiscount: l.blockDiscount, confirmed: false, voidReason: null, voidPending: false,
    package: l.split ? { contents: [], mixed: true, splitExempt: l.split.exempt, splitNoDiscount: l.split.noDiscount, splitExemptNoDiscount: l.split.exemptNoDiscount } : null
  };
}

function orderOf(lines: BillLine[], orderDiscount: number, tip: number, rate: number, inclusive: boolean, amountPaid = 0, status: LocalOrder['status'] = 'Open'): LocalOrder {
  return { ...emptyOrder(), taxRatePercent: rate, taxInclusive: inclusive, orderDiscount, tipAmount: tip, amountPaid, status, lines: lines.map((l, i) => dtoLine(i, l)) };
}

/**
 * The till's order maths as it was before this change (src/app/core/offline/order-calc.ts at e610f55), COPIED UNCHANGED, floating point and all (only the names are changed). It is the
 * oracle for "a company that changes nothing gets the same totals".
 */
const oldRound2 = (value: number): number => {
  const sign = value < 0 ? -1 : 1;
  return (sign * Math.round(Math.abs(value) * 100 + Number.EPSILON * 100)) / 100;
};

function oldRecalculate(order: LocalOrder): LocalOrder {
  const round2 = oldRound2;
  let subtotal = 0;
  let lineDiscounts = 0;
  // What a whole-bill discount may be taken from (items that do not block discounts), and how much of that is taxable.
  let discountable = 0;
  let taxableDiscountable = 0;
  let taxableFixed = 0;
  const lines: OrderLineDto[] = order.lines.map((l) => {
    if (l.status === 'Voided') return { ...l, lineTotal: 0 };
    const gross = round2((l.unitPrice + l.modifierTotal) * l.quantity);
    let discount = Math.min(Math.max(0, l.discountAmount), gross);
    if (l.package?.mixed) {
      // A mixed package: each part of its price keeps the rule of the item it came from (same rule as the server).
      const both = Math.min(gross, round2(l.package.splitExemptNoDiscount * l.quantity));
      const fixedPart = Math.min(gross - both, round2(l.package.splitNoDiscount * l.quantity));
      const exempt = Math.min(gross - both - fixedPart, round2(l.package.splitExempt * l.quantity));
      const ordinary = gross - both - fixedPart - exempt;
      const open = ordinary + exempt;
      discount = Math.min(discount, open);
      subtotal += gross;
      lineDiscounts += discount;
      taxableFixed += fixedPart;
      discountable += open - discount;
      taxableDiscountable += open === 0 ? 0 : ordinary - (discount * ordinary) / open;
      return { ...l, lineTotal: round2(gross - discount) };
    }
    subtotal += gross;
    lineDiscounts += discount;
    if (l.blockDiscount) { if (!l.taxExempt) taxableFixed += gross - discount; }
    else {
      discountable += gross - discount;
      if (!l.taxExempt) taxableDiscountable += gross - discount;
    }
    return { ...l, lineTotal: round2(gross - discount) };
  });

  const net = subtotal - lineDiscounts;
  const orderDiscount = Math.min(Math.max(0, order.orderDiscount), discountable);
  const netAfter = net - orderDiscount;
  const tip = Math.max(0, order.tipAmount);

  // Tax on the taxable lines only; the whole-bill discount is shared in proportion (same rule as the server).
  const taxable = taxableFixed + (discountable === 0 ? 0 : taxableDiscountable === discountable ? discountable - orderDiscount : (taxableDiscountable * (discountable - orderDiscount)) / discountable);

  let tax: number;
  let total: number;
  if (order.taxInclusive) {
    tax = order.taxRatePercent <= 0 ? 0 : round2((taxable * order.taxRatePercent) / (100 + order.taxRatePercent));
    total = netAfter + tip;
  } else {
    tax = round2((taxable * order.taxRatePercent) / 100);
    total = netAfter + tax + tip;
  }

  const amountPaid = order.amountPaid;
  const editable = order.status === 'Open' || order.status === 'PartiallyPaid';
  let status = order.status;
  if (editable) status = amountPaid <= 0 ? 'Open' : amountPaid >= total && total > 0 ? 'Paid' : 'PartiallyPaid';

  return {
    ...order,
    lines,
    subtotal: round2(subtotal),
    discountTotal: round2(lineDiscounts),
    orderDiscount: round2(orderDiscount),
    taxTotal: tax,
    tipAmount: tip,
    total: round2(total),
    balance: Math.max(0, round2(total - amountPaid)),
    status
  };
}

/** What `recalculate` is compared on: every figure it writes, and the status and every line total. */
const figures = (o: LocalOrder): (number | string)[] => [o.subtotal, o.discountTotal, o.orderDiscount, o.taxTotal, o.tipAmount, o.total, o.balance, o.status, ...o.lines.map((l) => l.lineTotal)];
const figureNames = ['subtotal', 'discountTotal', 'orderDiscount', 'taxTotal', 'tipAmount', 'total', 'balance', 'status'];

const isStandard = (r: JsonCase['rule']): boolean => r.taxBasis === 'PerBill' && r.taxMode === 'HalfUp' && Number(r.totalUnit) === 0.01 && r.totalMode === 'HalfUp';
/** An old-style bill: no line has a rate of its own, no package has parts, the standard rule, no gift card: what the till could always do. */
const oldStyle = examples.cases.filter((c) => isStandard(c.rule) && Number(c.giftCard) === 0 && c.lines.every((l) => l.tax === null && !l.parts));

const billLineOf = (l: JsonLine): BillLine => ({
  unitPrice: Number(l.unitPrice), modifierTotal: Number(l.modifier), quantity: Number(l.qty), discountAmount: Number(l.discount), taxExempt: l.taxExemptLegacy ?? false, blockDiscount: l.blockDiscount,
  split: l.split ? { exempt: Number(l.split.exempt), noDiscount: Number(l.split.noDiscount), exemptNoDiscount: Number(l.split.exemptNoDiscount) } : null
});

test.describe('The till order maths against the old-style bills of the shared file (pure checks, no browser)', () => {
  test('the shared file has old-style bills to check', () => {
    expect(oldStyle.length).toBeGreaterThanOrEqual(3);
    expect(oldStyle.map((c) => c.id)).toEqual(expect.arrayContaining(['legacy-anchor', 'legacy-tick-and-split', 'legacy-inclusive-with-tick']));
  });

  for (const c of oldStyle) {
    test(`recalculate: ${c.id} is what the file says, and what the old formula gave`, () => {
      const order = orderOf(c.lines.map(billLineOf), Number(c.orderDiscount), Number(c.tip), Number(c.default.percent), c.default.inclusive);
      const now = recalculate(order);
      const want = c.expect;
      expect(now.subtotal, 'subtotal').toBe(Number(want.subtotal));
      expect(now.discountTotal, 'discountTotal').toBe(Number(want.lineDiscounts));
      expect(now.orderDiscount, 'orderDiscount').toBe(Number(want.orderDiscount));
      expect(now.taxTotal, 'taxTotal').toBe(Number(want.taxTotal));
      expect(now.total, 'total').toBe(Number(want.total));
      expect(now.balance, 'balance').toBe(Number(want.total));
      expect(now.lines.map((l) => l.lineTotal), 'lineTotals').toEqual(want.lineTotals.map(Number));
      expect(now.status).toBe('Open');
      expect(figures(now), 'the figures the till wrote before this change').toEqual(figures(oldRecalculate(order)));
    });
  }

  test('a voided line is out of the bill, a bill with nothing on it is 0, and a payment moves the status', () => {
    const lines: BillLine[] = [
      { unitPrice: 10, modifierTotal: 0, quantity: 2, discountAmount: 0, taxExempt: false, blockDiscount: false, split: null },
      { unitPrice: 99, modifierTotal: 0, quantity: 1, discountAmount: 0, taxExempt: false, blockDiscount: false, split: null, voided: true }
    ];
    const open = recalculate(orderOf(lines, 0, 0, 10, false));
    expect([open.subtotal, open.taxTotal, open.total, open.balance, open.status]).toEqual([20, 2, 22, 22, 'Open']);
    expect(open.lines.map((l) => l.lineTotal)).toEqual([20, 0]);
    expect(recalculate(orderOf([], 0, 0, 10, false)).total).toBe(0);
    const part = recalculate(orderOf(lines, 0, 0, 10, false, 10));
    expect([part.status, part.balance]).toEqual(['PartiallyPaid', 12]);
    const exact = recalculate(orderOf(lines, 0, 0, 10, false, 22));
    expect([exact.status, exact.balance]).toEqual(['Paid', 0]);
    const over = recalculate(orderOf(lines, 0, 0, 10, false, 30));
    expect([over.status, over.balance]).toEqual(['Paid', 0]);
    // A bill that is not open any more keeps its status.
    expect(recalculate(orderOf(lines, 0, 0, 10, false, 0, 'Voided')).status).toBe('Voided');
    // A bill with nothing to pay is never "Paid" by a payment of nothing, and a negative tip is no tip.
    expect(recalculate(orderOf([], 0, -5, 10, false)).tipAmount).toBe(0);
  });

  test('1.5 of an item at 2.01 is 3.02 as on the server, where the old floating formula gave 3.01', () => {
    const line: BillLine = { unitPrice: 2.01, modifierTotal: 0, quantity: 1.5, discountAmount: 0, taxExempt: false, blockDiscount: false, split: null };
    const order = orderOf([line], 0, 0, 0, false);
    expect(oldRecalculate(order).subtotal).toBe(3.01);   // 2.01 * 1.5 is 3.0149999999999997 in doubles: the half cent was lost
    const now = recalculate(order);
    expect([now.subtotal, now.total, now.lines[0]!.lineTotal]).toEqual([3.02, 3.02, 3.02]);
  });

  test('a bill paid exactly is Paid, where the old floating formula called 0.1 + 0.2 paid with 0.3 a part payment', () => {
    const lines: BillLine[] = [0.1, 0.2].map((unitPrice) => ({ unitPrice, modifierTotal: 0, quantity: 1, discountAmount: 0, taxExempt: false, blockDiscount: false, split: null }));
    const order = orderOf(lines, 0, 0, 0, false, 0.3);
    expect(oldRecalculate(order).status).toBe('PartiallyPaid');   // 0.1 + 0.2 is 0.30000000000000004, more than the 0.3 that was paid, while the balance showed 0
    const now = recalculate(order);
    expect([now.total, now.balance, now.status]).toEqual([0.3, 0, 'Paid']);
  });

  test('a figure that is not a figure stops the sum instead of showing NaN', () => {
    const bad: BillLine = { unitPrice: 10, modifierTotal: 0, quantity: Number.NaN, discountAmount: 0, taxExempt: false, blockDiscount: false, split: null };
    expect(() => recalculate(orderOf([bad], 0, 0, 10, false))).toThrow(RangeError);
  });
});

// ---- random bills ------------------------------------------------------------------------------------------------------------------------------------------

/** A seeded generator (mulberry32), so a failure can be run again. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Random {
  private readonly next: () => number;
  constructor(seed: number) { this.next = seeded(seed); }
  chance(p: number): boolean { return this.next() < p; }
  /** A whole number from `low` up to but not including `high`. */
  int(low: number, high: number): number { return low + Math.floor(this.next() * (high - low)); }
  pick<T>(list: readonly T[]): T { return list[this.int(0, list.length)]!; }
}

const RATES: readonly number[] = [0, 0.5, 3, 5, 7.5, 10, 12.5, 15, 20, 33.33];
/** Quantities in thousandths: 1, 1, 2, 3, 0.5, 1.5, 2.25, 0.333, 12. */
const QUANTITIES: readonly number[] = [1000, 1000, 2000, 3000, 500, 1500, 2250, 333, 12000];

/** Whole cents, written in integers only so the generator never does a sum in doubles: `part` percent of `cents`, half up. */
const percentOfCents = (cents: number, part: number): number => Math.floor((cents * part + 50) / 100);
/** (price + modifier) x quantity in cents, half up, in integers. */
const grossCents = (price: number, modifier: number, thousandths: number): number => Math.floor(((price + modifier) * thousandths + 500) / 1000);

/** A bill as whole numbers: cents, thousandths of a unit and ten-thousandths of a percent: the independent oracle works on these and never sees a double. */
interface RawLine { price: number; modifier: number; qtyMilli: number; discount: number; exempt: boolean; block: boolean; voided: boolean; split: { exempt: number; noDiscount: number; both: number } | null }
interface RawBill { lines: RawLine[]; orderDiscount: number; tip: number; rateHundredths: number; inclusive: boolean }

function randomOldStyleBill(r: Random): RawBill {
  const lines: RawLine[] = [];
  const n = r.int(1, 8);
  let estimate = 0;
  for (let i = 0; i < n; i++) {
    const price = r.int(5, 300000);
    const qtyMilli = r.pick(QUANTITIES);
    const modifier = r.chance(0.2) ? r.int(1, 500) : 0;
    const gross = grossCents(price, modifier, qtyMilli);
    estimate += gross;
    const discount = r.chance(0.25) ? percentOfCents(gross, r.int(0, 131)) : 0;
    const split = r.chance(0.15) ? { exempt: percentOfCents(price, r.int(0, 41)), noDiscount: percentOfCents(price, r.int(0, 31)), both: percentOfCents(price, r.int(0, 21)) } : null;
    lines.push({ price, modifier, qtyMilli, discount, exempt: r.chance(0.25), block: r.chance(0.15), voided: r.chance(0.05), split });
  }
  return {
    lines, orderDiscount: r.chance(0.35) ? percentOfCents(estimate, r.int(0, 131)) : 0, tip: r.chance(0.3) ? r.int(0, 5000) : 0, rateHundredths: Math.round(r.pick(RATES) * 100), inclusive: r.chance(0.4)
  };
}

const cents2 = (c: number): number => c / 100;   // whole cents as the number the server would have sent (the nearest double to the decimal, as JSON.parse reads it)

function toOrder(b: RawBill, amountPaid = 0): LocalOrder {
  return orderOf(
    b.lines.map((l) => ({
      unitPrice: cents2(l.price), modifierTotal: cents2(l.modifier), quantity: l.qtyMilli / 1000, discountAmount: cents2(l.discount), taxExempt: l.exempt, blockDiscount: l.block, voided: l.voided,
      split: l.split ? { exempt: cents2(l.split.exempt), noDiscount: cents2(l.split.noDiscount), exemptNoDiscount: cents2(l.split.both) } : null
    })),
    cents2(b.orderDiscount), cents2(b.tip), b.rateHundredths / 100, b.inclusive, amountPaid
  );
}

// An independent exact oracle: the old formula in fractions of whole numbers, with no code of tax-math.ts in it.
type Q = readonly [bigint, bigint];   // numerator and denominator (above zero), not reduced
const q = (n: number | bigint, d: number | bigint = 1): Q => [BigInt(n), BigInt(d)];
const qAdd = (a: Q, b: Q): Q => [a[0] * b[1] + b[0] * a[1], a[1] * b[1]];
const qSub = (a: Q, b: Q): Q => [a[0] * b[1] - b[0] * a[1], a[1] * b[1]];
const qMul = (a: Q, b: Q): Q => [a[0] * b[0], a[1] * b[1]];
const qDiv = (a: Q, b: Q): Q => (b[0] < 0n ? [-a[0] * b[1], -a[1] * b[0]] : [a[0] * b[1], a[1] * b[0]]);
const qCmp = (a: Q, b: Q): number => { const x = a[0] * b[1]; const y = b[0] * a[1]; return x < y ? -1 : x > y ? 1 : 0; };
const qMin = (a: Q, b: Q): Q => (qCmp(a, b) <= 0 ? a : b);
const qMax = (a: Q, b: Q): Q => (qCmp(a, b) >= 0 ? a : b);
/** How many roundings fell exactly half way, so a run can say that it reached the cases where a rounding decision matters. */
let halfWayRoundings = 0;
/** Whole cents (as a fraction of 100 cents) from an amount held in cents, half up. */
const qRound = (a: Q): Q => {
  const abs = a[0] < 0n ? -a[0] : a[0];
  let whole = abs / a[1];
  const twice = (abs % a[1]) * 2n;
  if (twice === a[1]) halfWayRoundings++;
  if (twice >= a[1]) whole += 1n;
  return [a[0] < 0n ? -whole : whole, 1n];
};

interface Oracle { subtotal: bigint; lineDiscounts: bigint; orderDiscount: bigint; tax: bigint; total: bigint; lineTotals: bigint[] }

/** OrderCalculator before rates (the backend's old formula, line for line), on amounts in cents. */
function oracleOld(b: RawBill): Oracle {
  const live = b.lines.filter((l) => !l.voided);
  const lineTotals: bigint[] = [];
  let subtotal = q(0), lineDiscounts = q(0), discountable = q(0), taxableDiscountable = q(0), taxableFixed = q(0);
  for (const l of live) {
    const gross = qRound(q(BigInt(l.price + l.modifier) * BigInt(l.qtyMilli), 1000));
    let discount = qMin(qMax(q(0), q(l.discount)), gross);
    if (l.split) {
      const times = (cents: number): Q => qRound(q(BigInt(cents) * BigInt(l.qtyMilli), 1000));
      const both = qMin(gross, times(l.split.both));
      const fixedPart = qMin(qSub(gross, both), times(l.split.noDiscount));
      const exempt = qMin(qSub(qSub(gross, both), fixedPart), times(l.split.exempt));
      const ordinary = qSub(qSub(qSub(gross, both), fixedPart), exempt);
      const open = qAdd(ordinary, exempt);
      discount = qMin(discount, open);
      subtotal = qAdd(subtotal, gross);
      lineDiscounts = qAdd(lineDiscounts, discount);
      lineTotals.push(qSub(gross, discount)[0] / qSub(gross, discount)[1]);
      taxableFixed = qAdd(taxableFixed, fixedPart);
      discountable = qAdd(discountable, qSub(open, discount));
      if (open[0] !== 0n) taxableDiscountable = qAdd(taxableDiscountable, qSub(ordinary, qDiv(qMul(discount, ordinary), open)));
      continue;
    }
    subtotal = qAdd(subtotal, gross);
    lineDiscounts = qAdd(lineDiscounts, discount);
    lineTotals.push(qSub(gross, discount)[0] / qSub(gross, discount)[1]);
    const kept = qSub(gross, discount);
    if (l.block) { if (!l.exempt) taxableFixed = qAdd(taxableFixed, kept); }
    else {
      discountable = qAdd(discountable, kept);
      if (!l.exempt) taxableDiscountable = qAdd(taxableDiscountable, kept);
    }
  }
  const orderDisc = qMin(qMax(q(0), q(b.orderDiscount)), discountable);
  const netAfter = qSub(qSub(subtotal, lineDiscounts), orderDisc);
  const share = discountable[0] === 0n ? q(0) : qCmp(taxableDiscountable, discountable) === 0 ? qSub(discountable, orderDisc) : qDiv(qMul(taxableDiscountable, qSub(discountable, orderDisc)), discountable);
  const taxable = qAdd(taxableFixed, share);
  const rate = q(b.rateHundredths, 100);
  const tip = q(Math.max(0, b.tip));
  let tax: Q;
  let total: Q;
  if (b.inclusive) {
    tax = b.rateHundredths <= 0 ? q(0) : qRound(qDiv(qMul(taxable, rate), qAdd(q(100), rate)));
    total = qAdd(netAfter, tip);
  } else {
    tax = qRound(qDiv(qMul(taxable, rate), q(100)));
    total = qAdd(qAdd(netAfter, tax), tip);
  }
  const whole = (a: Q): bigint => qRound(a)[0];
  return { subtotal: whole(subtotal), lineDiscounts: whole(lineDiscounts), orderDiscount: whole(orderDisc), tax: whole(tax), total: whole(total), lineTotals };
}

const cents = (x: Exact): bigint => toCents(x);
const centsOf = (n: number): bigint => toCents(dec(n));

test.describe('Random old-style bills (pure checks, no browser)', () => {
  test('100,000 random old-style bills come out as the old formula, and exactly as the independent oracle (seeded)', async () => {
    test.setTimeout(900_000);
    const r = new Random(20261126);
    const wrongNow: string[] = [];
    const oldDiffers: string[] = [];
    const byFigure = new Map<string, number>();
    halfWayRoundings = 0;
    for (let i = 0; i < 100_000; i++) {
      const bill = randomOldStyleBill(r);
      const oracle = oracleOld(bill);
      // A third of the bills have something paid on them: the exact total, a cent under it, a cent over it, or any amount, so the status is tried on its edge.
      const total = Number(oracle.total);
      const paid = r.chance(0.3) ? Math.max(0, r.pick([total, total - 1, total + 1, r.int(0, Math.floor(total * 1.2) + 2)])) : 0;
      const order = toOrder(bill, cents2(paid));
      const now = recalculate(order);

      // The new till figures are the exact answer of the old formula, every time.
      const status = paid <= 0 ? 'Open' : paid >= total && total > 0 ? 'Paid' : 'PartiallyPaid';
      const exactOk = centsOf(now.subtotal) === oracle.subtotal && centsOf(now.discountTotal) === oracle.lineDiscounts && centsOf(now.orderDiscount) === oracle.orderDiscount
        && centsOf(now.taxTotal) === oracle.tax && centsOf(now.total) === oracle.total && now.status === status && centsOf(now.balance) === BigInt(Math.max(0, total - paid))
        && now.lines.filter((l) => l.status !== 'Voided').every((l, k) => centsOf(l.lineTotal) === oracle.lineTotals[k]);
      if (!exactOk) { wrongNow.push(`#${i}: ${JSON.stringify(bill)} paid ${paid}: now tax ${now.taxTotal} total ${now.total} ${now.status}, exact tax ${oracle.tax} total ${oracle.total} ${status}`); continue; }

      const old = oldRecalculate(order);
      const a = figures(now);
      const b = figures(old);
      if (a.some((v, k) => v !== b[k])) {
        const at = a.findIndex((v, k) => v !== b[k]);
        oldDiffers.push(`#${i}: ${at < figureNames.length ? figureNames[at] : `line ${at - figureNames.length}`} now ${a[at]} old ${b[at]}; rate ${bill.rateHundredths / 100} inclusive ${bill.inclusive}; ${JSON.stringify(bill)}`);
        a.forEach((v, k) => { if (v !== b[k]) { const name = k < figureNames.length ? figureNames[k]! : 'lineTotal'; byFigure.set(name, (byFigure.get(name) ?? 0) + 1); } });
      }
    }
    const summary = `${oldDiffers.length} of 100000 bills; by figure (a bill can differ in several): ${[...byFigure].map(([k, v]) => `${k} ${v}`).join(', ')}; ${halfWayRoundings} roundings fell exactly half way`;
    expect(wrongNow.length, `${wrongNow.length} of 100000 bills are not the exact answer. The first: ${wrongNow.slice(0, 3).join(' | ')}`).toBe(0);
    // The sample must reach the bills where a rounding decision matters (a figure exactly half way between two cents); a generator that stopped doing so would prove less.
    expect(halfWayRoundings, 'roundings that fell exactly half way').toBeGreaterThan(10_000);
    // Where the old floating formula and the exact answer differ, the exact one is the one the server gives. They are reported, not hidden (see the finding logged for them).
    test.info().annotations.push({ type: 'old floating formula differs from the exact answer', description: summary });
    console.log(`TAXW1 old floating formula: ${summary}. The first: ${oldDiffers.slice(0, 3).join(' | ')}`);
  });
});

// ---- random bills with rates of their own -------------------------------------------------------------------------------------------------------------------

const POOL: readonly TaxTreatment[] = [
  { rateId: idOf('std'), name: 'Std', percent: '7.5', inclusive: false, isExempt: false }, { rateId: idOf('std'), name: 'Std', percent: '7.5', inclusive: true, isExempt: false },
  { rateId: idOf('zero'), name: 'Zero', percent: '0', inclusive: false, isExempt: false }, { rateId: idOf('zero'), name: 'Zero', percent: '0', inclusive: true, isExempt: false },
  { rateId: idOf('exempt'), name: 'Exempt', percent: '0', inclusive: false, isExempt: true }, { rateId: idOf('lux'), name: 'Lux', percent: '15', inclusive: true, isExempt: false },
  { rateId: idOf('svc'), name: 'Service', percent: '12.5', inclusive: false, isExempt: false }, { rateId: idOf('gst'), name: 'GST', percent: '5', inclusive: true, isExempt: false }
];
const UNITS: readonly string[] = ['0.01', '0.05', '0.10', '0.50', '1.00'];
const MODE_LIST: readonly RoundingMode[] = ['HalfUp', 'HalfEven', 'Down', 'Up'];

/** Whole cents as the decimal text the server would send. */
const centsText = (c: number): string => (c / 100).toFixed(2);

function randomNewBill(r: Random, rule?: TaxRoundingRule): TaxBill {
  const lines: TaxLine[] = [];
  let estimate = 0;
  const n = r.int(1, 8);
  for (let i = 0; i < n; i++) {
    const price = r.int(5, 300000);
    const qtyMilli = r.pick(QUANTITIES);
    const modifier = r.chance(0.2) ? r.int(1, 500) : 0;
    const gross = grossCents(price, modifier, qtyMilli);
    estimate += gross;
    const discount = r.chance(0.25) ? percentOfCents(gross, r.int(0, 131)) : 0;
    const parts = r.chance(0.25)
      ? Array.from({ length: r.int(1, 4) }, () => ({ tax: r.chance(0.2) ? null : r.pick(POOL), amount: centsText(percentOfCents(price, r.int(5, 46))), noDiscount: r.chance(0.3) }))
      : null;
    lines.push({ unitPrice: centsText(price), modifierPerUnit: centsText(modifier), quantity: (qtyMilli / 1000).toString(), discount: centsText(discount), blockOrderDiscount: r.chance(0.15), tax: r.pick(POOL), parts });
  }
  const chosen = rule ?? (r.chance(0.4) ? STANDARD_ROUNDING : { basis: (r.chance(0.5) ? 'PerBill' : 'PerLine') as RoundingBasis, taxMode: r.pick(MODE_LIST), totalUnit: r.pick(UNITS), totalMode: r.pick(MODE_LIST) });
  return {
    lines, orderDiscount: r.chance(0.35) ? centsText(percentOfCents(estimate, r.int(0, 131))) : '0', tip: r.chance(0.3) ? centsText(r.int(0, 5000)) : '0', giftCard: r.chance(0.05) ? centsText(r.int(100, 20000)) : '0', rule: chosen
  };
}

/**
 * What failed in a loop over thousands of bills. One `expect` for each figure of each bill would cost minutes; the loop checks plainly, keeps the first few messages, and the test
 * expects the list to be empty, so a failure still names the bills.
 */
class Problems {
  readonly first: string[] = [];
  count = 0;
  check(ok: boolean, what: () => string): void {
    if (ok) return;
    this.count++;
    if (this.first.length < 5) this.first.push(what());
  }
  expectNone(): void {
    expect(this.first, `${this.count} problems`).toEqual([]);
  }
}

const wholeCents = (x: Exact): boolean => eq(mul(x, dec(100)), dec(floor(mul(x, dec(100))).toString()));
const sumOf = (list: readonly Exact[]): Exact => list.reduce((s, x) => add(s, x), ZERO);

test.describe('Random bills with rates of their own (pure checks, no browser)', () => {
  test('a bill always adds up: net + tax = gross on every row, the rows make the bill, the cents are whole and the total is a multiple of the unit (20,000 seeded bills)', () => {
    test.setTimeout(600_000);
    const r = new Random(7);
    const p = new Problems();
    for (let i = 0; i < 20_000; i++) {
      const bill = randomNewBill(r);
      const t = calculateTax(bill);
      const net = sub(sub(t.subtotal, t.lineDiscounts), t.orderDiscount);
      const fail = (what: string) => (): string => `bill #${i}: ${what}`;

      for (const g of t.groups) {
        p.check(eq(g.gross, add(g.net, g.tax)), fail('net + tax is not gross'));
        p.check(wholeCents(g.net) && wholeCents(g.tax) && wholeCents(g.gross), fail('a figure is not in whole cents'));
        if (g.isExempt || sign(g.percent) === 0) { p.check(sign(g.tax) === 0, fail('a group with no rate charged tax')); p.check(!g.inclusive, fail('a group with no rate has a mode')); }
      }
      // What each group shows adds up to the net after discounts (an inclusive group shows its gross, an exclusive its net), whatever the rounding.
      p.check(eq(net, sumOf(t.groups.map((g) => (g.inclusive ? g.gross : g.net)))), fail('the groups do not make the net'));
      p.check(eq(t.taxTotal, sumOf(t.groups.map((g) => g.tax))), fail('taxTotal'));
      p.check(eq(t.taxIncluded, sumOf(t.groups.filter((g) => g.inclusive).map((g) => g.tax))), fail('taxIncluded'));
      p.check(eq(t.taxTotal, sumOf(t.summary.map((s) => s.tax))), fail('summary tax'));
      // The rows of the summary add up to what is payable before the rounding of the total, tip and gift card.
      const before = add(net, sub(t.taxTotal, t.taxIncluded));
      p.check(eq(before, sumOf(t.summary.map((s) => s.gross))), fail('the summary does not make the bill'));
      p.check(eq(add(add(add(before, t.roundingAdjustment), t.tip), dec(bill.giftCard)), t.total), fail('total'));
      p.check(eq(sumOf(t.lineTotals), sub(t.subtotal, t.lineDiscounts)), fail('line totals'));

      // The total is a multiple of the unit once the tip and the gift card (never rounded) are taken off, and moves less than one unit.
      const unit = dec(bill.rule.totalUnit);
      const rounded = sub(sub(t.total, t.tip), dec(bill.giftCard));
      p.check(eq(div(rounded, unit), dec(floor(div(rounded, unit)).toString())), fail(`the total is not a multiple of ${text(unit)}`));
      p.check(cmp(sign(t.roundingAdjustment) < 0 ? sub(ZERO, t.roundingAdjustment) : t.roundingAdjustment, unit) === -1, fail('the adjustment is a whole unit or more'));
      if (eq(unit, dec('0.01'))) p.check(sign(t.roundingAdjustment) === 0, fail('a unit of a cent rounded something'));
      // A summary has one row for each rate and percentage, so no two rows are alike.
      p.check(new Set(t.summary.map((s) => JSON.stringify([s.rateId, s.rateId === null ? s.name : null, show(s.percent), s.isExempt]))).size === t.summary.length, fail('two rows alike'));
    }
    p.expectNone();
  });

  test('with one rate and no exempt or blocked lines the engine is the old formula, even when the rate is each line\'s own (20,000 seeded bills)', () => {
    test.setTimeout(600_000);
    const r = new Random(11);
    const p = new Problems();
    for (let i = 0; i < 20_000; i++) {
      const rate = r.pick(RATES);
      const inclusive = r.chance(0.5);
      const own: TaxTreatment = { rateId: idOf('one'), name: 'One', percent: rate, inclusive, isExempt: false };
      const raw: RawLine[] = [];
      const lines: LineInput[] = [];
      let estimate = 0;
      for (let k = 0; k < r.int(1, 7); k++) {
        const price = r.int(5, 300000);
        const qtyMilli = r.pick(QUANTITIES);
        const gross = grossCents(price, 0, qtyMilli);
        estimate += gross;
        const discount = r.chance(0.25) ? percentOfCents(gross, r.int(0, 131)) : 0;
        raw.push({ price, modifier: 0, qtyMilli, discount, exempt: false, block: false, voided: false, split: null });
        lines.push({ unitPrice: centsText(price), modifierPerUnit: 0, quantity: qtyMilli / 1000, discount: centsText(discount), tax: own });
      }
      const orderDiscount = r.chance(0.4) ? percentOfCents(estimate, r.int(0, 101)) : 0;
      const tip = r.chance(0.3) ? r.int(0, 5000) : 0;
      const oracle = oracleOld({ lines: raw, orderDiscount, tip, rateHundredths: Math.round(rate * 100), inclusive });
      // The order's own rate is ignored: every line has its own.
      const now = calculateOrder(lines, centsText(orderDiscount), centsText(tip), legacyContext(99, !inclusive));
      p.check(cents(now.taxTotal) === oracle.tax && cents(now.total) === oracle.total && cents(now.orderDiscount) === oracle.orderDiscount, () => `bill #${i}: tax ${text(now.taxTotal)} total ${text(now.total)}, exact tax ${oracle.tax} total ${oracle.total}`);
      p.check(JSON.stringify(now.lineTotals.map((x) => cents(x).toString())) === JSON.stringify(oracle.lineTotals.map(String)), () => `bill #${i}: line totals`);
    }
    p.expectNone();
  });

  test('rounding line by line equals rounding the bill for one line, and never drifts when a bill is split (5,000 seeded bills each)', () => {
    test.setTimeout(600_000);
    const r = new Random(13);
    const std = STANDARD_ROUNDING;
    const taxOf = (lines: TaxLine[], basis: RoundingBasis): Exact => calculateTax({ lines, orderDiscount: 0, tip: 0, giftCard: 0, rule: { ...std, basis } }).taxTotal;
    const lineOf = (): TaxLine => ({ unitPrice: centsText(r.int(5, 90000)), modifierPerUnit: 0, quantity: (r.pick(QUANTITIES) / 1000).toString(), discount: 0, blockOrderDiscount: false, tax: r.pick(POOL) });
    const p = new Problems();
    for (let i = 0; i < 5_000; i++) {
      const one = [lineOf()];
      p.check(eq(taxOf(one, 'PerBill'), taxOf(one, 'PerLine')), () => `one line #${i}`);
    }
    // With no bill discount, a bill cut into two bills pays the same tax in total when the tax is rounded line by line (and may differ by a cent when it is rounded on the bill).
    let drifts = 0;
    for (let i = 0; i < 5_000; i++) {
      const lines = Array.from({ length: r.int(2, 8) }, lineOf);
      const cut = r.int(1, lines.length);
      const first = lines.slice(0, cut);
      const second = lines.slice(cut);
      p.check(eq(taxOf(lines, 'PerLine'), add(taxOf(first, 'PerLine'), taxOf(second, 'PerLine'))), () => `split #${i}`);
      if (!eq(taxOf(lines, 'PerBill'), add(taxOf(first, 'PerBill'), taxOf(second, 'PerBill')))) drifts++;
    }
    p.expectNone();
    expect(drifts, 'the per-bill drift on a split bill (design example 9) should show up in random bills').toBeGreaterThan(0);
  });

  test('a discount never goes below zero, and a negative tip or bill discount is ignored', () => {
    const t = calculateTax({ lines: [{ unitPrice: 100, modifierPerUnit: 0, quantity: 1, discount: -50, blockOrderDiscount: false, tax: POOL[0]! }], orderDiscount: -20, tip: -5, giftCard: 0, rule: STANDARD_ROUNDING });
    expect([num(t.subtotal), num(t.lineDiscounts), num(t.orderDiscount), num(t.taxTotal), num(t.tip), num(t.total)]).toEqual([100, 0, 0, 7.5, 0, 107.5]);
  });

  test('a zero rate and an exempt rate, with the mode on, never make a second row', () => {
    const t = calculateOrder([
      { unitPrice: 10, modifierPerUnit: 0, quantity: 1, discount: 0, tax: { rateId: idOf('zero'), name: 'Zero', percent: 0, inclusive: true, isExempt: false } },
      { unitPrice: 10, modifierPerUnit: 0, quantity: 1, discount: 0, tax: { rateId: idOf('zero'), name: 'Zero', percent: 0, inclusive: false, isExempt: false } },
      { unitPrice: 10, modifierPerUnit: 0, quantity: 1, discount: 0, tax: { rateId: idOf('exempt'), name: 'Exempt', percent: 12, inclusive: true, isExempt: true } }   // an exempt rate has no percentage whatever a stray value says
    ], 0, 0, legacyContext(0, false));
    expect(t.summary.map((s) => s.name)).toEqual(['Zero', 'Exempt']);
    expect(num(t.taxTotal)).toBe(0);
    expect(num(t.total)).toBe(30);
    expect(t.groups.every((g) => !g.inclusive)).toBe(true);
  });

  test('an old line with the tick is Exempt, an old mixed package ignores the tick, and a line with a rate of its own ignores the tick', () => {
    const ctx = legacyContext(10, false);
    const ticked = calculateOrder([{ unitPrice: 100, modifierPerUnit: 0, quantity: 1, discount: 0, taxExempt: true }], 0, 0, ctx);
    expect([num(ticked.taxTotal), ticked.summary.map((s) => s.name)]).toEqual([0, ['Exempt']]);
    const mixed = calculateOrder([{ unitPrice: 100, modifierPerUnit: 0, quantity: 1, discount: 0, taxExempt: true, split: { exempt: 40, noDiscount: 0, exemptNoDiscount: 0 } }], 0, 0, ctx);
    expect(num(mixed.taxTotal)).toBe(6);   // 60 of the price is taxed at 10 %: the tick did not make the whole line exempt
    const own = calculateOrder([{ unitPrice: 100, modifierPerUnit: 0, quantity: 1, discount: 0, taxExempt: true, tax: { rateId: idOf('std'), name: 'Std', percent: 7.5, inclusive: false, isExempt: false } }], 0, 0, ctx);
    expect(num(own.taxTotal)).toBe(7.5);
    expect(EXEMPT_TREATMENT.isExempt).toBe(true);
  });
});

// ---- which percentage applies, for random histories -------------------------------------------------------------------------------------------------------------

test.describe('Which percentage applies, for random histories (pure checks, no browser)', () => {
  test('the percentage in force is the latest started version that is not cancelled, and the announced change is a real one (5,000 seeded histories)', () => {
    test.setTimeout(300_000);
    const r = new Random(23);
    const epoch = Date.UTC(2026, 0, 1);
    const day = 86_400_000;
    const p = new Problems();
    for (let i = 0; i < 5_000; i++) {
      const company: TaxVersionFact[] = Array.from({ length: r.int(0, 6) }, (_, k) => ({ effectiveFromUtc: epoch + r.int(0, 400) * day, percent: (r.int(0, 201) / 10).toString(), cancelledAtUtc: r.chance(0.2) ? epoch : null, createdAtUtc: epoch + k * 60_000 }));
      const branch: TaxVersionFact[] | null = r.chance(0.5) ? null : Array.from({ length: r.int(0, 4) }, (_, k) => ({
        effectiveFromUtc: epoch + r.int(0, 400) * day, percent: r.chance(0.3) ? null : (r.int(0, 201) / 10).toString(), cancelledAtUtc: r.chance(0.2) ? epoch : null, createdAtUtc: epoch + k * 60_000
      }));
      const at = epoch + r.int(-10, 420) * day + r.int(0, 24) * 3_600_000;

      const latest = (v: TaxVersionFact[]): TaxVersionFact | undefined =>
        v.filter((x) => x.cancelledAtUtc === null && x.effectiveFromUtc <= at).sort((a, b) => a.effectiveFromUtc - b.effectiveFromUtc || a.createdAtUtc - b.createdAtUtc).pop();
      const own = branch ? latest(branch) : undefined;
      const expected: [string, boolean] = own && own.percent !== null ? [show(dec(own.percent)), true] : [show(dec(latest(company)?.percent ?? 0)), false];
      const got = percentAt(company, branch, at);
      p.check(show(got.percent) === expected[0] && got.fromBranch === expected[1], () => `history #${i}: got ${show(got.percent)} ${got.fromBranch}, expected ${expected.join(' ')}`);

      // The announced next change is a real change: the percentage then differs from the percentage now, and nothing before it does.
      const next = nextChange(company, branch, at);
      if (next) {
        p.check(next.fromUtc > at, () => `history #${i}: the next change is not after now`);
        p.check(!eq(next.percent, got.percent), () => `history #${i}: the next change is no change`);
        p.check(eq(percentAt(company, branch, next.fromUtc).percent, next.percent), () => `history #${i}: the next percentage does not apply from its start`);
        p.check(eq(percentAt(company, branch, next.fromUtc - 1).percent, got.percent), () => `history #${i}: something changed before it`);
      }
    }
    p.expectNone();
  });
});
