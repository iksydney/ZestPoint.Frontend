/**
 * Pure helpers for the plans and pricing screens: money text, the typed-in money of the operator's price book, and a person's plan selection
 * as a query string (the pricing page hands it to registration). No Angular, no browser, so e2e/pricing-logic.spec.ts runs them in plain Node.
 *
 * Nothing here works out a price that is billed: every total shown comes from a server answer (Hard stop 2).
 */
import type { BillingInterval } from '../models/subscription.model';
import {
  CatalogPlanDto, CUSTOM_PLAN_CODE, PlanSelectionDto, PricingCatalogDto, QuoteDto, SELECTION_LIMITS
} from '../models/pricing.model';
import type { FeatureCode } from '../models/rbac.model';
import { MODULE_LABELS } from '../models/reference-data';

// ---- Money -------------------------------------------------------------------------------------------

const FORMATTERS = new Map<string, Intl.NumberFormat>();

function formatter(currency: string, wholeOnly: boolean): Intl.NumberFormat {
  const key = `${currency}|${wholeOnly}`;
  let f = FORMATTERS.get(key);
  if (!f) {
    // NGN is written with the naira sign and USD with the dollar sign, whatever the visitor's own language: the sign is part of the price.
    f = new Intl.NumberFormat(currency === 'NGN' ? 'en-NG' : 'en-US', {
      style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: wholeOnly ? 0 : 2, maximumFractionDigits: wholeOnly ? 0 : 2
    });
    FORMATTERS.set(key, f);
  }
  return f;
}

/**
 * An amount in minor units (kobo, cents) as text: 1_000_000 in NGN is "₦10,000", 750 in USD is "$7.50". Whole amounts drop the empty decimals.
 * A figure that is not a whole number of minor units is a bug in the caller, so it is refused rather than printed.
 */
export function formatMinor(minor: number, currency: string): string {
  if (!Number.isSafeInteger(minor)) throw new RangeError(`Money must be a whole number of minor units, got ${minor}.`);
  const whole = minor % 100 === 0;
  return formatter(currency, whole).format(minor / 100);
}

/**
 * Typed money (major units) to minor units, with whole-number maths on the digits: "10000" is 1_000_000, "10,000.5" is 1_000_050. Null when the text is
 * not an amount (empty, a letter, a negative, more than two decimals, absurdly large).
 */
export function parseMajor(text: string): number | null {
  const t = text.trim().replace(/,/g, '');
  const m = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(t);
  if (!m) return null;
  const whole = Number(m[1]);
  const fraction = Number((m[2] ?? '').padEnd(2, '0'));
  const minor = whole * 100 + fraction;
  return Number.isSafeInteger(minor) ? minor : null;
}

/** Minor units as the text an operator types back into a price box: 1_000_050 is "10000.50", 1_000_000 is "10000". */
export function majorText(minor: number): string {
  const whole = Math.trunc(minor / 100);
  const fraction = minor % 100;
  return fraction === 0 ? String(whole) : `${whole}.${String(fraction).padStart(2, '0')}`;
}

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];

/** The yearly deal in words, from the catalogue's own number of free months: "Two months free". Empty when a year has no free months. */
export function monthsFreeText(monthsFree: number): string {
  if (!Number.isInteger(monthsFree) || monthsFree < 1 || monthsFree > 11) return '';
  return `${WORDS[monthsFree]} ${monthsFree === 1 ? 'month' : 'months'} free`;
}

// ---- A selection and its query string -----------------------------------------------------------------

export function newSelection(planCode: string, interval: BillingInterval = 'Monthly'): PlanSelectionDto {
  return { planCode, interval, extraBranches: 0, extraStaffPacks: 0, messagePacks: 0, modules: [] };
}

export function selectionsEqual(a: PlanSelectionDto, b: PlanSelectionDto): boolean {
  if (a.planCode !== b.planCode || a.interval !== b.interval || a.extraBranches !== b.extraBranches || a.extraStaffPacks !== b.extraStaffPacks || a.messagePacks !== b.messagePacks) return false;
  const x = [...a.modules].sort();
  const y = [...b.modules].sort();
  return x.length === y.length && x.every((k, i) => k === y[i]);
}

const PLAN_CODE_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const MODULE_KEY_RE = /^[a-z][a-z0-9_]{0,59}$/;
const MAX_MODULES = 40;

/** The selection as the query of a link (`/register?plan=pro&interval=yearly&branches=2`). Only what differs from the plain tier is written. */
export function selectionToQuery(sel: PlanSelectionDto): Record<string, string> {
  const q: Record<string, string> = { plan: sel.planCode, interval: sel.interval === 'Yearly' ? 'yearly' : 'monthly' };
  if (sel.extraBranches > 0) q['branches'] = String(sel.extraBranches);
  if (sel.extraStaffPacks > 0) q['staff'] = String(sel.extraStaffPacks);
  if (sel.messagePacks > 0) q['messages'] = String(sel.messagePacks);
  if (sel.modules.length > 0) q['modules'] = [...sel.modules].sort().join(',');
  return q;
}

function wholeNumber(text: string | null | undefined, max: number): number {
  if (!text || !/^\d{1,6}$/.test(text)) return 0;
  return Math.min(max, Number(text));
}

/**
 * Reads a selection back out of a query string, defensively: anything that does not look right is dropped (a link can be typed, edited or old), and no plan means no
 * selection at all. This only shapes what the page shows first; the server checks every selection again and refuses what it does not sell.
 */
export function parseSelectionQuery(get: (name: string) => string | null | undefined): PlanSelectionDto | null {
  const plan = (get('plan') ?? '').trim().toLowerCase();
  if (!PLAN_CODE_RE.test(plan)) return null;
  const interval: BillingInterval = (get('interval') ?? '').trim().toLowerCase() === 'yearly' ? 'Yearly' : 'Monthly';
  const modules = [...new Set((get('modules') ?? '').split(',').map((k) => k.trim().toLowerCase()).filter((k) => MODULE_KEY_RE.test(k)))].slice(0, MAX_MODULES);
  return {
    planCode: plan, interval, modules,
    extraBranches: wholeNumber(get('branches'), SELECTION_LIMITS.extraBranches),
    extraStaffPacks: wholeNumber(get('staff'), SELECTION_LIMITS.extraStaffPacks),
    messagePacks: wholeNumber(get('messages'), SELECTION_LIMITS.messagePacks)
  };
}

// ---- A selection against the catalogue -----------------------------------------------------------------

/** The modules a starting point already holds: a tier's own, or the base of "build your own". Empty for a plan the catalogue does not list. */
export function planModules(catalog: PricingCatalogDto, planCode: string): readonly string[] {
  if (planCode === CUSTOM_PLAN_CODE) return catalog.custom.includedModules;
  return catalog.plans.find((p) => p.code === planCode)?.modules ?? [];
}

/** Whether the catalogue can price this plan code: one of its tiers (not a quote-only one) or "build your own". */
export function isSellablePlan(catalog: PricingCatalogDto, planCode: string): boolean {
  return planCode === CUSTOM_PLAN_CODE || catalog.plans.some((p) => p.code === planCode && !p.quoteOnly);
}

/**
 * Brings a selection in line with the catalogue so the server is not sent what it will certainly refuse: modules the starting point already holds, modules that are
 * unknown or not built yet are taken out, and quantities are held inside the limits. Never touches a price (there is none in a selection).
 */
export function tidySelection(sel: PlanSelectionDto, catalog: PricingCatalogDto): PlanSelectionDto {
  const held = new Set(planModules(catalog, sel.planCode));
  const sellable = new Set(catalog.modules.filter((m) => m.available && m.monthlyMinor !== null).map((m) => m.key)); // no price here means it cannot be bought on its own
  const clamp = (n: number, max: number) => Math.max(0, Math.min(max, Math.trunc(Number.isFinite(n) ? n : 0)));
  const modules = [...new Set(sel.modules)].filter((k) => sellable.has(k) && !held.has(k));
  // The server refuses message packs for a company without the Messaging module (a plan that has it, or one bought on top), so none are kept without it.
  const canSendMessages = held.has(MESSAGING_MODULE) || modules.includes(MESSAGING_MODULE);
  return {
    ...sel,
    extraBranches: clamp(sel.extraBranches, SELECTION_LIMITS.extraBranches),
    extraStaffPacks: clamp(sel.extraStaffPacks, SELECTION_LIMITS.extraStaffPacks),
    messagePacks: canSendMessages ? clamp(sel.messagePacks, SELECTION_LIMITS.messagePacks) : 0,
    modules
  };
}

/** The module that message packs need (the server refuses a message pack without it). Mirrors the backend's selection rules, keep in sync. */
export const MESSAGING_MODULE = 'messaging';

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** One line that says what a selection is, for the registration summary and the confirmation: "Pro, yearly, 2 extra branches, 1 extra module". */
export function describeSelection(sel: PlanSelectionDto, catalog: PricingCatalogDto | null, planName?: string): string {
  const name = planName
    ?? (sel.planCode === CUSTOM_PLAN_CODE ? 'Build your own' : catalog?.plans.find((p) => p.code === sel.planCode)?.name ?? sel.planCode);
  const parts = [name, sel.interval === 'Yearly' ? 'yearly' : 'monthly'];
  if (sel.extraBranches > 0) parts.push(plural(sel.extraBranches, 'extra branch', 'extra branches'));
  if (sel.extraStaffPacks > 0) parts.push(plural(sel.extraStaffPacks, 'extra staff pack', 'extra staff packs'));
  if (sel.messagePacks > 0) parts.push(plural(sel.messagePacks, 'message pack', 'message packs'));
  if (sel.modules.length > 0) parts.push(plural(sel.modules.length, 'extra module', 'extra modules'));
  return parts.join(', ');
}

/** "3 branches, 10 staff, 15,000 orders a month": a plan's limits in words; null is "unlimited". */
export function limitsText(l: { maxBranches: number | null; maxStaff: number | null; maxMonthlyOrders: number | null }): string[] {
  const n = (v: number) => v.toLocaleString('en-US');
  return [
    l.maxBranches === null ? 'Unlimited branches' : plural(l.maxBranches, 'branch', 'branches'),
    l.maxStaff === null ? 'Unlimited staff' : `${n(l.maxStaff)} staff`,
    l.maxMonthlyOrders === null ? 'Unlimited orders' : `${n(l.maxMonthlyOrders)} orders a month`
  ];
}

/** The text of a quote's price line for a period: "₦100,000 a year" or "₦10,000 a month". */
export function periodText(q: Pick<QuoteDto, 'interval' | 'periodMinor' | 'currencyCode'>): string {
  return `${formatMinor(q.periodMinor, q.currencyCode)} a ${q.interval === 'Yearly' ? 'year' : 'month'}`;
}

// ---- A tier card's bullets, from the catalogue -----------------------------------------------------------

/** The plans a visitor can compare, cheapest first. */
export function tierList(catalog: PricingCatalogDto): readonly CatalogPlanDto[] {
  return [...catalog.plans].sort((a, b) => a.sortOrder - b.sortOrder);
}

/**
 * What a tier card says, from the catalogue alone (so a price-book or module change shows without a code change): what it builds on, its limits, its paid messages
 * and the modules it adds. A module nothing is built behind is written "(coming soon)", never as something the plan has.
 */
export function tierFeatures(catalog: PricingCatalogDto, planCode: string): string[] {
  const tiers = tierList(catalog);
  const i = tiers.findIndex((p) => p.code === planCode);
  const plan = tiers[i];
  if (!plan) return [];
  const previous = i > 0 ? tiers[i - 1] : undefined;
  const held = new Set(previous?.modules ?? []);
  const name = (key: string): string => catalog.modules.find((m) => m.key === key)?.name ?? MODULE_LABELS[key as FeatureCode] ?? key;
  const built = (key: string): boolean => catalog.modules.find((m) => m.key === key)?.available ?? true;

  const out: string[] = [];
  if (previous) out.push(`Everything in ${previous.name}`);
  out.push(...limitsText(plan));
  if (plan.monthlyMessageAllowance > 0) out.push(`${plan.monthlyMessageAllowance.toLocaleString('en-US')} SMS and WhatsApp messages a month`);
  const added = plan.modules.filter((k) => !held.has(k));
  out.push(...added.filter(built).map(name), ...added.filter((k) => !built(k)).map((k) => `${name(k)} (coming soon)`));
  return out;
}
