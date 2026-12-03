/**
 * Tax rates: the company's list, their dated percentages and a branch's own percentage, and how a branch rounds (owner's decisions, 2026-11-24).
 * Mirrors the backend's `TaxModels.cs` (`ZestPoint.Data/ViewModel`), keep in sync (Article 4). The rounding words are the ones `core/tax-math.ts` already uses.
 */
import { RoundingBasis, RoundingMode } from '../tax-math';

export type { RoundingBasis, RoundingMode };

/** A rate as an item card or a till needs it: the percentage in force now and the next change. */
export interface TaxInfoDto {
  /** Null only for a company whose settings were never opened (they are made the first time they are). */
  readonly rateId: string | null;
  readonly name: string;
  readonly percent: number;
  readonly inclusive: boolean;
  readonly isExempt: boolean;
  readonly nextPercent: number | null;
  readonly nextFromUtc: string | null;
}

/** Where a dated percentage stands now: the one in force, one that starts later (can be cancelled), a replaced one kept as history, or a scheduled change that was called off. */
export type TaxVersionState = 'current' | 'scheduled' | 'past' | 'cancelled';

export interface TaxRateVersionDto {
  readonly id: string;
  /** Null only on a branch version: "from this date follow the company's percentage again". */
  readonly percent: number | null;
  readonly effectiveFromUtc: string;
  readonly cancelledAtUtc: string | null;
  readonly createdByName: string | null;
  readonly cancelledByName: string | null;
  readonly state: TaxVersionState;
}

/** A branch that has a percentage of its own for a rate (only branches the caller works at are listed). */
export interface TaxRateBranchDto {
  readonly branchId: string;
  readonly branchName: string;
  /** What this branch charges for the rate now. */
  readonly percent: number;
  /** True: the branch's own percentage. False: it follows the company's. */
  readonly fromBranch: boolean;
  readonly nextPercent: number | null;
  readonly nextFromUtc: string | null;
  /** The branch's own versions, newest first. Empty for a caller without the company right. */
  readonly versions: readonly TaxRateVersionDto[];
}

export interface TaxRateDto {
  readonly id: string;
  readonly name: string;
  /** The system Exempt rate: no percentage, never renamed or switched off. */
  readonly isExempt: boolean;
  readonly isSystem: boolean;
  /** Switched off: not offered for new items; the items and bills that hold it keep it. */
  readonly isActive: boolean;
  /** The company's default rate: what an item with no rate of its own is charged. */
  readonly isDefault: boolean;
  readonly sortOrder: number;
  readonly outputAccountId: string | null;
  readonly outputAccountName: string | null;
  /** The company's percentage now (0 for Exempt) and the next scheduled change. */
  readonly percent: number;
  readonly nextPercent: number | null;
  readonly nextFromUtc: string | null;
  /** How many items hold this rate. Only for callers with the company right (0 otherwise). */
  readonly usedByItems: number;
  /** The company's versions, newest start first. Empty for a caller without the company right. */
  readonly versions: readonly TaxRateVersionDto[];
  readonly branches: readonly TaxRateBranchDto[];
  readonly rowVersion: string;
}

export interface CreateTaxRateRequest {
  name: string;
  percent: number;
  /** A liability account of the ledger that this rate's tax is kept in. Null: the company's Tax collected account. */
  outputAccountId: string | null;
  isActive: boolean;
}

/** What a rate's screen edits besides its percentage (a dated version). `outputAccountId` is the ledger account the rate's tax is kept in; null is the company's Tax collected account. */
export interface UpdateTaxRateRequest {
  name: string;
  isActive: boolean;
  sortOrder: number;
  outputAccountId: string | null;
  rowVersion: string | null;
}

export interface AddTaxRateVersionRequest {
  percent: number;
  /** UTC. Left out (null): now. */
  effectiveFromUtc: string | null;
}

export interface AddTaxRateBranchVersionRequest {
  /** The branch's own percentage from the date, or null: from that date follow the company's percentage again. */
  percent: number | null;
  effectiveFromUtc: string | null;
}

/** How a branch rounds. A bill copies the rule when it is opened, so a change never touches a bill that is already open. */
export interface BranchRoundingDto {
  taxBasis: RoundingBasis;
  taxMode: RoundingMode;
  /** The unit the bill's total is rounded to: 0.01 (no rounding), 0.05, 0.10, 0.50 or 1.00. */
  totalUnit: number;
  totalMode: RoundingMode;
}

export const STANDARD_BRANCH_ROUNDING: BranchRoundingDto = { taxBasis: 'PerBill', taxMode: 'HalfUp', totalUnit: 0.01, totalMode: 'HalfUp' };

/**
 * One rate's row in a bill's tax summary (a bill's own and the receipt's): what the lines at the rate came to before tax, the tax on them, and the two added up. A rate whose prices include
 * the tax and the same rate on an item whose prices do not are one row. Net plus tax is gross on every row. Mirrors the backend's `TaxSummaryRowDto`.
 */
export interface TaxSummaryRowDto {
  /** Null for tax at a bill's own old rate (a bill from before rates). */
  readonly rateId: string | null;
  readonly name: string;
  /** The percentage the lines were taxed at; 0 for Exempt. */
  readonly percent: number;
  readonly isExempt: boolean;
  readonly net: number;
  readonly tax: number;
  readonly gross: number;
}

/** The tax the refunds of a bill have given back in one rate. Mirrors the backend's `RefundTaxRowDto`. */
export interface RefundTaxRowDto {
  readonly rateId: string | null;
  readonly name: string;
  readonly percent: number;
  readonly tax: number;
}

/** One share of a package's price that is taxed at one rate and mode (per one package). Mirrors the backend's `PackageTaxPartDto`. */
export interface PackageTaxPartDto {
  readonly rateId: string | null;
  readonly name: string;
  readonly percent: number;
  readonly inclusive: boolean;
  readonly isExempt: boolean;
  readonly amount: number;
  /** No discount may come off this share. */
  readonly noDiscount: boolean;
}

/**
 * Where an offline cash payment differed from what the server worked the bill out to (backend section 70): an excess owed back to the customer, or a shortfall left as the bill's balance.
 * Mirrors the backend's `PriceDifferenceDto`.
 */
export interface PriceDifferenceDto {
  readonly id: string;
  readonly paymentId: string;
  readonly kind: 'OwedBack' | 'Shortfall';
  readonly amount: number;
  readonly tillTotal: number | null;
  readonly serverTotal: number;
  readonly taken: number;
  readonly recordedAtUtc: string;
  readonly status: 'Open' | 'Cleared';
  readonly clearedHow: 'PaidBack' | 'WrittenOff' | 'Collected' | null;
  readonly clearedAtUtc: string | null;
  readonly clearedByName: string | null;
  readonly clearedReason: string | null;
}
