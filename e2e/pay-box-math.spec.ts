import { expect, test } from '@playwright/test';
import { splitEvenly } from '../src/app/core/offline/order-calc';
import * as payBox from '../src/app/core/offline/pay-box-math';
import type { PayPart } from '../src/app/core/offline/pay-box-math';

/**
 * The sums of the till's pay box, as pure arithmetic (FND-265): no browser, no server. The amount to share out, what is left, the change, a tip typed in the box, an amount typed into one part
 * of a split, a part taken away, and what part of a payment goes to points or a gift card are worked out in `core/offline/pay-box-math.ts` in exact arithmetic (the same `order-calc` helpers
 * as the rest of the till). Every property is checked against an oracle written here on whole cents (integers only: it shares no code with the module), over seeded random inputs, and the
 * old floating-point formulas (copied below unchanged from the commit before this change) are counted against the same oracle, so the defect that was fixed is on show and not only the fix.
 *
 * A loop of thousands of cases does not call `expect` each time (that is slow): a case that differs is noted (the first few, with what was got and what was wanted) and the test asserts at the end
 * that none was.
 */

// ---- the oracle: whole cents ----------------------------------------------------------------------------------------------------------------------------------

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

/** What a loop notes when a case differs from the oracle: the first ten only. */
class Bad {
  readonly notes: string[] = [];
  /** `got` and `wanted` are the same value (compared as the same number, so a minus zero is not zero). */
  is(what: string, got: unknown, wanted: unknown): void {
    if (!Object.is(got, wanted) && this.notes.length < 10) this.notes.push(`${what}: got ${String(got)}, wanted ${String(wanted)}`);
  }
  same(what: string, got: unknown, wanted: unknown): void {
    const a = JSON.stringify(got);
    const b = JSON.stringify(wanted);
    if (a !== b && this.notes.length < 10) this.notes.push(`${what}: got ${a}, wanted ${b}`);
  }
  holds(what: string, ok: boolean): void { if (!ok && this.notes.length < 10) this.notes.push(what); }
}

/** The amount a whole number of cents writes: 12345 is 123.45 (the nearest double to the decimal that is written, which is what a screen holds). */
const money = (cents: number): number => cents / 100;
/** The whole cents of a number that holds an amount of cents (it prints with at most two decimals). */
const cents = (amount: number): number => Math.round(amount * 100);
/** A typed amount with thousandths, written from integers only so that no sum in doubles is made: 28500 thousandths is "28.5". */
const typed = (thousandths: number): number => Number(`${Math.floor(thousandths / 1000)}.${String(thousandths % 1000).padStart(3, '0')}`);
/** Thousandths to cents, half away from zero (the server's rounding), in integers. */
const toCents = (thousandths: number): number => Math.floor((thousandths + 5) / 10);

// The floating-point formulas the pay box used before this change, copied unchanged (FND-265).
const oldCents = (value: number): number => Math.round(value * 100) / 100;
const oldChange = (tendered: number, amount: number): number => Math.max(0, Math.round((tendered - amount) * 100) / 100);
const oldSplitLeft = (allocate: number, parts: readonly number[]): number => oldCents(allocate - parts.reduce((sum, p) => sum + p, 0));

const part = (amount: number, method: PayPart['method'] = 'Cash'): PayPart => ({ method, amount, tendered: amount, reference: '' });
const total = (parts: readonly PayPart[]): number => parts.reduce((sum, p) => sum + cents(p.amount), 0);

test.describe('The pay box adds up exactly (FND-265)', () => {
  test('a balance split into 2 to 12 parts adds up to the balance to the cent, for 20,000 seeded balances, including the odd ones the report named (1,234.57 in 3 and 7)', () => {
    const r = new Random(265);
    const bad = new Bad();
    for (const [balance, n] of [[123457, 3], [123457, 7], [10, 3], [1, 2], [99999999, 12]] as const) {
      const parts = splitEvenly(money(balance), n).map((a) => part(a));
      bad.is(`${balance} in ${n}: what is left`, payBox.splitLeft(money(balance), parts), 0);
      bad.is(`${balance} in ${n}: the total`, total(parts), balance);
    }
    for (let i = 0; i < 20_000; i++) {
      const balance = r.int(1, 5_000_000);
      const n = r.int(2, 13);
      const parts = splitEvenly(money(balance), n).map((a) => part(a));
      bad.is(`${balance} in ${n}: what is left`, payBox.splitLeft(money(balance), parts), 0);
      bad.is(`${balance} in ${n}: the parts' total`, payBox.partsTotal(parts), money(balance));
      // The shares differ by at most a cent, and the first ones are the larger.
      const cs = parts.map((p) => cents(p.amount));
      bad.holds(`${balance} in ${n}: the shares differ by more than a cent`, Math.max(...cs) - Math.min(...cs) <= 1);
    }
    expect(bad.notes).toEqual([]);
  });

  test('what is to be shared (balance and tip), what is left, the change and the amount after a tip are the oracle\'s, for 20,000 seeded cases; the old formulas agree on whole-cent input', () => {
    const r = new Random(2650);
    const bad = new Bad();
    for (let i = 0; i < 20_000; i++) {
      const balance = r.int(0, 9_000_000);
      const tip = r.chance(0.5) ? 0 : r.int(0, 500_000);
      const allocate = payBox.toAllocate(money(balance), money(tip));
      bad.is('to share out', cents(allocate), balance + tip);
      const n = r.int(1, 8);
      const parts = Array.from({ length: n }, () => part(money(r.int(0, 3_000_000))));
      bad.is('what is left', cents(payBox.splitLeft(allocate, parts)), balance + tip - total(parts));
      bad.is('the parts\' total', cents(payBox.partsTotal(parts)), total(parts));
      const tendered = r.int(0, 9_500_000);
      const amount = r.int(0, 9_000_000);
      bad.is('the change', cents(payBox.changeOf(money(tendered), money(amount))), Math.max(0, tendered - amount));
      bad.is('the change, as the old rounding had it', payBox.changeOf(money(tendered), money(amount)), oldChange(money(tendered), money(amount)) + 0);          // + 0: a minus zero is zero
      bad.is('what is left, as the old rounding had it', payBox.splitLeft(allocate, parts), oldSplitLeft(allocate, parts.map((p) => p.amount)) + 0);
      const oldTip = r.int(0, amount + 1);
      const newTip = r.int(0, 500_000);
      bad.is('the amount after a tip', cents(payBox.amountAfterTip(money(amount), money(oldTip), money(newTip))), Math.max(0, amount - oldTip) + newTip);
    }
    expect(bad.notes).toEqual([]);
  });

  test('a tip or an amount typed with a half cent is rounded the way the server rounds it (half away from zero): the old rule got 0.285 and many like it wrong, 100,000 seeded amounts', () => {
    const r = new Random(26500);
    const bad = new Bad();
    let oldWrong = 0;
    for (let i = 0; i < 100_000; i++) {
      const thousandths = r.int(0, 3_000_000);
      const typedAmount = typed(thousandths);
      const wanted = toCents(thousandths);
      bad.is(`typed ${typedAmount}`, cents(payBox.cleanTip(typedAmount)), wanted);
      if (cents(oldCents(typedAmount)) !== wanted) oldWrong++;
    }
    expect(bad.notes).toEqual([]);
    // The old rule is on show: it is wrong for some typed amounts, and 0.285 is one of them (28.499999999999996 rounds down).
    expect(oldWrong, 'the old floating rule gets some typed half cents wrong').toBeGreaterThan(100);
    console.log(`typed amounts rounded wrongly by the old rule: ${oldWrong} of 100000`);
    expect(oldCents(0.285)).toBe(0.28);
    expect(payBox.cleanTip(0.285)).toBe(0.29);
    expect(payBox.cleanTip(1.005)).toBe(1.01);
    expect(payBox.cleanTip(10.005)).toBe(10.01);
    // A tip that is nothing, negative or not a number is nothing.
    for (const nothing of [0, -1, -0.004, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) expect(payBox.cleanTip(nothing)).toBe(0);
  });

  test('a tip typed in a split goes to the last part and the parts then add up to the old total plus the change of tip; no part goes below nothing (10,000 seeded splits)', () => {
    const r = new Random(265001);
    const bad = new Bad();
    for (let i = 0; i < 10_000; i++) {
      const balance = r.int(100, 3_000_000);
      const oldTip = r.chance(0.5) ? 0 : r.int(1, 20_000);
      const n = r.int(1, 7);
      const parts = splitEvenly(money(balance + oldTip), n).map((a) => part(a));
      const newTip = r.chance(0.2) ? 0 : r.int(0, 30_000);
      const after = payBox.partsAfterTip(parts, money(oldTip), money(newTip));
      const lastBefore = cents(parts[n - 1]!.amount);
      const lastAfter = Math.max(0, lastBefore + newTip - oldTip);
      bad.same('the parts after a tip', after.map((p) => cents(p.amount)), [...parts.slice(0, n - 1).map((p) => cents(p.amount)), lastAfter]);
      bad.holds('a part went below nothing', after.every((p) => p.amount >= 0));
      bad.is('the cash handed over follows a cash part', after[n - 1]!.tendered, after[n - 1]!.amount);
      if (lastBefore + newTip - oldTip >= 0) bad.is('nothing was clamped: the parts add up to the balance and the new tip', total(after), balance + newTip);
    }
    expect(bad.notes).toEqual([]);
    // A part paid another way keeps what was handed over: only a cash part follows.
    const card = [part(10, 'Cash'), { method: 'Card' as const, amount: 5, tendered: 0, reference: 'ref' }];
    const withTip = payBox.partsAfterTip(card, 0, 1.5);
    expect([withTip[1]!.amount, withTip[1]!.tendered]).toEqual([6.5, 0]);
  });

  test('an amount typed into a part: the last part takes the difference so the parts add up to the balance exactly, unless that would be below nothing or the last part is the one typed (20,000 seeded splits)', () => {
    const r = new Random(265002);
    const bad = new Bad();
    for (let i = 0; i < 20_000; i++) {
      const allocate = r.int(100, 3_000_000);
      const n = r.int(2, 8);
      const parts = splitEvenly(money(allocate), n).map((a) => part(a));
      const at = r.int(0, n);
      const typedThousandths = r.chance(0.3) ? r.int(0, 4_000_000) : r.int(0, 400_000) * 10;       // sometimes a half cent, sometimes whole cents
      const after = payBox.partsAfterTyping(parts, at, typed(typedThousandths), money(allocate));
      const mine = toCents(typedThousandths);
      bad.is('the part typed', cents(after[at]!.amount), mine);
      if (at === n - 1) {
        bad.same('typing the last part moves nothing else', after.slice(0, n - 1).map((p) => p.amount), parts.slice(0, n - 1).map((p) => p.amount));
      } else {
        const others = parts.slice(0, n - 1).reduce((sum, p, k) => sum + (k === at ? mine : cents(p.amount)), 0);
        const rest = allocate - others;
        if (rest >= 0) { bad.is('the last part takes the difference', cents(after[n - 1]!.amount), rest); bad.is('the parts add up', total(after), allocate); }
        else bad.is('too much: the last part is left as it was', cents(after[n - 1]!.amount), cents(parts[n - 1]!.amount));      // the line under the parts says so
      }
    }
    expect(bad.notes).toEqual([]);
    // Typing nothing, a negative or not a number is a part of nothing.
    const parts = [part(5), part(5)];
    for (const nothing of [0, -3, Number.NaN]) expect(payBox.partsAfterTyping(parts, 0, nothing, 10)[0]!.amount).toBe(0);
  });

  test('a part taken away gives its money to the last part: the parts still add up (10,000 seeded splits)', () => {
    const r = new Random(265003);
    const bad = new Bad();
    for (let i = 0; i < 10_000; i++) {
      const allocate = r.int(100, 3_000_000);
      const n = r.int(2, 9);
      const parts = splitEvenly(money(allocate), n).map((a) => part(a));
      const at = r.int(0, n);
      const after = payBox.partsAfterRemoving(parts, at);
      bad.is('one part fewer', after.length, n - 1);
      bad.is('the parts add up', total(after), allocate);
      bad.is('what is left', payBox.splitLeft(money(allocate), after), 0);
    }
    expect(bad.notes).toEqual([]);
  });

  test('how much goes to points or a gift card, what points are worth, and how many points a sum takes, are exact (20,000 seeded cases)', () => {
    const r = new Random(265004);
    const bad = new Bad();
    for (let i = 0; i < 20_000; i++) {
      const parts: PayPart[] = Array.from({ length: r.int(0, 6) }, () => part(money(r.int(1, 1_000_000)), (['Cash', 'Card', 'Points', 'GiftCard'] as const)[r.int(0, 4)]!));
      const wanted = (method: PayPart['method']): number => parts.filter((p) => p.method === method).reduce((sum, p) => sum + cents(p.amount), 0);
      bad.is('to points', cents(payBox.amountBy('Points', parts, 'Cash', 0)), wanted('Points'));
      bad.is('to a gift card', cents(payBox.amountBy('GiftCard', parts, 'Cash', 0)), wanted('GiftCard'));
      if (parts.length === 0) {
        const single = r.int(0, 1_000_000);
        bad.is('a single payment by points', cents(payBox.amountBy('Points', [], 'Points', money(single))), single);
        bad.is('a single payment by cash is nothing to points', payBox.amountBy('Points', [], 'Cash', money(single)), 0);
      }
      // Points are worth `value` each: points (two decimals) times value (two decimals) to the cent, half away from zero, and the other way round to hundredths of a point.
      const points = r.int(0, 10_000_000);                                                         // hundredths of a point
      const value = r.int(1, 2_000);                                                               // cents a point is worth
      bad.is('what points are worth', cents(payBox.pointsWorth(money(points), money(value))), Number((BigInt(points) * BigInt(value) + 50n) / 100n));
      const amount = r.int(0, 10_000_000);
      bad.is('how many points a sum takes', Math.round(payBox.pointsFor(money(amount), money(value)) * 100), Number((2n * BigInt(amount) * 100n + BigInt(value)) / (2n * BigInt(value))));
    }
    expect(bad.notes).toEqual([]);
    expect(payBox.pointsFor(100, 0)).toBe(0);                                                       // a point with no value takes nothing
    expect(payBox.pointsFor(100, -1)).toBe(0);
  });
});
