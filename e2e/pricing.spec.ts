import { Page, expect, test } from '@playwright/test';
import { newContext, registerViaUi } from './helpers';

/**
 * Plans and pricing, end to end on the real stack: the public pricing page (five plans, naira and US dollars, monthly and yearly, the "Build your own" builder), a company registering
 * from a plan link, the company's Subscription screen (change plan, customise) and the platform console's price book and agreed price.
 *
 * Only two figures are written here as numbers: Essential's starting price (NGN 10,000 a month, the owner's decision) and the "two months free" yearly deal, because everything else is in the
 * operator's price book and may be edited. The price of anything is read from the server's own answer (the price book through /api/v1/public/pricing) and compared with what the screen says.
 */

const OPERATOR_EMAIL = 'operator@zestpoint.e2e';
const OPERATOR_PASSWORD = 'Operat0r-E2E-Passw0rd!';

/** The five plans sold, cheapest first. */
const FIVE = ['essential', 'plus', 'pro', 'premium', 'enterprise'];

/** "₦1,234.50" or "$7" to a number of major units (the screens print whole amounts without decimals). */
const amount = (text: string): number => Number(text.replace(/[^0-9.]/g, ''));

/** The server's own price list in one currency (answers come wrapped as { result }). */
async function catalogOf(page: Page, currency: 'NGN' | 'USD' = 'NGN') {
  const response = await page.request.get(`/api/v1/public/pricing?currency=${currency}`);
  expect(response.ok(), await response.text()).toBe(true);
  return ((await response.json()) as { result: { currencyCode: string; plans: { code: string; quoteOnly: boolean; monthlyMinor: number | null; yearlyMinor: number | null; sortOrder: number }[]; extras: { branch: { unitMinor: number | null } } } }).result;
}

async function operatorSignIn(page: Page) {
  await page.goto('/platform/login');
  await page.getByTestId('platform-email').fill(OPERATOR_EMAIL);
  await page.getByTestId('platform-password').fill(OPERATOR_PASSWORD);
  await page.getByTestId('platform-submit').click();
  await expect(page).toHaveURL(/\/platform\/overview$/);
}

async function openCompany(page: Page, slug: string) {
  await page.getByTestId('nav-tenants').click();
  await page.getByTestId('tenant-search').fill(slug);
  await page.getByTestId('tenant-find').click();
  await page.getByTestId(`tenant-${slug}`).getByRole('link').first().click();
  await expect(page.getByTestId('detail-subscription')).toBeVisible();
}

/** Opens the public pricing page and waits until the live prices (not the standard ones shown before the page loads them) are on screen. */
async function openPricing(page: Page) {
  await page.goto('/pricing');
  await expect(page.getByTestId('pricing-cards')).toHaveAttribute('data-live', 'true');
}

test.describe('The public pricing page', () => {
  test('shows the five plans in naira, Essential from 10,000 a month, and Enterprise is quoted with the company', async ({ page }) => {
    await openPricing(page);

    for (const code of FIVE) await expect(page.getByTestId(`plan-card-${code}`)).toBeVisible();
    await expect(page.getByTestId('plan-card-essential')).toContainText('Essential');
    await expect(page.getByTestId('plan-price-essential')).toHaveText('₦10,000');
    await expect(page.getByTestId('plan-card-essential')).toContainText(/\/ month/);
    // Each dearer plan costs more than the one before it.
    const prices: number[] = [];
    for (const code of ['essential', 'plus', 'pro', 'premium']) prices.push(amount(await page.getByTestId(`plan-price-${code}`).innerText()));
    for (let i = 1; i < prices.length; i++) expect(prices[i]).toBeGreaterThan(prices[i - 1]!);

    await expect(page.getByTestId('plan-price-enterprise')).toHaveText('Talk to us');
    await expect(page.getByTestId('plan-cta-enterprise')).toHaveAttribute('href', '/contact');
    // The old bar-only names and the old yearly claim are gone.
    for (const old of ['Express Bar', 'Cocktail Pro', 'Enterprise Lounge', '20%']) await expect(page.locator('main')).not.toContainText(old);
    // An error message is not showing and the standard-prices note has gone, because the live prices arrived.
    await expect(page.getByTestId('pricing-error')).toHaveCount(0);
    await expect(page.getByTestId('pricing-standard-note')).toHaveCount(0);
  });

  test('the prices on the cards are the server\'s prices (the same list the page is built from)', async ({ page }) => {
    await openPricing(page);
    const catalog = await catalogOf(page);
    expect(catalog.currencyCode).toBe('NGN');
    const plans = [...catalog.plans].sort((x, y) => x.sortOrder - y.sortOrder);
    expect(plans.map((p) => p.code).filter((c) => FIVE.includes(c))).toEqual(FIVE);
    for (const p of plans.filter((x) => !x.quoteOnly)) {
      expect(amount(await page.getByTestId(`plan-price-${p.code}`).innerText()), p.code).toBe((p.monthlyMinor ?? 0) / 100);
    }
  });

  test('the yearly switch says "Two months free", shows the yearly price and sends the choice to registration', async ({ page }) => {
    await openPricing(page);
    const catalog = await catalogOf(page);
    const essential = catalog.plans.find((p) => p.code === 'essential')!;

    await expect(page.getByTestId('pricing-interval-switch')).toHaveAttribute('aria-checked', 'false');
    await page.getByTestId('pricing-interval-switch').click();
    await expect(page.getByTestId('pricing-interval-switch')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('pricing-free-badge')).toContainText('Two months free');
    await expect(page.getByTestId('plan-card-essential')).toContainText(/\/ year/);
    expect(amount(await page.getByTestId('plan-price-essential').innerText())).toBe(essential.yearlyMinor! / 100);
    expect(essential.yearlyMinor!).toBeLessThan(essential.monthlyMinor! * 12); // yearly costs less than twelve months
    await expect(page.getByTestId('plan-cta-pro')).toHaveAttribute('href', /plan=pro/);
    await expect(page.getByTestId('plan-cta-pro')).toHaveAttribute('href', /interval=yearly/);

    await page.getByTestId('pricing-interval-switch').click();
    await expect(page.getByTestId('plan-price-essential')).toHaveText('₦10,000');
    await expect(page.getByTestId('plan-cta-pro')).toHaveAttribute('href', /interval=monthly/);
  });

  test('naira and US dollars switch the whole page, and the choice does not change what is sold', async ({ page }) => {
    await openPricing(page);
    await expect(page.getByTestId('pricing-currency-ngn')).toHaveAttribute('aria-pressed', 'true');

    await page.getByTestId('pricing-currency-usd').click();
    await expect(page.getByTestId('pricing-currency-usd')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('plan-price-essential')).toContainText('$');
    await expect(page.getByTestId('plan-price-essential')).not.toContainText('₦');
    await expect(page.getByTestId('plan-price-premium')).toContainText('$');
    await expect(page.getByTestId('plan-price-enterprise')).toHaveText('Talk to us');

    await page.getByTestId('pricing-currency-ngn').click();
    await expect(page.getByTestId('plan-price-essential')).toHaveText('₦10,000');
  });

  test('Build your own: ticking a module and adding a branch raise the price the server works out, an included module cannot be ticked twice and an unbuilt one is "coming soon"', async ({ page }) => {
    await openPricing(page);
    await expect(page.getByTestId('pb-builder')).toBeVisible();

    await page.getByTestId('pb-start-custom').click();
    await expect(page.getByTestId('pb-quote')).toHaveAttribute('data-state', 'ready');
    const base = amount(await page.getByTestId('pb-total').innerText());
    expect(base).toBeGreaterThan(0);
    const baseRows = await page.getByTestId('pb-lines').locator('tr').count();
    expect(baseRows).toBeGreaterThanOrEqual(1);

    await page.getByTestId('pb-module-kds_integration').getByRole('checkbox').check();
    await expect(page.getByTestId('pb-quote')).toHaveAttribute('data-state', 'ready');
    await expect.poll(async () => amount(await page.getByTestId('pb-total').innerText())).toBeGreaterThan(base);
    const withModule = amount(await page.getByTestId('pb-total').innerText());
    await expect.poll(async () => page.getByTestId('pb-lines').locator('tr').count()).toBeGreaterThan(baseRows); // the module is a line of its own

    await page.getByTestId('pb-extraBranches-plus').click();
    await expect.poll(async () => amount(await page.getByTestId('pb-total').innerText())).toBeGreaterThan(withModule);
    await expect(page.getByTestId('pb-extraBranches-input')).toHaveValue('1');
    await page.getByTestId('pb-extraBranches-minus').click();
    await expect.poll(async () => amount(await page.getByTestId('pb-total').innerText())).toBe(withModule);

    // Start from a plan: what it already has is ticked and locked, and the same module cannot be bought twice.
    await page.getByTestId('pb-start-plus').click();
    await expect(page.getByTestId('pb-module-messaging')).toHaveAttribute('data-state', 'included');
    await expect(page.getByTestId('pb-module-messaging').getByRole('checkbox')).toBeChecked();
    await expect(page.getByTestId('pb-module-messaging').getByRole('checkbox')).toBeDisabled();

    // Nothing is built behind hotel room charging: it is shown as coming soon and cannot be chosen.
    await expect(page.getByTestId('pb-module-hotel_pms_room_charging')).toHaveAttribute('data-state', 'soon');
    await expect(page.getByTestId('pb-module-hotel_pms_room_charging')).toContainText('oming soon');
    await expect(page.getByTestId('pb-module-hotel_pms_room_charging').getByRole('checkbox')).toBeDisabled();
  });

  test('Build your own: the yearly price is for ten months and the summary hands the choice to registration without a price in the link', async ({ page }) => {
    await openPricing(page);
    await page.getByTestId('pb-start-custom').click();
    await expect(page.getByTestId('pb-quote')).toHaveAttribute('data-state', 'ready');
    await page.getByTestId('pb-module-inventory_management').getByRole('checkbox').check();
    await page.getByTestId('pb-extraStaffPacks-plus').click();
    await expect(page.getByTestId('pb-lines').locator('tr')).toHaveCount(3); // the base, the module and the staff pack: the price shown is for all three
    await expect(page.getByTestId('pb-quote')).toHaveAttribute('data-state', 'ready');
    const monthly = amount(await page.getByTestId('pb-total').innerText());

    await page.getByTestId('pricing-interval-switch').click();      // the page's own Monthly / Yearly switch moves the builder too
    await expect(page.getByTestId('pb-saving')).toContainText('Two months free');
    await expect.poll(async () => amount(await page.getByTestId('pb-total').innerText())).toBe(monthly * 10);

    const href = (await page.getByTestId('builder-start').getAttribute('href')) ?? '';
    expect(href).toContain('/register');
    expect(href).toContain('plan=custom');
    expect(href).toContain('interval=yearly');
    expect(href).toContain('staff=1');
    expect(href).toContain('inventory_management');
    expect(href).not.toMatch(/price|total|amount|currency/i); // a link carries what was chosen, never what it costs
  });

  test('on a phone the page does not scroll sideways and the builder\'s controls are big enough to press', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openPricing(page);
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(sideways).toBeLessThanOrEqual(1);

    for (const id of ['pb-extraBranches-plus', 'pb-extraBranches-minus', 'pb-extraStaffPacks-plus', 'pricing-interval-switch', 'pricing-currency-ngn', 'pricing-currency-usd', 'builder-start']) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box, id).not.toBeNull();
      expect(box!.height, id).toBeGreaterThanOrEqual(43);
    }
  });

  test('when the prices cannot be loaded the page says so and offers to try again, and never a made-up price for building your own', async ({ page }) => {
    await page.route('**/api/v1/public/pricing**', (route) => route.abort());
    await page.goto('/pricing');
    await expect(page.getByTestId('pricing-error')).toBeVisible();
    await expect(page.getByTestId('pricing-cards')).toHaveAttribute('data-live', 'false');
    await expect(page.getByTestId('builder-unavailable')).toBeVisible();
    await expect(page.getByTestId('pb-builder')).toHaveCount(0);

    await page.unroute('**/api/v1/public/pricing**');
    await page.getByTestId('pricing-retry').click();
    await expect(page.getByTestId('pricing-cards')).toHaveAttribute('data-live', 'true');
    await expect(page.getByTestId('pricing-error')).toHaveCount(0);
    await expect(page.getByTestId('pb-builder')).toBeVisible();
  });

  test('the home page previews the plans and links to the full page', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('plan-card-essential')).toBeVisible();
    await expect(page.getByTestId('plan-card-enterprise')).toBeVisible();
    await expect(page.getByTestId('pb-builder')).toHaveCount(0); // the builder lives on the pricing page
    await page.getByRole('link', { name: /See every plan and build your own/i }).click();
    await expect(page).toHaveURL(/\/pricing$/);
  });
});

test.describe('Registering from a plan link', () => {
  test('a plan link shows what was chosen with its price, can be changed, and the company starts on it', async ({ page }) => {
    const who = await registerViaUi(page, { query: 'plan=pro&interval=yearly&branches=2' });
    expect(who.email).toBeTruthy();
    await page.getByTestId('save-continue').click();
    await expect(page.getByTestId('brand-done')).toBeVisible();
    await page.goto('/app/staff');
    await expect(page).toHaveURL(/\/app\/staff$/);

    await page.goto('/app/subscription');
    await expect(page.getByTestId('plan-name')).toHaveText('Pro');
    await expect(page.getByTestId('plan-billing')).toContainText(/year/i);
    await expect(page.getByTestId('plan-breakdown')).toContainText(/branch/i);
    await expect(page.getByTestId('breakdown-period')).toBeAttached();   // a yearly company sees what is charged once a year
    await expect(page.getByTestId('plan-price')).toContainText('₦');
    await expect(page.getByTestId('sub-status')).toHaveText('Free trial');
  });

  test('the registration page shows the chosen plan, lets a person change it or start without one', async ({ page }) => {
    await page.goto('/register?plan=pro&interval=yearly&branches=2');
    await expect(page.getByTestId('register-plan-summary')).toContainText('Pro, yearly, 2 extra branches');
    await expect(page.getByTestId('register-plan-summary')).toContainText('₦'); // a company in Nigeria is shown naira, worked out by the server
    await expect(page.getByTestId('register-plan-summary')).toContainText('a year');

    await page.getByTestId('register-plan-change').click();
    await expect(page.getByTestId('register-plan-panel')).toBeVisible();
    await page.getByTestId('rp-start-essential').click();
    await page.getByTestId('rp-interval-monthly').click();
    await expect(page.getByTestId('register-plan-summary')).toContainText(/Essential, monthly/);

    await page.getByTestId('register-plan-clear').click();
    await expect(page.getByTestId('register-plan-none')).toBeVisible();
    await expect(page.getByTestId('register-plan-summary')).toHaveCount(0);
  });

  test('a link to a plan that cannot be picked, a made-up plan or a damaged link starts the normal registration with a plain note', async ({ page }) => {
    for (const query of ['plan=enterprise&interval=yearly', 'plan=does-not-exist', 'plan=pro&interval=%00&branches=-4&modules=%3Cscript%3E']) {
      await page.goto(`/register?${query}`);
      await expect(page.getByTestId('enterprise-type')).toBeVisible();      // the form is there and usable
      await expect(page.locator('body')).not.toContainText('undefined');
    }
    await page.goto('/register?plan=enterprise');
    await expect(page.getByTestId('register-plan-note')).toBeVisible();
    await expect(page.getByTestId('register-plan-note')).toContainText(/talk to us/i);
  });

  test('registering with no plan link works as before: a free trial of the fullest plan', async ({ page }) => {
    await registerViaUi(page);
    await page.getByTestId('save-continue').click();
    await expect(page.getByTestId('brand-done')).toBeVisible();
    await page.goto('/app/staff');
    await page.goto('/app/subscription');
    await expect(page.getByTestId('plan-name')).toHaveText('Premium');
    await expect(page.getByTestId('sub-status')).toHaveText('Free trial');
  });
});

test.describe('The Subscription screen: change plan and customise', () => {
  test('shows the price breakdown, offers the five plans in the company\'s currency and Enterprise is "Talk to us"', async ({ page }) => {
    await registerViaUi(page);
    await page.getByTestId('save-continue').click();
    await expect(page.getByTestId('brand-done')).toBeVisible();
    await page.goto('/app/staff');
    await page.goto('/app/subscription');

    await expect(page.getByTestId('plan-price')).toContainText('₦');
    await page.getByTestId('plan-breakdown').locator('summary').click();
    await expect(page.getByTestId('plan-breakdown')).toContainText('Premium');
    for (const code of FIVE) await expect(page.getByTestId(`plan-${code}`)).toBeVisible();
    await expect(page.getByTestId('current-premium')).toBeVisible();
    await expect(page.getByTestId('choose-enterprise')).toHaveText('Talk to us');
    await expect(page.getByTestId('plan-price-essential')).toContainText('₦10,000');

    await page.getByTestId('plan-interval-yearly').click();
    await expect(page.getByTestId('plan-interval-yearly')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('plan-price-essential')).toContainText(/\/ year/);
  });

  test('customise: start from nothing, tick a module, see the price and that it is free during the trial, then apply', async ({ page }) => {
    await registerViaUi(page);
    await page.getByTestId('save-continue').click();
    await expect(page.getByTestId('brand-done')).toBeVisible();
    await page.goto('/app/staff');
    await page.goto('/app/subscription');

    await page.getByTestId('customise-open').click();
    await expect(page.getByTestId('customise-panel')).toBeVisible();
    await page.getByTestId('cs-start-custom').click();
    await expect(page.getByTestId('cs-quote')).toHaveAttribute('data-state', 'ready');
    await page.getByTestId('cs-module-inventory_management').getByRole('checkbox').check();
    await expect(page.getByTestId('cs-quote')).toHaveAttribute('data-state', 'ready');
    await expect(page.getByTestId('cs-applies')).toContainText('Free while your trial lasts');
    await expect(page.getByTestId('cs-problems')).toHaveCount(0);

    await expect(page.getByTestId('customise-summary')).toContainText('1 extra module'); // the price on screen is for the ticked module
    await expect(page.getByTestId('customise-apply')).toBeEnabled();
    await page.getByTestId('customise-apply').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByTestId('plan-name')).not.toHaveText('Premium');
    await expect(page.getByTestId('module-inventory_management')).toContainText('Available');
    await expect(page.getByTestId('module-head_office')).toContainText('Locked'); // a module that was not chosen is not there
    await expect(page.getByTestId('plan-breakdown')).toContainText(/inventory/i);
  });

  test('a module the plan does not include is offered under Change your plan and an unbuilt one says it is coming soon', async ({ page }) => {
    await registerViaUi(page);
    await page.getByTestId('save-continue').click();
    await expect(page.getByTestId('brand-done')).toBeVisible();
    await page.goto('/app/staff');
    await page.goto('/app/subscription');
    await page.getByTestId('choose-essential').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByTestId('plan-name')).toHaveText('Essential');
    await expect(page.getByTestId('module-head_office').getByTestId('module-upgrade')).toContainText(/Change your plan|Premium/);
    await expect(page.getByTestId('module-hotel_pms_room_charging').getByTestId('module-upgrade')).toContainText('coming soon');
  });
});

test.describe('The platform console: the price book and an agreed price', () => {
  test('the price book needs a reason, saves what the operator typed, new visitors see it, and an old subscriber keeps their price', async ({ page, browser }) => {
    test.slow();
    // A company that subscribes to Plus before the price changes.
    await registerViaUi(page, { query: 'plan=plus' });
    await page.getByTestId('save-continue').click();
    await expect(page.getByTestId('brand-done')).toBeVisible();
    await page.goto('/app/staff');
    await page.goto('/app/subscription');
    await expect(page.getByTestId('plan-name')).toHaveText('Plus');
    const before = await page.getByTestId('plan-price').innerText();

    const operator = await newContext(browser);
    await operatorSignIn(operator.page);
    await operator.page.goto('/platform/plans');
    await operator.page.getByTestId('plans-tab-pricing').click();
    await expect(operator.page.getByTestId('pb-plans')).toBeVisible();

    const field = operator.page.getByTestId('pb-input-plan:plus:NGN');
    const original = (await field.inputValue()).replace(/[^0-9.]/g, '');
    const changed = String(Number(original) + 500);
    try {
      await field.fill(changed);
      await expect(operator.page.getByTestId('pb-save')).toBeDisabled(); // a reason is mandatory
      await operator.page.getByTestId('pb-reason').fill('Test: raise Plus by 500 naira');
      await expect(operator.page.getByTestId('pb-save')).toBeEnabled();
      await operator.page.getByTestId('pb-save').click();
      await expect(operator.page.getByTestId('pb-reason')).toHaveValue(''); // the reason is cleared once the server has saved the book
      await expect(operator.page.getByTestId('pb-save')).toBeDisabled();    // and nothing is left to save

      // The public page now carries the new price for a visitor who has not subscribed.
      const catalog = await catalogOf(page);
      const plus = catalog.plans.find((p) => p.code === 'plus');
      expect(plus?.monthlyMinor).toBe(Number(changed) * 100);
    } finally {
      // Put the price back, whatever happened above.
      await operator.page.goto('/platform/plans');
      await operator.page.getByTestId('plans-tab-pricing').click();
      await operator.page.getByTestId('pb-input-plan:plus:NGN').fill(original);
      await operator.page.getByTestId('pb-reason').fill('Test: put the Plus price back');
      if (await operator.page.getByTestId('pb-save').isEnabled()) {
        await operator.page.getByTestId('pb-save').click();
        await expect(operator.page.getByTestId('pb-reason')).toHaveValue('');
      }
      await expect(operator.page.getByTestId('pb-save')).toBeDisabled();
    }

    // The company that subscribed before the change still pays what it agreed to.
    await page.reload();
    await expect(page.getByTestId('plan-price')).toHaveText(before);
    await operator.context.close();
  });

  test('the price book refuses a price that is not a number, and a plan that cannot be sold is not priced', async ({ browser }) => {
    const operator = await newContext(browser);
    await operatorSignIn(operator.page);
    await operator.page.goto('/platform/plans');
    await operator.page.getByTestId('plans-tab-pricing').click();
    await expect(operator.page.getByTestId('pb-plan-enterprise')).toContainText('Priced with each company');
    await expect(operator.page.getByTestId('pb-row-module-hotel_pms_room_charging')).toContainText('Coming soon');

    await operator.page.getByTestId('pb-input-branch:NGN').fill('abc');
    await operator.page.getByTestId('pb-reason').fill('Test: a bad price');
    await expect(operator.page.getByTestId('pb-save')).toBeDisabled();
    await expect(operator.page.getByTestId('pb-problems')).toBeVisible();
    await operator.page.getByTestId('pb-revert').click();
    await expect(operator.page.getByTestId('pb-problems')).toHaveCount(0);
    await operator.context.close();
  });

  test('an agreed price is set with a reason, shown to the company as "Agreed price", survives, and clearing it brings the list price back', async ({ page, browser }) => {
    test.slow();
    const who = await registerViaUi(page, { query: 'plan=pro' });
    await page.getByTestId('save-continue').click();
    await expect(page.getByTestId('brand-done')).toBeVisible();
    await page.goto('/app/staff');

    const operator = await newContext(browser);
    await operatorSignIn(operator.page);
    await openCompany(operator.page, who.slug);
    const listPrice = await operator.page.getByTestId('detail-price').innerText();

    await operator.page.getByTestId('act-price').click();
    await operator.page.getByTestId('action-price').fill('45000');
    await expect(operator.page.getByTestId('action-confirm')).toBeDisabled(); // a reason is mandatory
    await operator.page.getByTestId('action-reason').fill('Agreed with the owner by phone');
    await operator.page.getByTestId('action-confirm').click();
    await expect(operator.page.getByTestId('detail-price')).toContainText('45,000');
    await expect(operator.page.getByTestId('detail-price')).toContainText('Agreed price');

    await page.goto('/app/subscription');
    await expect(page.getByTestId('plan-price')).toContainText('45,000');
    await expect(page.getByTestId('price-agreed')).toBeVisible();

    await operator.page.getByTestId('act-price-clear').click();
    await operator.page.getByTestId('action-reason').fill('Back to the list price');
    await operator.page.getByTestId('action-confirm').click();
    await expect(operator.page.getByTestId('detail-price')).not.toContainText('Agreed price');
    await expect(operator.page.getByTestId('detail-price')).toHaveText(listPrice);

    await page.reload();
    await expect(page.getByTestId('price-agreed')).toHaveCount(0);
    await operator.context.close();
  });
});
