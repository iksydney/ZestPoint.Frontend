/**
 * Plans and pricing contracts. These MIRROR the backend view models (ZestPoint.Data/ViewModel, plan selection, quote, catalogue and price book;
 * the decision record is PRICING-DESIGN.md in the backend repository); change both together (constitution Article 4).
 *
 * Money is a whole number of MINOR units (kobo, cents) with a currency, and the SERVER works every figure out: the browser sends what a person
 * picked (a selection) and never a price, a total, a billing currency or a limit (Hard stop 2).
 */
import type { BillingInterval } from './subscription.model';

/** The currencies plans are sold in for now. */
export type PricingCurrency = 'NGN' | 'USD';
export const PRICING_CURRENCIES: readonly PricingCurrency[] = ['NGN', 'USD'];

export function isPricingCurrency(value: unknown): value is PricingCurrency {
  return value === 'NGN' || value === 'USD';
}

/** The code of the plan that "build your own" runs on (a real plan row that is never listed as a tier). */
export const CUSTOM_PLAN_CODE = 'custom';

/** What a person picked: a plan (or `custom`), how often they pay, and the extras on top. Never a price. */
export interface PlanSelectionDto {
  planCode: string;
  interval: BillingInterval;
  extraBranches: number;
  extraStaffPacks: number;
  messagePacks: number;
  /** Module keys bought on top of what the plan already includes. */
  modules: string[];
}

/** Largest quantities the server accepts (it refuses more with a plain message). Mirrors the backend's selection rules, keep in sync. */
export const SELECTION_LIMITS = { extraBranches: 100, extraStaffPacks: 200, messagePacks: 100 } as const;

export type QuoteLineKind = 'plan' | 'base' | 'module' | 'branch' | 'staff_pack' | 'message_pack';

export interface QuoteLineDto {
  kind: QuoteLineKind;
  key: string | null;
  label: string;
  quantity: number;
  unitMinor: number;
  totalMinor: number;
}

export interface QuoteLimitsDto {
  maxBranches: number | null;
  maxStaff: number | null;
  maxMonthlyOrders: number | null;
  monthlyMessageAllowance: number;
}

export interface QuoteModuleDto { key: string; name: string; fromPlan: boolean }

/** When a change would take effect: at once, at the next renewal, or free during the trial. A quote for the public page carries none. */
export type QuoteAppliesAt = 'now' | 'renewal' | 'trial';

export interface QuoteDto {
  planCode: string;
  planName: string;
  interval: BillingInterval;
  currencyCode: string;
  lines: QuoteLineDto[];
  monthlyMinor: number;
  /** What one billing period costs: the monthly price, or ten months of it for a year. */
  periodMinor: number;
  yearlySavingMinor: number;
  monthsFree: number;
  limits: QuoteLimitsDto;
  modules: QuoteModuleDto[];
  quoteOnly: boolean;
  /** Company quote only. */
  appliesAt?: QuoteAppliesAt | null;
  /** Company quote only: why the change cannot be made (a limit already in use), empty when it can. */
  problems?: string[];
  /** Company quote only: things to know before choosing (an agreed price would be replaced by the list price). They do not stop the change. */
  warnings?: string[];
}

export interface CatalogPlanDto {
  code: string;
  name: string;
  description: string;
  monthlyMinor: number | null;
  yearlyMinor: number | null;
  quoteOnly: boolean;
  maxBranches: number | null;
  maxStaff: number | null;
  maxMonthlyOrders: number | null;
  monthlyMessageAllowance: number;
  modules: string[];
  sortOrder: number;
}

export interface CatalogCustomDto {
  code: string;
  baseMinor: number;
  baseBranches: number;
  baseStaff: number;
  baseMaxMonthlyOrders: number | null;
  includedModules: string[];
}

export interface CatalogModuleDto {
  key: string;
  name: string;
  description: string;
  /** The monthly price on top of a plan; null when it cannot be bought on its own (nothing is built behind it, or it is always in the base). */
  monthlyMinor: number | null;
  /** False while nothing is built behind the module: shown "coming soon" and never sold. */
  available: boolean;
}

/** What an extra costs and, for a pack, how big it is. A price is null when the extra is not sold in this currency. */
export interface CatalogExtrasDto {
  branch: { unitMinor: number | null };
  staffPack: { unitMinor: number | null; size: number | null };
  messagePack: { unitMinor: number | null; size: number | null };
}

export interface PricingCatalogDto {
  currencyCode: string;
  currencies: string[];
  yearlyMonthsCharged: number;
  monthsFree: number;
  plans: CatalogPlanDto[];
  custom: CatalogCustomDto;
  modules: CatalogModuleDto[];
  extras: CatalogExtrasDto;
}

// ---- Platform price book (operator) ----------------------------------------------------------------

/** A price per currency, in minor units; null or missing means it is not sold in that currency. */
export type PricePair = Record<string, number | null | undefined>;

export interface PriceBookSettingsDto { yearlyMonthsCharged: number; staffPackSize: number; messagePackSize: number }

export interface PriceBookPlanDto {
  planId: string;
  code: string;
  name: string;
  isPublic: boolean;
  isQuoteOnly: boolean;
  prices: PricePair;
}

export interface PriceBookModuleDto { key: string; name: string; available: boolean; prices: PricePair }

export interface PriceBookDto {
  settings: PriceBookSettingsDto;
  currencies: string[];
  plans: PriceBookPlanDto[];
  custom: { base: PricePair };
  modules: PriceBookModuleDto[];
  extraBranch: PricePair;
  staffPack: PricePair;
  messagePack: PricePair;
  /** Sent back with a save: the reason for the change (mandatory). */
  reason: string;
  rowVersion: string;
}

