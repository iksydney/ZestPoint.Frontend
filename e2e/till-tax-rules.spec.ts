import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { LocalOrder, OrderLineDto, ProductDto, ReceiptDto } from '../src/app/core/models/ops.model';
import type { PackageTaxPartDto, TaxInfoDto } from '../src/app/core/models/tax.model';
import { lineKey, recalculate } from '../src/app/core/offline/order-calc';
import { lineTaxFor, lineTaxOf, percentAtDevice, roundingRuleOf } from '../src/app/core/offline/till-tax';
import { receiptHtml, receiptRows } from '../src/app/core/receipt/receipt-render';
import { STANDARD_ROUNDING } from '../src/app/core/tax-math';

/**
 * The till's tax, as pure checks (no browser, no server): what the till reads from the catalogue and the branch (the percentage in force at the device's own time, a package's shares, the
 * branch's rounding rule), the till's order maths against EVERY bill of the shared worked-examples file that a till can make (rates of their own, shares by rate, the branch's rule, the standard
 * rule; a gift card bill is a server bill the till never works out), and the receipt's tax table with its Rounding line (and the one line an old receipt keeps).
 */

// ---- the shared file, read the way the till reads it ---------------------------------------------------------------------------------------------------

interface JsonTax { id?: string | null; name: string; percent: string; inclusive: boolean; exempt: boolean }
interface JsonPart { tax: JsonTax | null; amount: string; noDiscount: boolean }
interface JsonLine {
  unitPrice: string; modifier: string; qty: string; discount: string; blockDiscount: boolean; tax: JsonTax | null;
  taxExemptLegacy?: boolean; split?: { exempt: string; noDiscount: string; exemptNoDiscount: string }; parts?: JsonPart[] | null;
}
interface JsonRow { name: string; percent: string; exempt: boolean; net: string; tax: string; gross: string }
interface JsonCase {
  id: string;
  rule: { taxBasis: 'PerBill' | 'PerLine'; taxMode: 'HalfUp' | 'HalfEven' | 'Down' | 'Up'; totalUnit: string; totalMode: 'HalfUp' | 'HalfEven' | 'Down' | 'Up' };
  default: { name: string; percent: string; inclusive: boolean };
  lines: JsonLine[]; orderDiscount: string; tip: string; giftCard: string;
  expect: { subtotal: string; lineDiscounts: string; orderDiscount: string; taxTotal: string; taxIncluded: string; roundingAdjustment: string; total: string; lineTotals: string[]; summary: JsonRow[] };
}
const examples = JSON.parse(readFileSync(join(__dirname, 'data', 'tax-worked-examples.json'), 'utf8')) as { cases: JsonCase[] };

/** The file names rates by short text ("std"); the till is given ids. The same text gives the same id as the backend's test and `tax-math.spec.ts` give it. */
function idOf(text: string): string {
  const b = createHash('md5').update(text, 'utf8').digest();
  const hex = (...at: number[]): string => at.map((i) => b[i]!.toString(16).padStart(2, '0')).join('');
  return `${hex(3, 2, 1, 0)}-${hex(5, 4)}-${hex(7, 6)}-${hex(8, 9)}-${hex(10, 11, 12, 13, 14, 15)}`;
}

const infoOf = (t: JsonTax): TaxInfoDto => ({ rateId: typeof t.id === 'string' ? idOf(t.id) : null, name: t.name, percent: t.exempt ? 0 : Number(t.percent), inclusive: t.inclusive, isExempt: t.exempt, nextPercent: null, nextFromUtc: null });

function lineDto(i: number, l: JsonLine, standard: JsonCase['default']): OrderLineDto {
  const own = l.tax ? infoOf(l.tax) : null;
  // The catalogue names a share's rate even when the file says "the line's own": a share with no rate of its own is taxed as the line (or, for a line from before rates, as the bill's own rate).
  const ownOrStandard: TaxInfoDto = own ?? { rateId: null, name: standard.name, percent: Number(standard.percent), inclusive: standard.inclusive, isExempt: false, nextPercent: null, nextFromUtc: null };
  const parts: PackageTaxPartDto[] = (l.parts ?? []).map((p) => {
    const t = p.tax ? infoOf(p.tax) : ownOrStandard;
    return { rateId: t.rateId, name: t.name, percent: t.isExempt ? 0 : t.percent, inclusive: t.inclusive, isExempt: t.isExempt, amount: Number(p.amount), noDiscount: p.noDiscount };
  });
  const hasPackage = parts.length > 0 || !!l.split;
  return {
    id: `l${i}`, productId: `p${i}`, productName: `Item ${i}`, unitPrice: Number(l.unitPrice), quantity: Number(l.qty), seat: null, notes: null, modifiers: [], modifierTotal: Number(l.modifier),
    discountAmount: Number(l.discount), lineTotal: 0, status: 'Active', taxExempt: l.taxExemptLegacy ?? false, blockDiscount: l.blockDiscount, confirmed: false, voidReason: null, voidPending: false,
    tax: own,
    package: hasPackage
      ? {
        contents: [], mixed: !!l.split, splitExempt: Number(l.split?.exempt ?? 0), splitNoDiscount: Number(l.split?.noDiscount ?? 0), splitExemptNoDiscount: Number(l.split?.exemptNoDiscount ?? 0), parts
      }
      : null
  };
}

function orderOfCase(c: JsonCase): LocalOrder {
  return {
    id: 'o', branchId: 'b', number: 1, kind: 'Tab', status: 'Open', label: null, tableLabel: null, customerName: null, notes: null, ownerMembershipId: 'm', ownerName: null,
    taxName: c.default.name, taxRatePercent: Number(c.default.percent), taxInclusive: c.default.inclusive,
    rounding: { taxBasis: c.rule.taxBasis, taxMode: c.rule.taxMode, totalUnit: Number(c.rule.totalUnit), totalMode: c.rule.totalMode },
    currencyCode: 'USD', subtotal: 0, discountTotal: 0, orderDiscount: Number(c.orderDiscount), taxTotal: 0, tipAmount: Number(c.tip), total: 0, amountPaid: 0, refundedTotal: 0, balance: 0,
    openedAtUtc: '2026-01-01T00:00:00Z', closedAtUtc: null, mergedIntoOrderId: null, lines: c.lines.map((l, i) => lineDto(i, l, c.default)), payments: [], hasPendingVoids: false, rowVersion: '',
    pendingSync: false, numberPending: false
  };
}

const tillCases = examples.cases.filter((c) => Number(c.giftCard) === 0);

test.describe('The till works out every bill of the shared file that a till can make (pure checks, no browser)', () => {
  test('the file has enough bills for the till to be tried on, and the gift card bills are the only ones left out', () => {
    expect(tillCases.length).toBeGreaterThan(100);
    const left = examples.cases.filter((c) => Number(c.giftCard) > 0);
    expect(left.length, 'bills of a gift card sale (a server bill the till never works out)').toBeGreaterThan(0);
    expect(left.length + tillCases.length).toBe(examples.cases.length);
    expect(tillCases.some((c) => c.rule.totalUnit !== '0.01')).toBe(true);
    expect(tillCases.some((c) => c.lines.some((l) => l.parts && l.parts.length > 0))).toBe(true);
    expect(tillCases.some((c) => c.lines.some((l) => l.tax && l.tax.inclusive))).toBe(true);
    expect(tillCases.some((c) => c.rule.taxBasis === 'PerLine')).toBe(true);
  });

  for (const c of tillCases) {
    test(`recalculate: ${c.id}`, () => {
      const got = recalculate(orderOfCase(c));
      const want = c.expect;
      expect(got.subtotal, 'subtotal').toBe(Number(want.subtotal));
      expect(got.discountTotal, 'line discounts').toBe(Number(want.lineDiscounts));
      expect(got.orderDiscount, 'bill discount').toBe(Number(want.orderDiscount));
      expect(got.taxTotal, 'tax').toBe(Number(want.taxTotal));
      expect(got.taxIncludedTotal, 'tax included').toBe(Number(want.taxIncluded));
      expect(got.roundingAdjustment, 'rounding').toBe(Number(want.roundingAdjustment));
      expect(got.total, 'total').toBe(Number(want.total));
      expect(got.lines.map((l) => l.lineTotal), 'line totals').toEqual(want.lineTotals.map(Number));
      const rows = got.taxSummary ?? [];
      expect(rows.map((r) => r.name), 'summary names').toEqual(want.summary.map((r) => r.name));
      rows.forEach((r, i) => {
        const w = want.summary[i]!;
        expect([r.percent, r.isExempt, r.net, r.tax, r.gross], `summary row ${w.name}`).toEqual([Number(w.percent), w.exempt, Number(w.net), Number(w.tax), Number(w.gross)]);
      });
    });
  }

  test('a bill with nothing paid is Open, and the balance is the total; with the total paid it is Paid; a forgiven shortfall counts as paid', () => {
    const c = tillCases.find((x) => x.id === 'mixed-bill')!;
    const open = recalculate(orderOfCase(c));
    expect([open.status, open.balance]).toEqual(['Open', open.total]);
    const paid = recalculate({ ...orderOfCase(c), amountPaid: open.total });
    expect([paid.status, paid.balance]).toEqual(['Paid', 0]);
    const part = recalculate({ ...orderOfCase(c), amountPaid: open.total - 100 });
    expect([part.status, part.balance]).toEqual(['PartiallyPaid', 100]);
    const forgiven = recalculate({ ...orderOfCase(c), amountPaid: open.total - 100, writtenOff: 100 });
    expect([forgiven.status, forgiven.balance]).toEqual(['Paid', 0]);
  });

  test('a bill from before rates (no rule, no rate on its lines) is worked out under the standard rule at the bill\'s own rate', () => {
    const old = orderOfCase(tillCases.find((x) => x.id === 'legacy-anchor')!);
    const { rounding, ...withoutRule } = old;
    void rounding;
    const now = recalculate({ ...withoutRule, lines: old.lines.map((l) => ({ ...l, tax: undefined })) });
    expect([now.subtotal, now.taxTotal, now.total, now.roundingAdjustment]).toEqual([25, 2, 22, 0]);
    expect(now.taxSummary?.map((r) => [r.name, r.percent, r.net, r.tax, r.gross])).toEqual([['Tax', 10, 20, 2, 22]]);
  });
});

// ---- what the till reads from the catalogue and the branch -------------------------------------------------------------------------------------------

const rateInfo = (over: Partial<TaxInfoDto> = {}): TaxInfoDto => ({ rateId: idOf('std'), name: 'Std', percent: 7.5, inclusive: false, isExempt: false, nextPercent: null, nextFromUtc: null, ...over });

test.describe('The rate the till charges at its own time (pure checks, no browser)', () => {
  const change = '2026-12-01T00:00:00Z';
  const at = (iso: string): number => Date.parse(iso);

  test('the percentage in force is charged until a scheduled change starts, and from that moment on the next one', () => {
    const info = rateInfo({ percent: 7.5, nextPercent: 12, nextFromUtc: change });
    expect(percentAtDevice(info, at('2026-11-30T23:59:59Z'))).toBe(7.5);
    expect(percentAtDevice(info, at(change))).toBe(12);
    expect(percentAtDevice(info, at('2027-01-01T00:00:00Z'))).toBe(12);
  });

  test('a date the server wrote without a zone is read as UTC, as the server means it', () => {
    const info = rateInfo({ percent: 5, nextPercent: 6, nextFromUtc: '2026-12-01T00:00:00' });
    expect(percentAtDevice(info, at('2026-11-30T23:59:59Z'))).toBe(5);
    expect(percentAtDevice(info, at('2026-12-01T00:00:00Z'))).toBe(6);
  });

  test('a rate with no next change, or a next change that names no percentage, never changes', () => {
    expect(percentAtDevice(rateInfo({ percent: 7.5 }), at('2030-01-01T00:00:00Z'))).toBe(7.5);
    expect(percentAtDevice(rateInfo({ percent: 7.5, nextPercent: null, nextFromUtc: change }), at('2030-01-01T00:00:00Z'))).toBe(7.5);
    expect(percentAtDevice(rateInfo({ percent: 7.5, nextPercent: 9, nextFromUtc: null }), at('2030-01-01T00:00:00Z'))).toBe(7.5);
    expect(percentAtDevice(rateInfo({ percent: 7.5, nextPercent: 9, nextFromUtc: 'not a date' }), at('2030-01-01T00:00:00Z'))).toBe(7.5);
  });

  test('a line copies the rate it was added at, with no next change; the Exempt rate charges nothing whatever it was told, and a rate of 0 % ignores the price mode', () => {
    const info = rateInfo({ percent: 7.5, inclusive: true, nextPercent: 12, nextFromUtc: change });
    expect(lineTaxOf(info, at('2026-11-01T00:00:00Z'))).toEqual({ rateId: idOf('std'), name: 'Std', percent: 7.5, inclusive: true, isExempt: false, nextPercent: null, nextFromUtc: null });
    expect(lineTaxOf(info, at('2026-12-02T00:00:00Z')).percent).toBe(12);
    const exempt = lineTaxOf(rateInfo({ name: 'Exempt', percent: 9, inclusive: true, isExempt: true }), at('2026-11-01T00:00:00Z'));
    expect([exempt.percent, exempt.inclusive, exempt.isExempt]).toEqual([0, false, true]);
    expect(lineTaxOf(rateInfo({ percent: 0, inclusive: true }), at('2026-11-01T00:00:00Z')).inclusive).toBe(false);
  });

  test('the branch\'s rounding rule is read as the maths takes it; no rule, or a unit the maths does not know, is the standard rule', () => {
    expect(roundingRuleOf(undefined)).toEqual(STANDARD_ROUNDING);
    expect(roundingRuleOf(null)).toEqual(STANDARD_ROUNDING);
    expect(roundingRuleOf({ taxBasis: 'PerLine', taxMode: 'HalfEven', totalUnit: 0.05, totalMode: 'Down' })).toEqual({ basis: 'PerLine', taxMode: 'HalfEven', totalUnit: 0.05, totalMode: 'Down' });
    expect(roundingRuleOf({ taxBasis: 'PerLine', taxMode: 'HalfEven', totalUnit: 0.03, totalMode: 'Down' })).toEqual(STANDARD_ROUNDING);
  });
});

function product(over: Partial<ProductDto>): ProductDto {
  return {
    id: 'p', categoryId: null, categoryName: null, name: 'Thing', sku: null, barcode: null, description: null, price: 100, isActive: true, isFavorite: false, isDemo: false, inventoryItemId: 'i',
    stockPerSale: 1, hasRecipe: false, tracksSerials: false, modifiers: [], available: null, rowVersion: '', tax: rateInfo(), ...over
  };
}
const part = (name: string, percent: number, over: Partial<PackageTaxPartDto> = {}): PackageTaxPartDto =>
  ({ rateId: idOf(name), name, percent, inclusive: false, isExempt: false, amount: 100, noDiscount: false, ...over });

test.describe('The rate and the shares a product\'s line is added with (pure checks, no browser)', () => {
  const now = Date.parse('2026-11-26T12:00:00Z');

  test('an ordinary product takes its own rate; a product the catalogue gives no rate (an older server) takes none, so the bill\'s own old rate applies', () => {
    expect(lineTaxFor(product({}), now)).toEqual({ tax: lineTaxOf(rateInfo(), now), parts: [] });
    expect(lineTaxFor(product({ tax: null }), now)).toEqual({ tax: null, parts: [] });
    expect(lineTaxFor(product({ tax: undefined }), now)).toEqual({ tax: null, parts: [] });
  });

  test('a package whose contents are all taxed alike is an ordinary line at that rate, its options included', () => {
    const exempt = part('Exempt', 0, { isExempt: true, rateId: idOf('exempt') });
    const got = lineTaxFor(product({ package: { contents: [], mixed: false, splitExempt: 0, splitNoDiscount: 0, splitExemptNoDiscount: 0, parts: [exempt] } }), now);
    expect(got.parts).toEqual([]);
    expect(got.tax).toMatchObject({ name: 'Exempt', percent: 0, isExempt: true });
    const twoOfOne = lineTaxFor(product({ package: { contents: [], mixed: false, splitExempt: 0, splitNoDiscount: 0, splitExemptNoDiscount: 0, parts: [part('Red', 5), part('Red', 5)] } }), now);
    expect(twoOfOne.parts).toEqual([]);
    expect(twoOfOne.tax).toMatchObject({ name: 'Red', percent: 5 });
  });

  test('a package of mixed rates keeps its shares and its own price is taxed at the product\'s own rate', () => {
    const shares = [part('Exempt', 0, { isExempt: true, rateId: idOf('exempt') }), part('Red', 5)];
    const got = lineTaxFor(product({ package: { contents: [], mixed: true, splitExempt: 100, splitNoDiscount: 0, splitExemptNoDiscount: 0, parts: shares } }), now);
    expect(got.parts).toEqual(shares);
    expect(got.tax).toEqual(lineTaxOf(rateInfo(), now));
    // Two rates that are not mixed in discount rules are still two shares.
    const twoRates = lineTaxFor(product({ package: { contents: [], mixed: false, splitExempt: 0, splitNoDiscount: 0, splitExemptNoDiscount: 0, parts: [part('Red', 5), part('Blue', 9)] } }), now);
    expect(twoRates.parts).toHaveLength(2);
  });

  test('a package with no shares listed (an older server) is the product\'s own treatment', () => {
    const got = lineTaxFor(product({ package: { contents: [], mixed: false, splitExempt: 0, splitNoDiscount: 0, splitExemptNoDiscount: 0 } }), now);
    expect(got).toEqual({ tax: lineTaxOf(rateInfo(), now), parts: [] });
  });
});

test.describe('Two lines taxed differently are never one row (pure checks, no browser)', () => {
  const base = (tax: TaxInfoDto | null): OrderLineDto => ({
    id: 'l', productId: 'p', productName: 'Thing', unitPrice: 100, quantity: 1, seat: null, notes: null, modifiers: [], modifierTotal: 0, discountAmount: 0, lineTotal: 100, status: 'Active',
    confirmed: false, voidReason: null, voidPending: false, tax
  });
  test('the same item at the same price has one key at one rate and another at another rate, or in another mode', () => {
    const a = lineKey(base(rateInfo({ percent: 7.5 })));
    expect(lineKey(base(rateInfo({ percent: 7.5 })))).toBe(a);
    expect(lineKey(base(rateInfo({ percent: 12 })))).not.toBe(a);
    expect(lineKey(base(rateInfo({ percent: 7.5, inclusive: true })))).not.toBe(a);
    expect(lineKey(base(rateInfo({ rateId: idOf('other'), name: 'Other', percent: 7.5 })))).not.toBe(a);
    expect(lineKey(base(null))).not.toBe(a);
  });
});

// ---- the receipt ------------------------------------------------------------------------------------------------------------------------------------

function receipt(over: Partial<ReceiptDto> = {}): ReceiptDto {
  return {
    id: 'r', number: 7, orderNumber: 12, issuedAtUtc: '2026-11-26T10:00:00Z', companyName: 'Harbour', shortName: 'H', initialsFallback: 'H', logoUrl: null, tagline: null, header: null, footer: null,
    currencyCode: 'NGN', timeZoneId: 'Africa/Lagos', branchName: 'Main', label: null, servedBy: null, lines: [{ name: 'Thing', quantity: 1, unitPrice: 4375, lineTotal: 4375, modifiers: [] }],
    subtotal: 4375, discounts: 0, taxName: 'VAT', taxRatePercent: 7.5, taxInclusive: false, tax: 225, tip: 0, total: 4525, payments: [], change: 0, printCount: 0, isDemoPayment: false, ...over
  };
}
const summary = [
  { rateId: idOf('zero'), name: 'Zero', percent: 0, isExempt: false, net: 1000, tax: 0, gross: 1000 },
  { rateId: idOf('exempt'), name: 'Exempt', percent: 0, isExempt: true, net: 300, tax: 0, gross: 300 },
  { rateId: idOf('std'), name: 'Std', percent: 7.5, isExempt: false, net: 3000, tax: 225, gross: 3225 }
];

test.describe('The receipt\'s tax (pure checks, no browser)', () => {
  const texts = (r: ReceiptDto): string[] => receiptRows(r).map((row) => [row.left, row.right, ...(row.cells ?? [])].filter((x) => x !== undefined).join(' | '));

  test('a receipt with its tax by rate prints a table of net, tax and gross for each rate, the totals, and no single tax line', () => {
    const rows = receiptRows(receipt({ taxSummary: summary, taxNet: 4300, taxGross: 4525, taxIncluded: 75 }));
    const lines = texts(receipt({ taxSummary: summary, taxNet: 4300, taxGross: 4525, taxIncluded: 75 }));
    expect(lines).toContain('Tax summary');
    expect(lines).toContain('Net | Tax | Gross');
    expect(lines).toContain('Zero 0%');
    expect(lines).toContain('Exempt');
    expect(lines).toContain('Std 7.5%');
    expect(lines).toContain('3,000.00 | 225.00 | 3,225.00');
    expect(lines).toContain('300.00 | 0.00 | 300.00');
    expect(lines).toContain('Total');
    expect(lines).toContain('4,300.00 | 225.00 | 4,525.00');
    expect(lines.some((l) => l.startsWith('VAT 7.5%'))).toBe(false);
    expect(rows.find((r) => r.testId === 'receipt-tax-total')?.bold).toBe(true);
  });

  test('the table comes after the discounts and before the rounding, the tip and the total', () => {
    const lines = texts(receipt({ taxSummary: summary, roundingAdjustment: -0.02, tip: 100, total: 4624.98 }));
    const at = (needle: string): number => lines.findIndex((l) => l.startsWith(needle));
    expect(at('Subtotal')).toBeLessThan(at('Tax summary'));
    expect(at('Tax summary')).toBeLessThan(at('Rounding'));
    expect(at('Rounding')).toBeLessThan(at('Tip'));
    expect(at('Tip')).toBeLessThan(at('TOTAL'));
  });

  test('the Rounding line is signed and printed only when the branch rounded', () => {
    expect(texts(receipt({ taxSummary: summary, roundingAdjustment: -0.02 }))).toContain('Rounding | -₦0.02');
    expect(texts(receipt({ taxSummary: summary, roundingAdjustment: 0.03 }))).toContain('Rounding | +₦0.03');
    expect(texts(receipt({ taxSummary: summary, roundingAdjustment: 0 })).some((l) => l.startsWith('Rounding'))).toBe(false);
    expect(texts(receipt({ taxSummary: summary })).some((l) => l.startsWith('Rounding'))).toBe(false);
    // An old receipt has no summary, and may have a rounding line of its own from a branch that rounded.
    expect(texts(receipt({ roundingAdjustment: 0.05 }))).toContain('Rounding | +₦0.05');
  });

  test('a receipt issued before rates (no summary) prints the single tax line it always had, with its "(incl.)"', () => {
    expect(texts(receipt({}))).toContain('VAT 7.5% | ₦225.00');
    expect(texts(receipt({ taxSummary: [] }))).toContain('VAT 7.5% | ₦225.00');
    expect(texts(receipt({ taxInclusive: true, taxName: 'VAT' }))).toContain('VAT 7.5% (incl.) | ₦225.00');
    expect(texts(receipt({})).some((l) => l.includes('Tax summary'))).toBe(false);
  });

  test('a company that charges no tax at all prints no tax at all: every rate 0 % and none exempt', () => {
    const none = [{ rateId: idOf('zero'), name: 'Zero', percent: 0, isExempt: false, net: 100, tax: 0, gross: 100 }];
    const lines = texts(receipt({ taxSummary: none, tax: 0 }));
    expect(lines.some((l) => l.includes('Tax summary') || l.startsWith('VAT'))).toBe(false);
    // One exempt row is still a fact the customer is shown.
    expect(texts(receipt({ taxSummary: [{ ...none[0]!, name: 'Exempt', isExempt: true }], tax: 0 }))).toContain('Tax summary');
  });

  test('the totals are the receipt\'s own when it has them, and the rows added up when it has not', () => {
    expect(texts(receipt({ taxSummary: summary, taxNet: 1, taxGross: 2, tax: 3 }))).toContain('1.00 | 3.00 | 2.00');
    expect(texts(receipt({ taxSummary: summary }))).toContain('4,300.00 | 225.00 | 4,525.00');
  });

  test('the table is made of escaped cells, so a rate called with markup shows as text', () => {
    const html = receiptHtml(receipt({ taxSummary: [{ ...summary[2]!, name: '<img src=x onerror=alert(1)>' }] }));
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
    expect(html).toContain('zpr-cols');
    expect(html).toContain('data-testid="receipt-tax-total"');
  });
});
