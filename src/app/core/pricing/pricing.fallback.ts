/**
 * The standard price list as it is seeded, for the first paint, the prerendered pages and a failed fetch of the live one.
 *
 * Mirrors SubscriptionCatalog (backend), keep in sync (constitution Article 4.2). The LIVE catalogue is the platform operator's price book and can differ
 * from this: a page showing this list says so (it is "not live") and never offers the builder on it, because the builder prices through the server.
 * Figures are in minor units (kobo and cents).
 */
import { FEATURES, FeatureCode } from '../models/rbac.model';
import { MODULE_LABELS } from '../models/reference-data';
import {
  CatalogModuleDto, CatalogPlanDto, CUSTOM_PLAN_CODE, PricingCatalogDto, PricingCurrency
} from '../models/pricing.model';

/** Monthly prices as [naira, dollars]. */
type Pair = readonly [number, number];
const price = (pair: Pair, currency: PricingCurrency): number => pair[currency === 'NGN' ? 0 : 1] * 100;

const YEARLY_MONTHS_CHARGED = 10;

const ESSENTIAL: readonly FeatureCode[] = [FEATURES.CORE_POS, FEATURES.INVENTORY, FEATURES.PRICE_LOOKUP];
const PLUS: readonly FeatureCode[] = [...ESSENTIAL, FEATURES.RECIPE_DEPLETION, FEATURES.FINANCIAL_REPORTING, FEATURES.LOYALTY_GIFT_CARDS, FEATURES.MESSAGING];
const PRO: readonly FeatureCode[] = [...PLUS, FEATURES.KDS, FEATURES.BULK_WEIGHED_AUDIT, FEATURES.ADVANCED_POUR_ANALYTICS, FEATURES.MULTI_BRANCH_TRANSFERS, FEATURES.ADVANCED_ANALYTICS];
const PREMIUM: readonly FeatureCode[] = [...PRO, FEATURES.HEAD_OFFICE, FEATURES.LOSS_PREVENTION, FEATURES.TABLE_ORDERING];
const ENTERPRISE: readonly FeatureCode[] = [...PREMIUM, FEATURES.HOTEL_PMS, FEATURES.ENTERPRISE_API];

/** Nothing is built behind these yet: shown "coming soon" and never sold. */
const NOT_BUILT: ReadonlySet<string> = new Set([FEATURES.HOTEL_PMS, FEATURES.ENTERPRISE_API]);

interface TierSeed {
  code: string; name: string; description: string; monthly: Pair | null; maxBranches: number | null; maxStaff: number | null;
  maxMonthlyOrders: number | null; messages: number; modules: readonly FeatureCode[];
}

const TIERS: readonly TierSeed[] = [
  { code: 'essential', name: 'Essential', description: 'One site that needs a fast till and stock control.', monthly: [10_000, 7], maxBranches: 1, maxStaff: 3, maxMonthlyOrders: 3_000, messages: 0, modules: ESSENTIAL },
  { code: 'plus', name: 'Plus', description: 'A growing business that wants recipes, loyalty and the books.', monthly: [25_000, 17], maxBranches: 1, maxStaff: 10, maxMonthlyOrders: 15_000, messages: 0, modules: PLUS },
  { code: 'pro', name: 'Pro', description: 'A few branches, a kitchen and tighter control of stock.', monthly: [60_000, 40], maxBranches: 3, maxStaff: 30, maxMonthlyOrders: 60_000, messages: 0, modules: PRO },
  { code: 'premium', name: 'Premium', description: 'Many branches run from a head office, with loss prevention.', monthly: [150_000, 99], maxBranches: 10, maxStaff: 100, maxMonthlyOrders: null, messages: 500, modules: PREMIUM },
  { code: 'enterprise', name: 'Enterprise', description: 'Groups and chains. Priced with you.', monthly: null, maxBranches: null, maxStaff: null, maxMonthlyOrders: null, messages: 5_000, modules: ENTERPRISE }
];

/** Rate card: every module that can be bought one by one, with its monthly price. */
const RATE_CARD: readonly (readonly [FeatureCode, Pair])[] = [
  [FEATURES.INVENTORY, [4_000, 3]], [FEATURES.PRICE_LOOKUP, [2_000, 2]], [FEATURES.RECIPE_DEPLETION, [6_000, 4]], [FEATURES.FINANCIAL_REPORTING, [6_000, 4]],
  [FEATURES.LOYALTY_GIFT_CARDS, [6_000, 4]], [FEATURES.MESSAGING, [3_000, 2]], [FEATURES.KDS, [10_000, 7]], [FEATURES.BULK_WEIGHED_AUDIT, [10_000, 7]],
  [FEATURES.ADVANCED_POUR_ANALYTICS, [10_000, 7]], [FEATURES.MULTI_BRANCH_TRANSFERS, [10_000, 7]], [FEATURES.ADVANCED_ANALYTICS, [12_000, 8]],
  [FEATURES.HEAD_OFFICE, [30_000, 20]], [FEATURES.LOSS_PREVENTION, [25_000, 17]], [FEATURES.TABLE_ORDERING, [15_000, 10]]
];

const CUSTOM_BASE: Pair = [8_000, 5];
const EXTRA_BRANCH: Pair = [7_000, 5];
const STAFF_PACK: Pair = [2_500, 2];
const MESSAGE_PACK: Pair = [4_000, 3];

/** The standard list in one currency. */
export function fallbackCatalog(currency: PricingCurrency): PricingCatalogDto {
  const plans: CatalogPlanDto[] = TIERS.map((t, i) => ({
    code: t.code, name: t.name, description: t.description,
    monthlyMinor: t.monthly ? price(t.monthly, currency) : null,
    yearlyMinor: t.monthly ? price(t.monthly, currency) * YEARLY_MONTHS_CHARGED : null,
    quoteOnly: t.monthly === null, maxBranches: t.maxBranches, maxStaff: t.maxStaff, maxMonthlyOrders: t.maxMonthlyOrders,
    monthlyMessageAllowance: t.messages, modules: [...t.modules], sortOrder: (i + 1) * 10
  }));
  const priced: CatalogModuleDto[] = RATE_CARD.map(([key, pair]) => ({ key, name: MODULE_LABELS[key], description: '', monthlyMinor: price(pair, currency), available: true }));
  const unbuilt: CatalogModuleDto[] = [...NOT_BUILT].map((key) => ({ key, name: MODULE_LABELS[key as FeatureCode], description: '', monthlyMinor: null, available: false }));
  return {
    currencyCode: currency, currencies: ['NGN', 'USD'], yearlyMonthsCharged: YEARLY_MONTHS_CHARGED, monthsFree: 12 - YEARLY_MONTHS_CHARGED,
    plans,
    custom: { code: CUSTOM_PLAN_CODE, baseMinor: price(CUSTOM_BASE, currency), baseBranches: 1, baseStaff: 3, baseMaxMonthlyOrders: 15_000, includedModules: [FEATURES.CORE_POS] },
    modules: [...priced, ...unbuilt],
    extras: {
      branch: { unitMinor: price(EXTRA_BRANCH, currency) },
      staffPack: { unitMinor: price(STAFF_PACK, currency), size: 5 },
      messagePack: { unitMinor: price(MESSAGE_PACK, currency), size: 500 }
    }
  };
}
