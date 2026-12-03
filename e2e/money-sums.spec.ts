import { expect, test } from '@playwright/test';
import { markupPercent2, over4, percentOf2, priceAtMarkup2, round2 as exactRound2, sum2, sumOfProducts2, times2 } from '../src/app/core/offline/order-calc';
import { acceptedValue, lineAmounts, netUnitCost, quantityFromPacks, round2, shortfallValue, sumLines } from '../src/app/core/purchase-math';

/**
 * The money sums outside the till's pay box that used floating point (FND-274): the purchase document's arithmetic and the delivery dock's values, a layby's fee, a package's total, a markup on cost,
 * a table menu's basket, a drawer's expected cash and a market run's difference. They are worked out now in exact arithmetic (`order-calc.ts` and `purchase-math.ts` on `tax-math.ts`) and handed back
 * as the numbers they print as. Every property is checked against an oracle written here on whole integers (BigInt: it shares no code with the modules), over seeded random inputs, and the old
 * floating-point formulas (copied below unchanged from the commit before this change) are counted against the same oracle, so the defect on show is the one that was fixed and not only the fix.
 *
 * A loop of thousands of cases does not call `expect` each time (that is slow): the first few cases that differ are noted, and the test asserts at the end that none did.
 */

// ---- the oracle: integers only ------------------------------------------------------------------------------------------------------------------------------------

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
  /** A whole number from `low` up to but not including `high`. */
  int(low: number, high: number): number { return low + Math.floor(this.next() * (high - low)); }
  chance(p: number): boolean { return this.next() < p; }
}

/** `n / d` rounded half away from zero (d > 0). */
function roundDiv(n: bigint, d: bigint): bigint {
  const negative = n < 0n;
  const abs = negative ? -n : n;
  let q = abs / d;
  if ((abs % d) * 2n >= d) q += 1n;
  return negative ? -q : q;
}

/** A whole number of `scale`ths as the number it prints as (whole cents are scale 100). */
const asNumber = (n: bigint, scale: number): number => Number(n) / scale;

class Bad {
  readonly notes: string[] = [];
  note(what: string, got: unknown, wanted: unknown): void { if (this.notes.length < 8) this.notes.push(`${what}: got ${String(got)}, wanted ${String(wanted)}`); }
  same(what: string, got: number, wanted: number): boolean {
    if (Object.is(got, wanted)) return true;
    this.note(what, got, wanted);
    return false;
  }
  count = 0;
  check(what: string, got: number, wanted: number): void { if (!this.same(what, got, wanted)) this.count++; }
}

// ---- the old formulas, copied unchanged from the commit before this change ----------------------------------------------------------------------------------------

function oldRoundTo(value: number, places: number): number {
  const sign = value < 0 ? -1 : 1;
  const abs = Math.abs(value);
  const text = abs.toString();
  const shifted = text.includes('e') ? abs * 10 ** places : Number(`${text}e${places}`);
  return (sign * Math.round(shifted)) / 10 ** places;
}
const oldRound2 = (value: number): number => oldRoundTo(value, 2);

function oldLine(l: { quantity: number; unitCost: number; discountPercent: number; taxRatePercent: number }, taxInclusive: boolean) {
  const gross = oldRound2(l.quantity * l.unitCost);
  const discount = oldRound2((gross * l.discountPercent) / 100);
  const net = oldRound2(gross - discount);
  if (taxInclusive) {
    const tax = oldRound2(net - net / (1 + l.taxRatePercent / 100));
    return { gross, discount, net, tax, total: net };
  }
  const added = oldRound2((net * l.taxRatePercent) / 100);
  return { gross, discount, net, tax: added, total: oldRound2(net + added) };
}

function oldNetUnitCost(unitCost: number, discountPercent: number, taxRatePercent: number, taxInclusive: boolean): number {
  const afterDiscount = unitCost * (1 - discountPercent / 100);
  const exTax = taxInclusive ? afterDiscount / (1 + taxRatePercent / 100) : afterDiscount;
  return oldRoundTo(exTax, 4);
}

const oldFee = (paid: number, percent: number): number => Math.round(paid * percent) / 100;
const oldPackageTotal = (rows: readonly (readonly [number, number])[]): number => Math.round(rows.reduce((s, [price, q]) => s + price * q, 0) * 100) / 100;
const oldMarkup = (price: number, cost: number): number => Math.round(((price - cost) / cost) * 10000) / 100;
const oldPriceAtMarkup = (cost: number, percent: number): number => Math.round(cost * (1 + percent / 100) * 100) / 100;

// ---- random inputs, as the screens hold them ----------------------------------------------------------------------------------------------------------------------

interface Line { qT: bigint; cU: bigint; dH: bigint; pH: bigint }

/**
 * A purchase line: a quantity of up to three decimals, a unit cost of up to four, a discount and a tax percentage of up to two. A third of the lines are made to fall on a half cent
 * (a half quantity of an odd price in cents, a discount of 12.5 %, a tax of 7.5 %), because that is where floating point goes wrong and random figures meet it too rarely to show it.
 */
function randomLine(r: Random): Line {
  if (r.chance(0.34)) {
    const m = r.int(0, 100) * 2 + 1;                                                    // an odd number of halves: 0.5, 1.5, 2.5 ...
    const c = r.int(0, 50_000) * 2 + 1;                                                 // an odd price in cents: the product is x.5 cents
    return { qT: BigInt(500 * m), cU: BigInt(100 * c), dH: BigInt(r.chance(0.5) ? 1250 : 0), pH: BigInt(r.chance(0.5) ? 750 : r.int(0, 3001)) };
  }
  return { qT: BigInt(r.int(1, 200_000)), cU: BigInt(r.chance(0.5) ? r.int(1, 2_000_000) : r.int(1, 20) * 100 * 100 + (r.chance(0.5) ? 0 : r.int(0, 100) * 100)), dH: BigInt(r.chance(0.4) ? 0 : r.int(0, 3001)), pH: BigInt(r.chance(0.2) ? 0 : r.int(0, 3001)) };
}
const inputOf = (l: Line) => ({ quantity: asNumber(l.qT, 1000), unitCost: asNumber(l.cU, 10_000), discountPercent: asNumber(l.dH, 100), taxRatePercent: asNumber(l.pH, 100) });

/** The purchase line in whole cents, step by step as the server's decimal type does it: each figure rounded once, half away from zero. */
function oracleLine(l: Line, inclusive: boolean): { gross: bigint; discount: bigint; net: bigint; tax: bigint; total: bigint } {
  const gross = roundDiv(l.qT * l.cU, 100_000n);                                       // q/1000 x c/10000 dollars is q x c / 10^5 cents
  const discount = roundDiv(gross * l.dH, 10_000n);
  const net = gross - discount;
  if (inclusive) return { gross, discount, net, tax: roundDiv(net * l.pH, 10_000n + l.pH), total: net };    // net less net / (1 + p), which is net x p / (100 + p)
  const added = roundDiv(net * l.pH, 10_000n);
  return { gross, discount, net, tax: added, total: net + added };
}

test.describe('The purchase document\'s arithmetic is exact (FND-274)', () => {
  test('a line, its totals and the cost stock is valued at equal the integer oracle on 20,000 seeded lines, in both pricing modes; the old floating formulas are counted', () => {
    const r = new Random(274);
    const bad = new Bad();
    let oldWrong = 0;
    for (let i = 0; i < 20_000; i++) {
      const l = randomLine(r);
      for (const inclusive of [false, true]) {
        const wanted = oracleLine(l, inclusive);
        const got = lineAmounts(inputOf(l), inclusive);
        bad.check(`gross of ${JSON.stringify(inputOf(l))} ${inclusive}`, got.gross, asNumber(wanted.gross, 100));
        bad.check(`discount ${i}`, got.discount, asNumber(wanted.discount, 100));
        bad.check(`net ${i}`, got.net, asNumber(wanted.net, 100));
        bad.check(`tax ${i} ${inclusive}`, got.tax, asNumber(wanted.tax, 100));
        bad.check(`total ${i} ${inclusive}`, got.total, asNumber(wanted.total, 100));
        const old = oldLine(inputOf(l), inclusive);
        if (old.gross !== got.gross || old.discount !== got.discount || old.tax !== got.tax || old.total !== got.total) oldWrong++;
      }
      // The cost stock is valued at: after the discount, without tax, four decimals.
      for (const inclusive of [false, true]) {
        const afterDiscount = l.cU * (10_000n - l.dH);                                   // in 10^-8 dollars
        const wanted = inclusive ? roundDiv(afterDiscount, 10_000n + l.pH) : roundDiv(afterDiscount, 10_000n);
        bad.check(`netUnitCost ${i} ${inclusive}`, netUnitCost(inputOf(l).unitCost, inputOf(l).discountPercent, inputOf(l).taxRatePercent, inclusive), asNumber(wanted, 10_000));
      }
    }
    console.log(`purchase lines: the old floating formulas differ from the exact answer on ${oldWrong} of 40,000 line calculations`);
    expect(bad.notes, bad.notes.join('\n')).toEqual([]);
    expect(oldWrong).toBeGreaterThan(0);                                                 // the defect that was fixed is on show
  });

  test('a document\'s totals add the lines up exactly, and a price times a quantity that falls on a half cent is rounded up as the server\'s decimal rounds it', () => {
    const r = new Random(2740);
    const bad = new Bad();
    for (let i = 0; i < 2_000; i++) {
      const lines = Array.from({ length: r.int(1, 8) }, () => randomLine(r));
      const inclusive = r.chance(0.5);
      const results = lines.map((l) => lineAmounts(inputOf(l), inclusive));
      const oracle = lines.map((l) => oracleLine(l, inclusive));
      const sum = (pick: (x: typeof oracle[number]) => bigint): bigint => oracle.reduce((n, x) => n + pick(x), 0n);
      const totals = sumLines(results);
      bad.check('subtotal', totals.subtotal, asNumber(sum((x) => x.gross), 100));
      bad.check('discount', totals.discount, asNumber(sum((x) => x.discount), 100));
      bad.check('net inward', totals.netInward, asNumber(sum((x) => x.gross) - sum((x) => x.discount), 100));
      bad.check('tax', totals.tax, asNumber(sum((x) => x.tax), 100));
      bad.check('total', totals.total, asNumber(sum((x) => x.total), 100));
    }
    expect(bad.notes, bad.notes.join('\n')).toEqual([]);
    // 1.5 x 2.01 is 3.015 exactly: half a cent, rounded up to 3.02 as the server's decimal rounds it (the double is 3.0149999999999997, and the old rule rounded it down to 3.01).
    expect(lineAmounts({ quantity: 1.5, unitCost: 2.01, discountPercent: 0, taxRatePercent: 0 }, false).gross).toBe(3.02);
    expect(oldLine({ quantity: 1.5, unitCost: 2.01, discountPercent: 0, taxRatePercent: 0 }, false).gross).toBe(3.01);
    // Worked figures of the server's own test vectors are still what they were.
    expect(lineAmounts({ quantity: 24, unitCost: 28.5, discountPercent: 5, taxRatePercent: 10 }, false)).toEqual({ gross: 684, discount: 34.2, net: 649.8, tax: 64.98, total: 714.78 });
    expect(lineAmounts({ quantity: 24, unitCost: 28.5, discountPercent: 5, taxRatePercent: 10 }, true)).toEqual({ gross: 684, discount: 34.2, net: 649.8, tax: 59.07, total: 649.8 });
  });

  test('the value of goods that were short, and of goods that were accepted, add up exactly and are rounded once', () => {
    const r = new Random(27400);
    const bad = new Bad();
    for (let i = 0; i < 4_000; i++) {
      const rows = Array.from({ length: r.int(1, 7) }, () => randomLine(r));
      const inclusive = r.chance(0.5);
      // Short: the quantity at its cost after the discount, with tax added unless the prices include it. Everything in 10^-15 dollars, rounded to the cent once at the end.
      const short = rows.reduce((n, l) => n + l.qT * l.cU * (10_000n - l.dH) * (inclusive ? 10_000n : 10_000n + l.pH), 0n);
      bad.check(`short ${i}`, shortfallValue(rows.map((l) => inputOf(l)), inclusive), asNumber(roundDiv(short, 10n ** 13n), 100));
      // Accepted: the quantity at the net unit cost (four decimals), times one plus the tax; 10^-11 dollars, rounded once.
      const accepted = rows.reduce((n, l) => {
        const afterDiscount = l.cU * (10_000n - l.dH);
        const net = inclusive ? roundDiv(afterDiscount, 10_000n + l.pH) : roundDiv(afterDiscount, 10_000n);
        return n + l.qT * net * (10_000n + l.pH);
      }, 0n);
      bad.check(`accepted ${i}`, acceptedValue(rows.map((l) => inputOf(l)), inclusive), asNumber(roundDiv(accepted, 10n ** 9n), 100));
    }
    expect(bad.notes, bad.notes.join('\n')).toEqual([]);
    expect(acceptedValue([], false)).toBe(0);
    expect(shortfallValue([], true)).toBe(0);
  });

  test('round2 and the quantity of a number of packs are exact on 10,000 seeded values, ties included', () => {
    const r = new Random(274000);
    const bad = new Bad();
    for (let i = 0; i < 10_000; i++) {
      const thousandths = BigInt(r.int(-5_000_000, 5_000_000));                           // a value with three decimals: every tenth of a cent is a tie candidate
      bad.check(`round2 ${thousandths}`, round2(asNumber(thousandths, 1000)), asNumber(roundDiv(thousandths, 10n), 100));
      const packs = BigInt(r.int(1, 100_000));                                             // four decimals
      const size = BigInt(r.int(1, 5_000));                                                // three decimals
      bad.check(`packs ${packs} x ${size}`, quantityFromPacks(asNumber(packs, 10_000), asNumber(size, 1000)), asNumber(roundDiv(packs * size, 1000n), 10_000));
    }
    expect(bad.notes, bad.notes.join('\n')).toEqual([]);
    expect(round2(1.005)).toBe(1.01);
    expect(round2(-1.005)).toBe(-1.01);
  });
});

test.describe('The other money sums are exact (FND-274)', () => {
  test('a layby\'s fee, a package\'s total, a markup on cost and the price at a markup equal the integer oracle on seeded inputs; the old floating formulas are counted', () => {
    const r = new Random(2741);
    const bad = new Bad();
    let oldWrong = 0;
    for (let i = 0; i < 20_000; i++) {
      // The fee kept on cancelling: a percentage of what was paid, to the cent.
      const paidC = BigInt(r.int(0, 5_000_000));
      const pctH = BigInt(r.int(0, 10_001));
      const feeWanted = asNumber(roundDiv(paidC * pctH, 10_000n), 100);
      const paid = asNumber(paidC, 100);
      const pct = asNumber(pctH, 100);
      bad.check(`fee ${paid} at ${pct}`, percentOf2(paid, pct), feeWanted);
      bad.check(`refund on cancelling ${paid} at ${pct}`, sum2(paid, -percentOf2(paid, pct)), asNumber(paidC - roundDiv(paidC * pctH, 10_000n), 100));
      if (oldFee(paid, pct) !== feeWanted) oldWrong++;
    }
    for (let i = 0; i < 10_000; i++) {
      // A package: each part's price times its quantity (three decimals), added up and rounded once.
      const parts = Array.from({ length: r.int(1, 7) }, () => ({ priceC: BigInt(r.int(0, 2_000_000)), qT: BigInt(r.int(1, 20_000)) }));
      const wanted = asNumber(roundDiv(parts.reduce((n, p) => n + p.priceC * p.qT, 0n), 1000n), 100);
      const pairs = parts.map((p) => [asNumber(p.priceC, 100), asNumber(p.qT, 1000)] as const);
      bad.check('package total', sumOfProducts2(pairs), wanted);
      if (oldPackageTotal(pairs) !== wanted) oldWrong++;
      // The markup of a price over a cost, in percent to two decimals, and the price a markup gives.
      const costC = BigInt(r.int(1, 2_000_000));
      const priceC = BigInt(r.int(0, 4_000_000));
      bad.check('markup', markupPercent2(asNumber(priceC, 100), asNumber(costC, 100))!, asNumber(roundDiv((priceC - costC) * 10_000n, costC), 100));
      if (oldMarkup(asNumber(priceC, 100), asNumber(costC, 100)) !== markupPercent2(asNumber(priceC, 100), asNumber(costC, 100))) oldWrong++;
      const markH = BigInt(r.int(0, 100_001));
      bad.check('price at markup', priceAtMarkup2(asNumber(costC, 100), asNumber(markH, 100)), asNumber(roundDiv(costC * (10_000n + markH), 10_000n), 100));
      if (oldPriceAtMarkup(asNumber(costC, 100), asNumber(markH, 100)) !== priceAtMarkup2(asNumber(costC, 100), asNumber(markH, 100))) oldWrong++;
      // The price of a selling unit: the price of one times what the unit holds.
      const sizeT = BigInt(r.int(1, 100_000));
      bad.check('unit price', times2(asNumber(priceC, 100), asNumber(sizeT, 1000)), asNumber(roundDiv(priceC * sizeT, 1000n), 100));
    }
    console.log(`fees, package totals, markups and prices at a markup: the old floating formulas differ from the exact answer on ${oldWrong} of 50,000 figures`);
    expect(bad.notes, bad.notes.join('\n')).toEqual([]);
    expect(markupPercent2(5, 0)).toBeNull();                                              // no cost to compare with
    expect(markupPercent2(5, -1)).toBeNull();
  });

  test('a unit cost from an estimate and a quantity, to four decimals, equals the oracle; a figure of nothing is nothing', () => {
    const r = new Random(27410);
    const bad = new Bad();
    for (let i = 0; i < 10_000; i++) {
      const estC = BigInt(r.int(0, 9_000_000));
      const qT = BigInt(r.int(1, 500_000));
      // (est / 100) / (q / 1000) dollars = est x 10 / q dollars; four decimals is rounding est x 10 x 10^4 / q.
      bad.check(`unit cost ${estC}/${qT}`, over4(asNumber(estC, 100), asNumber(qT, 1000)), asNumber(roundDiv(estC * 100_000n, qT), 10_000));
    }
    expect(bad.notes, bad.notes.join('\n')).toEqual([]);
    expect(over4(100, 0)).toBe(0);
    expect(over4(100, -2)).toBe(0);
    expect(exactRound2(0.285)).toBe(0.29);
  });

  test('a drawer\'s expected cash, a counted drawer\'s difference and a market run\'s difference are sums of whole cents, never 0.30000000000000004', () => {
    const r = new Random(27411);
    const bad = new Bad();
    for (let i = 0; i < 20_000; i++) {
      const c = Array.from({ length: 5 }, () => BigInt(r.int(0, 3_000_000)));
      const n = c.map((x) => asNumber(x, 100));
      // opening float + cash sales - cash refunds + cash in - cash out
      bad.check('expected cash', sum2(n[0]!, n[1]!, -n[2]!, n[3]!, -n[4]!), asNumber(c[0]! + c[1]! - c[2]! + c[3]! - c[4]!, 100));
      // counted - expected
      bad.check('drawer difference', sum2(n[0]!, -n[1]!), asNumber(c[0]! - c[1]!, 100));
      // cash given - goods - spent - change returned
      bad.check('market run difference', sum2(n[0]!, -n[1]!, -n[2]!, -n[3]!), asNumber(c[0]! - c[1]! - c[2]! - c[3]!, 100));
    }
    expect(bad.notes, bad.notes.join('\n')).toEqual([]);
    expect(0.1 + 0.2).not.toBe(0.3);                                                      // why sums are not left to the browser's arithmetic
    expect(sum2(0.1, 0.2)).toBe(0.3);
  });

  test('named half-cent cases where the old floating formulas were wrong are right now, on the cent a decimal type gives', () => {
    // Each case falls on a half cent (found by searching for them, because random inputs meet them rarely): the exact answer rounds it away from zero, the old formula rounded it down.
    expect([oldFee(0.29, 50), percentOf2(0.29, 50)]).toEqual([0.14, 0.15]);              // the fee kept on a layby: half of 0.29 is 0.145
    expect([oldFee(0.35, 90), percentOf2(0.35, 90)]).toEqual([0.31, 0.32]);
    expect(sum2(0.29, -percentOf2(0.29, 50))).toBe(0.14);                                 // what goes back is what was paid less that fee
    expect([oldPackageTotal([[0.04, 3.625]]), sumOfProducts2([[0.04, 3.625]])]).toEqual([0.14, 0.15]);   // a package part of 0.04 for 3.625
    expect([oldPackageTotal([[0.05, 0.7]]), sumOfProducts2([[0.05, 0.7]])]).toEqual([0.03, 0.04]);
    expect([oldMarkup(0.35, 0.32), markupPercent2(0.35, 0.32)]).toEqual([9.37, 9.38]);    // 0.03 over 0.32 is 9.375 %
    expect([oldMarkup(1.17, 0.96), markupPercent2(1.17, 0.96)]).toEqual([21.87, 21.88]);
    expect([oldPriceAtMarkup(0.08, 81.25), priceAtMarkup2(0.08, 81.25)]).toEqual([0.14, 0.15]);   // 0.08 plus 81.25 % is 0.145
    expect([oldPriceAtMarkup(0.1, 45), priceAtMarkup2(0.1, 45)]).toEqual([0.14, 0.15]);
    // The purchase document: a price times a quantity on a half cent is rounded up, not down (0.011 x 5 is 0.05499999999999999 in floating point, 0.009 x 15 is 0.13499999999999998).
    expect(0.011 * 5).not.toBe(0.055);
    expect(lineAmounts({ quantity: 0.011, unitCost: 5, discountPercent: 0, taxRatePercent: 0 }, false).gross).toBe(0.06);
    expect(lineAmounts({ quantity: 0.009, unitCost: 15, discountPercent: 0, taxRatePercent: 0 }, false).gross).toBe(0.14);
    expect(round2(1.005)).toBe(1.01);
    expect(exactRound2(1.005)).toBe(1.01);
  });
});
