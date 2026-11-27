import type { ProductDto } from '../models/ops.model';
import type { BranchRoundingDto, PackageTaxPartDto, TaxInfoDto } from '../models/tax.model';
import { STANDARD_ROUNDING, isAllowedTotalUnit, num, percentAt } from '../tax-math';
import type { Dec, TaxLinePart, TaxRoundingRule, TaxTreatment, TaxVersionFact } from '../tax-math';

/**
 * What the till knows of tax when it prices a line itself (offline-first: the server recomputes the bill when it syncs and its figures replace these).
 * It reads only what the server put on the catalogue (`ProductDto.tax`, `package.parts`) and on the branch (`BranchDto.rounding`); it never invents a rate.
 * The server stays the authority (Hard stop 2): nothing here is ever sent as a rate, a percentage or a total.
 */

/** The percentage a rate charges at `atMs` (the device's own clock), from the percentage the catalogue says is in force and the next change it carries. */
export function percentAtDevice(info: Pick<TaxInfoDto, 'percent' | 'nextPercent' | 'nextFromUtc'>, atMs: number): number {
  const versions: TaxVersionFact[] = [{ effectiveFromUtc: Number.MIN_SAFE_INTEGER, percent: info.percent, cancelledAtUtc: null, createdAtUtc: 0 }];
  const next = info.nextFromUtc ? Date.parse(info.nextFromUtc.endsWith('Z') || /[+-]\d\d:\d\d$/.test(info.nextFromUtc) ? info.nextFromUtc : info.nextFromUtc + 'Z') : NaN;
  if (info.nextPercent !== null && info.nextPercent !== undefined && Number.isFinite(next)) versions.push({ effectiveFromUtc: next, percent: info.nextPercent, cancelledAtUtc: null, createdAtUtc: 1 });
  return num(percentAt(versions, null, atMs).percent);
}

/** The rate a line is added at, as a line holds it: the percentage is the one in force at `atMs` and there is no "next change" (the line keeps what it was taxed at). */
export function lineTaxOf(info: TaxInfoDto, atMs: number): TaxInfoDto {
  const percent = info.isExempt ? 0 : percentAtDevice(info, atMs);
  return { rateId: info.rateId, name: info.name, percent, inclusive: info.isExempt || percent <= 0 ? false : info.inclusive, isExempt: info.isExempt, nextPercent: null, nextFromUtc: null };
}

const keyOfPart = (p: PackageTaxPartDto): string => [p.rateId ?? `name:${p.name}`, p.isExempt ? 0 : p.percent, p.isExempt, p.inclusive].join('|');

/**
 * The rate and shares a product's line is added with, as the server decides them (`OrderTaxes.OfPackage`): an ordinary product is taxed at its rate; a package whose contents are all taxed alike
 * (one rate and mode, nothing in it that allows no discount next to something that does) is an ordinary line at that rate, its options included; any other package's own price is taxed at the
 * product's own treatment (the default) and its shares by rate stay on the line as parts. The line gets no rate at all when the catalogue named none (an older server): the till then taxes it
 * at the bill's own old rate, as it always did.
 */
export function lineTaxFor(product: ProductDto, atMs: number): { tax: TaxInfoDto | null; parts: readonly PackageTaxPartDto[] } {
  const own = product.tax ? lineTaxOf(product.tax, atMs) : null;
  const pkg = product.package;
  const shares = pkg?.parts ?? [];
  if (!pkg || !own || shares.length === 0) return { tax: own, parts: [] };
  if (!pkg.mixed && new Set(shares.map(keyOfPart)).size === 1) {
    const only = shares[0]!;
    return { tax: { rateId: only.rateId, name: only.name, percent: only.isExempt ? 0 : only.percent, inclusive: only.inclusive, isExempt: only.isExempt, nextPercent: null, nextFromUtc: null }, parts: [] };
  }
  return { tax: own, parts: shares };
}

/** A line's rate as the maths takes it. */
export const treatmentOf = (t: TaxInfoDto): TaxTreatment => ({ rateId: t.rateId, name: t.name, percent: t.isExempt ? 0 : t.percent, inclusive: t.inclusive, isExempt: t.isExempt });

/** A package's shares as the maths takes them (per one package). */
export const linePartsOf = (parts: readonly PackageTaxPartDto[] | undefined): readonly TaxLinePart[] | null =>
  parts && parts.length > 0
    ? parts.map((p) => ({ tax: { rateId: p.rateId, name: p.name, percent: p.isExempt ? 0 : p.percent, inclusive: p.inclusive, isExempt: p.isExempt }, amount: p.amount, noDiscount: p.noDiscount }))
    : null;

/** The branch's rounding rule as the maths takes it; the standard rule when the bill carries none (a bill from before the rule) or a unit the maths does not know. */
export function roundingRuleOf(r: BranchRoundingDto | null | undefined): TaxRoundingRule {
  if (!r) return STANDARD_ROUNDING;
  const unit: Dec = r.totalUnit;
  return isAllowedTotalUnit(unit) ? { basis: r.taxBasis, taxMode: r.taxMode, totalUnit: unit, totalMode: r.totalMode } : STANDARD_ROUNDING;
}
