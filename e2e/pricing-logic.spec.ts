import { expect, test } from '@playwright/test';
import { CUSTOM_PLAN_CODE, PlanSelectionDto, PricingCurrency } from '../src/app/core/models/pricing.model';
import { fallbackCatalog } from '../src/app/core/pricing/pricing.fallback';
import {
  describeSelection, formatMinor, isSellablePlan, limitsText, majorText, monthsFreeText, newSelection, parseMajor, parseSelectionQuery, planModules, selectionToQuery,
  selectionsEqual, tidySelection, tierFeatures, tierList
} from '../src/app/core/pricing/pricing.logic';

/**
 * The pure helpers behind the plans and pricing screens: money text, an operator's typed prices, a plan selection as a query string (the pricing page hands it to registration) and the tier
 * cards' words. No browser and no server, in the style of money-sums.spec.ts. Nothing under test works out a price that is billed (the server does that, Hard stop 2): this holds what is SHOWN.
 */

const queryOf = (q: Record<string, string>) => (name: string): string | null => q[name] ?? null;

test.describe('Money text', () => {
  test('naira carries the naira sign and dollars the dollar sign, whole amounts have no empty decimals', () => {
    expect(formatMinor(1_000_000, 'NGN')).toBe('₦10,000');
    expect(formatMinor(15_000_000, 'NGN')).toBe('₦150,000');
    expect(formatMinor(1_000_050, 'NGN')).toBe('₦10,000.50');
    expect(formatMinor(700, 'USD')).toBe('$7');
    expect(formatMinor(750, 'USD')).toBe('$7.50');
    expect(formatMinor(99_000, 'USD')).toBe('$990');
    expect(formatMinor(0, 'NGN')).toBe('₦0');
  });

  test('a figure that is not a whole number of minor units is refused, never printed (money is never floating point)', () => {
    expect(() => formatMinor(10.5, 'NGN')).toThrow(RangeError);
    expect(() => formatMinor(Number.NaN, 'USD')).toThrow(RangeError);
  });

  test('typed prices become minor units with whole-number maths, and come back as the text that was typed', () => {
    expect(parseMajor('10000')).toBe(1_000_000);
    expect(parseMajor('10,000')).toBe(1_000_000);
    expect(parseMajor(' 10000.5 ')).toBe(1_000_050);
    expect(parseMajor('0.05')).toBe(5);
    expect(parseMajor('7')).toBe(700);
    expect(parseMajor('0.1')).toBe(10);
    for (const bad of ['', 'abc', '-5', '10.999', '1e5', '10 000 000 000 000', '₦10', '10.']) expect(parseMajor(bad), `"${bad}"`).toBeNull();
    for (const minor of [0, 5, 700, 750, 1_000_000, 1_000_050, 15_000_000]) expect(parseMajor(majorText(minor)), String(minor)).toBe(minor);
    expect(majorText(1_000_050)).toBe('10000.50');
    expect(majorText(1_000_000)).toBe('10000');
  });

  test('the yearly deal is said in words from the number of free months the catalogue gives', () => {
    expect(monthsFreeText(2)).toBe('Two months free');
    expect(monthsFreeText(1)).toBe('One month free');
    expect(monthsFreeText(3)).toBe('Three months free');
    expect(monthsFreeText(0)).toBe('');
    expect(monthsFreeText(12)).toBe('');
    expect(monthsFreeText(2.5)).toBe('');
  });
});

test.describe('A selection as a query string', () => {
  test('a tier with extras goes out and comes back the same, and only what differs from the plain tier is written', () => {
    const sel: PlanSelectionDto = { planCode: 'pro', interval: 'Yearly', extraBranches: 2, extraStaffPacks: 0, messagePacks: 1, modules: ['head_office', 'table_ordering'] };
    const q = selectionToQuery(sel);
    expect(q).toEqual({ plan: 'pro', interval: 'yearly', branches: '2', messages: '1', modules: 'head_office,table_ordering' });
    expect(q['staff']).toBeUndefined();
    expect(parseSelectionQuery(queryOf(q))).toEqual(sel);
    expect(selectionToQuery(newSelection('essential'))).toEqual({ plan: 'essential', interval: 'monthly' });
  });

  test('a link that was typed, edited or is old is read defensively: nothing odd gets through, and no plan means no selection', () => {
    expect(parseSelectionQuery(queryOf({}))).toBeNull();
    expect(parseSelectionQuery(queryOf({ interval: 'yearly' }))).toBeNull();
    expect(parseSelectionQuery(queryOf({ plan: '' }))).toBeNull();
    expect(parseSelectionQuery(queryOf({ plan: '<script>' }))).toBeNull();
    expect(parseSelectionQuery(queryOf({ plan: 'a'.repeat(80) }))).toBeNull();
    expect(parseSelectionQuery(queryOf({ plan: '../../x' }))).toBeNull();

    const odd = parseSelectionQuery(queryOf({ plan: ' PRO ', interval: 'weekly', branches: '-3', staff: '2.5', messages: '99999', modules: 'head_office,HEAD_OFFICE,x y,;drop,table_ordering,' }));
    expect(odd).toEqual({ planCode: 'pro', interval: 'Monthly', extraBranches: 0, extraStaffPacks: 0, messagePacks: 100, modules: ['head_office', 'table_ordering'] });

    const many = parseSelectionQuery(queryOf({ plan: 'custom', modules: Array.from({ length: 100 }, (_, i) => `module_${i}`).join(',') }));
    expect(many?.modules.length).toBeLessThanOrEqual(40);
    expect(parseSelectionQuery(queryOf({ plan: 'custom', branches: '500' }))?.extraBranches).toBe(100);
    expect(parseSelectionQuery(queryOf({ plan: 'custom', staff: '500' }))?.extraStaffPacks).toBe(200);
  });

  test('a selection sent on is never a price: it carries a plan code, an interval, quantities and module keys only', () => {
    const sel = parseSelectionQuery(queryOf({ plan: 'pro', priceMinor: '1', total: '1', currency: 'USD', monthlyMinor: '1' }));
    expect(Object.keys(sel ?? {}).sort()).toEqual(['extraBranches', 'extraStaffPacks', 'interval', 'messagePacks', 'modules', 'planCode']);
  });

  test('two selections are the same when they say the same thing, whatever order the modules came in', () => {
    const a: PlanSelectionDto = { ...newSelection('plus'), modules: ['kds_integration', 'head_office'] };
    expect(selectionsEqual(a, { ...a, modules: ['head_office', 'kds_integration'] })).toBe(true);
    expect(selectionsEqual(a, { ...a, interval: 'Yearly' })).toBe(false);
    expect(selectionsEqual(a, { ...a, extraBranches: 1 })).toBe(false);
    expect(selectionsEqual(a, { ...a, modules: ['kds_integration'] })).toBe(false);
  });
});

const CURRENCIES: readonly PricingCurrency[] = ['NGN', 'USD'];
for (const currency of CURRENCIES) {
  test.describe(`The standard price list in ${currency} and what a selection may hold`, () => {
    const catalog = fallbackCatalog(currency);

    test('five tiers in order, Enterprise priced by quote, the yearly deal ten months for twelve', () => {
      expect(tierList(catalog).map((p) => p.code)).toEqual(['essential', 'plus', 'pro', 'premium', 'enterprise']);
      expect(catalog.plans.find((p) => p.code === 'enterprise')).toMatchObject({ quoteOnly: true, monthlyMinor: null, yearlyMinor: null });
      for (const p of catalog.plans.filter((x) => !x.quoteOnly)) expect(p.yearlyMinor, p.code).toBe((p.monthlyMinor ?? 0) * catalog.yearlyMonthsCharged);
      expect(catalog.monthsFree).toBe(2);
      expect(catalog.yearlyMonthsCharged).toBe(10);
      expect(catalog.currencyCode).toBe(currency);
    });

    test('Essential starts at the owner\'s starting price', () => {
      const essential = catalog.plans.find((p) => p.code === 'essential');
      expect(essential?.monthlyMinor).toBe(currency === 'NGN' ? 1_000_000 : 700);
    });

    test('buying the same modules one by one always costs more than the matching tier, so a tier stays the better deal', () => {
      const price = (key: string) => catalog.modules.find((m) => m.key === key)?.monthlyMinor ?? Number.NaN;
      for (const tier of tierList(catalog).filter((p) => !p.quoteOnly)) {
        const parts = catalog.custom.baseMinor + tier.modules.filter((k) => !catalog.custom.includedModules.includes(k)).reduce((sum, k) => sum + price(k), 0);
        expect(parts, `${tier.code} bought one by one`).toBeGreaterThan(tier.monthlyMinor ?? 0);
      }
    });

    test('a module nothing is built behind is shown "coming soon" and never offered', () => {
      const soon = catalog.modules.filter((m) => !m.available).map((m) => m.key).sort();
      expect(soon).toEqual(['enterprise_api', 'hotel_pms_room_charging']);
      const sel = tidySelection({ ...newSelection(CUSTOM_PLAN_CODE), modules: ['hotel_pms_room_charging', 'head_office', 'enterprise_api'] }, catalog);
      expect(sel.modules).toEqual(['head_office']);
      expect(tierFeatures(catalog, 'enterprise').filter((f) => /coming soon/.test(f)).length).toBe(2);
      for (const tier of ['essential', 'plus', 'pro', 'premium']) expect(tierFeatures(catalog, tier).join('|'), tier).not.toMatch(/coming soon/);
    });

    test('a module the starting point already holds cannot be added again, quantities are held inside the limits, and an unknown plan is not sellable', () => {
      expect(planModules(catalog, 'plus')).toContain('messaging');
      expect(planModules(catalog, CUSTOM_PLAN_CODE)).toEqual(['core_pos']);
      expect(planModules(catalog, 'nope')).toEqual([]);
      const sel = tidySelection({ planCode: 'plus', interval: 'Yearly', extraBranches: 500, extraStaffPacks: -4, messagePacks: 2.9, modules: ['messaging', 'head_office', 'head_office', 'not_a_module'] }, catalog);
      expect(sel).toEqual({ planCode: 'plus', interval: 'Yearly', extraBranches: 100, extraStaffPacks: 0, messagePacks: 2, modules: ['head_office'] });
      expect(isSellablePlan(catalog, 'pro')).toBe(true);
      expect(isSellablePlan(catalog, CUSTOM_PLAN_CODE)).toBe(true);
      expect(isSellablePlan(catalog, 'enterprise')).toBe(false);
      expect(isSellablePlan(catalog, 'express-bar')).toBe(false);
    });

    test('message packs are kept only with the Messaging module (the server refuses them without it): from the plan or bought on top', () => {
      const packs = (sel: Partial<PlanSelectionDto>) => tidySelection({ ...newSelection('essential'), messagePacks: 3, ...sel }, catalog).messagePacks;
      expect(packs({})).toBe(0);                                                    // Essential has no Messaging
      expect(packs({ planCode: CUSTOM_PLAN_CODE })).toBe(0);                        // nor does the base of build your own
      expect(packs({ planCode: CUSTOM_PLAN_CODE, modules: ['messaging'] })).toBe(3); // bought on top
      expect(packs({ planCode: 'plus' })).toBe(3);                                  // Plus includes it
      expect(packs({ planCode: 'premium' })).toBe(3);
    });

    test('each tier card says what it builds on, its limits and only the modules it adds', () => {
      const essential = tierFeatures(catalog, 'essential');
      expect(essential[0]).toBe('1 branch');
      expect(essential).toContain('3 staff');
      expect(essential).toContain('Core POS');
      expect(essential.join('|')).not.toMatch(/Everything in/);

      const plus = tierFeatures(catalog, 'plus');
      expect(plus[0]).toBe('Everything in Essential');
      expect(plus).toContain('Messaging');
      expect(plus).not.toContain('Core POS');

      const premium = tierFeatures(catalog, 'premium');
      expect(premium).toContain('Unlimited orders');
      expect(premium).toContain('500 SMS and WhatsApp messages a month');
      expect(tierFeatures(catalog, 'nope')).toEqual([]);
    });
  });
}

test.describe('Words for limits and selections', () => {
  test('limits read in plain words and null is unlimited', () => {
    expect(limitsText({ maxBranches: 1, maxStaff: 3, maxMonthlyOrders: 3000 })).toEqual(['1 branch', '3 staff', '3,000 orders a month']);
    expect(limitsText({ maxBranches: null, maxStaff: null, maxMonthlyOrders: null })).toEqual(['Unlimited branches', 'Unlimited staff', 'Unlimited orders']);
  });

  test('a selection is described in one line for the registration summary', () => {
    const catalog = fallbackCatalog('NGN');
    expect(describeSelection({ planCode: 'pro', interval: 'Yearly', extraBranches: 2, extraStaffPacks: 0, messagePacks: 0, modules: [] }, catalog)).toBe('Pro, yearly, 2 extra branches');
    expect(describeSelection({ planCode: 'custom', interval: 'Monthly', extraBranches: 1, extraStaffPacks: 3, messagePacks: 1, modules: ['head_office'] }, catalog))
      .toBe('Build your own, monthly, 1 extra branch, 3 extra staff packs, 1 message pack, 1 extra module');
    expect(describeSelection(newSelection('essential'), null, 'Essential')).toBe('Essential, monthly');
  });
});
