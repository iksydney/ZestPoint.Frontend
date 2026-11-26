/**
 * What the screens that show tax rates need to say in words: a rate's name with its percentage, the rate an item holds, what a purchase line is prefilled with, the words for a branch's
 * rounding and a worked example for each choice. Pure (no Angular, no server), so it is checked on its own (`e2e/tax-rates-rules.spec.ts`).
 *
 * The figures are worked out by `core/tax-math.ts`, the exact copy of the server's tax engine, so an example is what the server's rule gives and not a guess; no floating point is used for a figure.
 * Nothing here decides a bill: the server does.
 */
import { BranchRoundingDto, STANDARD_BRANCH_ROUNDING, TaxRateDto } from './models/tax.model';
import { ALLOWED_TOTAL_UNITS, RoundingBasis, RoundingMode, calculateOrder, div, fromCents, round, show, TaxRoundingRule, legacyContext, dec } from './tax-math';

/** A percentage as people write it: 7.5%, 0%, 12.3456% (at most four decimals, no trailing zeros). */
export const percentText = (percent: number): string => `${+percent.toFixed(4)}%`;

/** A percentage typed as text, or null when it is not one: 0 to 100, at most four decimals (what the server accepts, which says so again). */
export function parsePercent(text: string): number | null {
  const t = text.trim();
  if (!/^\d{1,3}(\.\d{1,4})?$/.test(t)) return null;
  const n = Number(t);
  return n >= 0 && n <= 100 ? n : null;
}

/** A rate with its percentage now: "VAT 7.5%", and the system rate as just "Exempt". */
export const rateLabel = (rate: Pick<TaxRateDto, 'name' | 'isExempt' | 'percent'>): string => (rate.isExempt ? rate.name : `${rate.name} ${percentText(rate.percent)}`);

/** What a branch charges for a rate now: its own percentage where it has one (a branch the person works at), else the company's. The Exempt rate is always 0. */
export function ratePercentAt(rate: TaxRateDto, branchId: string | null): number {
  if (rate.isExempt) return 0;
  return (branchId ? rate.branches.find((b) => b.branchId === branchId)?.percent : undefined) ?? rate.percent;
}

/** The rate an item holds: its own, else the company's default. Undefined when the list has no such rate (not read yet). */
export function rateOfItem(rates: readonly TaxRateDto[], taxRateId: string | null | undefined): TaxRateDto | undefined {
  return taxRateId ? rates.find((r) => r.id === taxRateId) : rates.find((r) => r.isDefault);
}

/**
 * The percentage a purchase line starts with: the rate the item is sold at (its own, else the default; the Exempt rate gives 0), at the branch the order is for. The typed percentage on the
 * line stays what is stored and can be changed by hand (the buyer's tax is what the supplier charged, not what the shop charges).
 */
export function purchaseTaxPercent(rates: readonly TaxRateDto[], taxRateId: string | null | undefined, branchId: string | null): number | null {
  const rate = rateOfItem(rates, taxRateId);
  return rate ? ratePercentAt(rate, branchId) : null;
}

/** The rate whose percentage (at the branch) is the typed one, among the rates that can be chosen now; null when none is: a percentage of its own. */
export function rateMatching(rates: readonly TaxRateDto[], percent: number, branchId: string | null): TaxRateDto | null {
  return rates.find((r) => r.isActive && !r.isExempt && ratePercentAt(r, branchId) === percent) ?? null;
}

// ---- A branch's rounding, in words and by example ----------------------------------------------------------------------------------------------------------------

export const BASIS_LABELS: Readonly<Record<RoundingBasis, string>> = {
  PerBill: 'Once for each rate, on the whole bill',
  PerLine: 'On each line, then added up'
};

export const MODE_LABELS: Readonly<Record<RoundingMode, string>> = {
  HalfUp: 'To the nearest, half up',
  HalfEven: 'To the nearest, half to the even one',
  Down: 'Always down',
  Up: 'Always up'
};

export const MODES: readonly RoundingMode[] = ['HalfUp', 'HalfEven', 'Down', 'Up'];
export const BASES: readonly RoundingBasis[] = ['PerBill', 'PerLine'];

/** The units the server accepts for the bill's total, as the numbers it sends. */
export const TOTAL_UNITS: readonly number[] = ALLOWED_TOTAL_UNITS.map(Number);

export const unitLabel = (unit: number): string => (unit === 0.01 ? 'No rounding (to the cent)' : `To the nearest ${unit.toFixed(2)}`);

export const isStandardRounding = (r: BranchRoundingDto | null | undefined): boolean => {
  const x = r ?? STANDARD_BRANCH_ROUNDING;
  return x.taxBasis === 'PerBill' && x.taxMode === 'HalfUp' && x.totalUnit === 0.01 && x.totalMode === 'HalfUp';
};

/** One line for a branch's row: "Standard" or what it does differently. */
export function roundingSummary(r: BranchRoundingDto | null | undefined): string {
  if (isStandardRounding(r)) return 'Standard';
  const x = r ?? STANDARD_BRANCH_ROUNDING;
  const parts: string[] = [];
  if (x.taxBasis !== 'PerBill' || x.taxMode !== 'HalfUp') parts.push(`tax ${x.taxBasis === 'PerLine' ? 'on each line' : 'on the bill'}, ${MODE_LABELS[x.taxMode].toLowerCase()}`);
  if (x.totalUnit !== 0.01 || x.totalMode !== 'HalfUp') parts.push(`total to ${x.totalUnit.toFixed(2)}, ${MODE_LABELS[x.totalMode].toLowerCase()}`);
  return parts.join('; ');
}

const withCommas = (decimal: string): string => {
  const [whole, fraction] = decimal.split('.');
  return `${whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${fraction ? '.' + fraction : ''}`;
};

const cents = (unit: number): bigint => BigInt(Math.round(unit * 100));

/** A bill total of `amount` (decimal text) rounded to `unit` by `mode`, as decimal text with two places. */
export function roundedTotal(amount: string, unit: number, mode: RoundingMode): string {
  const u = cents(unit);
  const total = fromCents(BigInt(show(dec(amount)).replace('.', '')));
  return show(fromCents(round(div(total, fromCents(u)), mode) * u));
}

/** A bill total that falls exactly half way between two steps of the unit, to show what the mode does there; null for 0.05 (and 0.01), where no whole-cent total can. */
const halfWayTotal = (unit: number): string | null => (unit === 0.1 ? '1234.55' : unit === 0.5 ? '1234.25' : unit === 1 ? '1234.50' : null);

/** The sentences under the rounding choices: what the bill's total, and the tax, come to by the rule chosen. */
export function roundingExamples(r: BranchRoundingDto): { readonly total: string; readonly halfWay: string | null; readonly taxBasis: string; readonly taxMode: string } {
  const total = (amount: string): string => withCommas(roundedTotal(amount, r.totalUnit, r.totalMode));
  const sample = '1234.57';
  const totalLine = r.totalUnit === 0.01
    ? `The total is not rounded: a bill of ${withCommas(sample)} is charged ${total(sample)}.`
    : `A bill of ${withCommas(sample)} is charged ${total(sample)}.`;
  const half = halfWayTotal(r.totalUnit);
  const halfLine = half ? `A bill of ${withCommas(half)}, half way between two steps, is charged ${total(half)}.` : null;

  const rule: TaxRoundingRule = { basis: r.taxBasis, taxMode: r.taxMode, totalUnit: '0.01', totalMode: 'HalfUp' };
  const taxOf = (lines: readonly { unitPrice: string; quantity: string }[], percent: string): string =>
    show(calculateOrder(lines.map((l) => ({ unitPrice: l.unitPrice, modifierPerUnit: '0', quantity: l.quantity, discount: '0' })), '0', '0', { ...legacyContext(percent, false), rule }).taxTotal);
  const one = taxOf([{ unitPrice: '1.10', quantity: '1' }], '7.5');
  const three = taxOf([{ unitPrice: '1.10', quantity: '1' }, { unitPrice: '1.10', quantity: '1' }, { unitPrice: '1.10', quantity: '1' }], '7.5');
  const basisLine = r.taxBasis === 'PerBill'
    ? `Three items of 1.10 taxed at 7.5% carry 0.2475 of tax: charged as ${three}.`
    : `Three items of 1.10 taxed at 7.5% carry 0.0825 of tax each: charged as ${one} each, ${three} in all.`;
  const modeTax = taxOf([{ unitPrice: '0.25', quantity: '1' }], '10');
  const modeLine = `An item of 0.25 taxed at 10% carries 0.025 of tax: charged as ${modeTax}.`;
  return { total: totalLine, halfWay: halfLine, taxBasis: basisLine, taxMode: modeLine };
}
