import { expect, test } from '@playwright/test';
import { TaxRateDto } from '../src/app/core/models/tax.model';
import {
  isStandardRounding, parsePercent, percentText, purchaseTaxPercent, rateLabel, rateMatching, ratePercentAt, rateOfItem, roundedTotal, roundingExamples, roundingSummary, unitLabel
} from '../src/app/core/tax-rates';

/**
 * The small rules the tax screens use to say things in words (`core/tax-rates.ts`): a percentage typed by a person, a rate with its percentage, which rate an item holds and what a purchase
 * line starts with, and the worked example under each rounding choice of a branch. Pure: no browser, no server. The figures in the examples are worked out by the exact copy of the server's
 * tax engine (`core/tax-math.ts`), and the totals are the ones the design's worked example 11 gives (design-tax b4), so an example is what the server's rule gives and not a guess.
 */

const rate = (over: Partial<TaxRateDto> & { id: string; name: string }): TaxRateDto => ({
  isExempt: false, isSystem: false, isActive: true, isDefault: false, sortOrder: 10, outputAccountId: null, outputAccountName: null, percent: 7.5, nextPercent: null, nextFromUtc: null,
  usedByItems: 0, versions: [], branches: [], rowVersion: '', ...over
});

const VAT = rate({ id: 'vat', name: 'VAT', percent: 7.5, isDefault: true, branches: [{ branchId: 'lekki', branchName: 'Lekki', percent: 5, fromBranch: true, nextPercent: null, nextFromUtc: null, versions: [] }] });
const REDUCED = rate({ id: 'red', name: 'Reduced', percent: 5 });
const ZERO = rate({ id: 'zero', name: 'Zero rated', percent: 0 });
const EXEMPT = rate({ id: 'ex', name: 'Exempt', percent: 0, isExempt: true, isSystem: true });
const OFF = rate({ id: 'off', name: 'Old rate', percent: 12, isActive: false });
const RATES = [VAT, EXEMPT, REDUCED, ZERO, OFF];

test.describe('A percentage typed by a person', () => {
  test('0 to 100 with at most four decimals is accepted; anything else is not', () => {
    for (const [text, n] of [['0', 0], ['7.5', 7.5], [' 12 ', 12], ['100', 100], ['0.0001', 0.0001], ['99.9999', 99.9999], ['100.0000', 100], ['7.50', 7.5]] as const) expect(parsePercent(text), text).toBe(n);
    for (const text of ['', ' ', 'abc', '-1', '100.01', '101', '1000', '7.12345', '7,5', '7.', '.5', '1e2', '+5', '5%']) expect(parsePercent(text), `"${text}"`).toBeNull();
  });

  test('a percentage is written as people write it, without trailing zeros', () => {
    expect(percentText(7.5)).toBe('7.5%');
    expect(percentText(0)).toBe('0%');
    expect(percentText(12)).toBe('12%');
    expect(percentText(12.3456)).toBe('12.3456%');
    expect(percentText(0.0001)).toBe('0.0001%');
  });
});

test.describe('A rate in words, and which rate an item holds', () => {
  test('a rate is its name and percentage now; Exempt is just its name', () => {
    expect(rateLabel(VAT)).toBe('VAT 7.5%');
    expect(rateLabel(ZERO)).toBe('Zero rated 0%');
    expect(rateLabel(EXEMPT)).toBe('Exempt');
  });

  test('a branch charges its own percentage where it has one, otherwise the company\'s, and Exempt is always 0', () => {
    expect(ratePercentAt(VAT, null)).toBe(7.5);
    expect(ratePercentAt(VAT, 'lekki')).toBe(5);
    expect(ratePercentAt(VAT, 'elsewhere')).toBe(7.5);
    expect(ratePercentAt(REDUCED, 'lekki')).toBe(5);
    expect(ratePercentAt(EXEMPT, 'lekki')).toBe(0);
    expect(ratePercentAt(rate({ id: 'x', name: 'X', percent: 9, isExempt: true }), null)).toBe(0);
  });

  test('an item holds its own rate, or follows the default when it has none', () => {
    expect(rateOfItem(RATES, null)?.id).toBe('vat');
    expect(rateOfItem(RATES, undefined)?.id).toBe('vat');
    expect(rateOfItem(RATES, 'red')?.id).toBe('red');
    expect(rateOfItem(RATES, 'gone')).toBeUndefined();
    expect(rateOfItem([], null)).toBeUndefined();
  });

  test('a purchase line starts from the rate the item is sold at, at the branch of the order; Exempt gives 0; no list gives nothing to start from', () => {
    expect(purchaseTaxPercent(RATES, null, null)).toBe(7.5);
    expect(purchaseTaxPercent(RATES, null, 'lekki')).toBe(5);
    expect(purchaseTaxPercent(RATES, 'red', 'lekki')).toBe(5);
    expect(purchaseTaxPercent(RATES, 'zero', null)).toBe(0);
    expect(purchaseTaxPercent(RATES, 'ex', null)).toBe(0);
    expect(purchaseTaxPercent(RATES, 'off', null)).toBe(12);          // an item may keep a rate that was switched off after it chose it
    expect(purchaseTaxPercent([], null, null)).toBeNull();
    expect(purchaseTaxPercent(RATES, 'gone', null)).toBeNull();
  });

  test('the quick pick shows the rate whose percentage is typed, never Exempt and never a switched-off rate', () => {
    expect(rateMatching(RATES, 7.5, null)?.id).toBe('vat');
    expect(rateMatching(RATES, 5, null)?.id).toBe('red');
    expect(rateMatching(RATES, 5, 'lekki')?.id).toBe('vat');          // at Lekki the default rate charges 5, and it comes first in the list
    expect(rateMatching(RATES, 0, null)?.id).toBe('zero');            // 0 is the zero rate, not Exempt
    expect(rateMatching(RATES, 12, null)).toBeNull();                 // the only 12 is switched off
    expect(rateMatching(RATES, 8, null)).toBeNull();                  // a percentage of its own
  });
});

test.describe('A branch\'s rounding, in words and by example', () => {
  test('the bill total rounds as the design\'s worked example 11 says', () => {
    expect(roundedTotal('12.37', 0.05, 'HalfUp')).toBe('12.35');
    expect(roundedTotal('12.25', 0.10, 'HalfUp')).toBe('12.30');
    expect(roundedTotal('12.25', 0.10, 'HalfEven')).toBe('12.20');
    expect(roundedTotal('12.25', 0.50, 'HalfUp')).toBe('12.50');
    expect(roundedTotal('12.25', 0.50, 'HalfEven')).toBe('12.00');
    expect(roundedTotal('12.50', 1.00, 'HalfUp')).toBe('13.00');
    expect(roundedTotal('12.50', 1.00, 'HalfEven')).toBe('12.00');
  });

  test('down and up go the same way every time, and a unit of a cent rounds nothing', () => {
    expect(roundedTotal('1234.57', 0.05, 'Down')).toBe('1234.55');
    expect(roundedTotal('1234.57', 0.05, 'Up')).toBe('1234.60');
    expect(roundedTotal('1234.55', 0.05, 'Down')).toBe('1234.55');     // already on a step: unchanged
    expect(roundedTotal('1234.55', 0.05, 'Up')).toBe('1234.55');
    expect(roundedTotal('1234.57', 0.01, 'HalfEven')).toBe('1234.57');
    expect(roundedTotal('1234.57', 0.10, 'HalfUp')).toBe('1234.60');
    expect(roundedTotal('1234.57', 1.00, 'HalfUp')).toBe('1235.00');
  });

  test('the sentence under the choices names the total a bill is charged', () => {
    const half = { taxBasis: 'PerBill', taxMode: 'HalfUp', totalUnit: 0.05, totalMode: 'HalfUp' } as const;
    expect(roundingExamples(half).total).toBe('A bill of 1,234.57 is charged 1,234.55.');
    expect(roundingExamples(half).halfWay).toBeNull();                 // no whole-cent total falls half way between two steps of 0.05
    expect(roundingExamples({ ...half, totalUnit: 0.10 }).halfWay).toBe('A bill of 1,234.55, half way between two steps, is charged 1,234.60.');
    expect(roundingExamples({ ...half, totalUnit: 0.10, totalMode: 'HalfEven' }).halfWay).toBe('A bill of 1,234.55, half way between two steps, is charged 1,234.60.');
    expect(roundingExamples({ ...half, totalUnit: 0.50, totalMode: 'HalfEven' }).halfWay).toBe('A bill of 1,234.25, half way between two steps, is charged 1,234.00.');
    expect(roundingExamples({ ...half, totalUnit: 1.00, totalMode: 'HalfEven' }).halfWay).toBe('A bill of 1,234.50, half way between two steps, is charged 1,234.00.');
    expect(roundingExamples({ ...half, totalUnit: 1.00, totalMode: 'Up' }).halfWay).toBe('A bill of 1,234.50, half way between two steps, is charged 1,235.00.');
    expect(roundingExamples({ ...half, totalUnit: 0.01 }).total).toBe('The total is not rounded: a bill of 1,234.57 is charged 1,234.57.');
  });

  test('the tax example is what the engine gives for three items of 1.10 at 7.5%, and for 0.025 of tax', () => {
    const base = { taxBasis: 'PerBill', taxMode: 'HalfUp', totalUnit: 0.01, totalMode: 'HalfUp' } as const;
    expect(roundingExamples(base).taxBasis).toBe('Three items of 1.10 taxed at 7.5% carry 0.2475 of tax: charged as 0.25.');
    expect(roundingExamples({ ...base, taxBasis: 'PerLine' }).taxBasis).toBe('Three items of 1.10 taxed at 7.5% carry 0.0825 of tax each: charged as 0.08 each, 0.24 in all.');
    expect(roundingExamples({ ...base, taxBasis: 'PerBill', taxMode: 'Down' }).taxBasis).toContain('charged as 0.24.');
    expect(roundingExamples({ ...base, taxBasis: 'PerLine', taxMode: 'Up' }).taxBasis).toContain('charged as 0.09 each, 0.27 in all.');
    // 0.25 at 10% carries 0.025: half up and up give 0.03, half to the even one and down give 0.02 (design example 3).
    for (const [mode, tax] of [['HalfUp', '0.03'], ['HalfEven', '0.02'], ['Down', '0.02'], ['Up', '0.03']] as const) expect(roundingExamples({ ...base, taxMode: mode }).taxMode, mode).toBe(`An item of 0.25 taxed at 10% carries 0.025 of tax: charged as ${tax}.`);
  });

  test('the standard rule is recognised, and a branch\'s row says only what it does differently', () => {
    const standard = { taxBasis: 'PerBill', taxMode: 'HalfUp', totalUnit: 0.01, totalMode: 'HalfUp' } as const;
    expect(isStandardRounding(standard)).toBe(true);
    expect(isStandardRounding(undefined)).toBe(true);                  // a branch read from an older server has no rule: it has the standard one
    expect(isStandardRounding({ ...standard, totalUnit: 0.05 })).toBe(false);
    expect(roundingSummary(standard)).toBe('Standard');
    expect(roundingSummary(undefined)).toBe('Standard');
    expect(roundingSummary({ ...standard, totalUnit: 0.05 })).toBe('total to 0.05, to the nearest, half up');
    expect(roundingSummary({ ...standard, taxBasis: 'PerLine', totalUnit: 1, totalMode: 'Down' })).toBe('tax on each line, to the nearest, half up; total to 1.00, always down');
    expect(unitLabel(0.01)).toBe('No rounding (to the cent)');
    expect(unitLabel(0.5)).toBe('To the nearest 0.50');
  });
});
