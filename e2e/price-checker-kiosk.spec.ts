import { Browser, BrowserContext, Page, expect, test } from '@playwright/test';
import { PASSWORD, Registered, registerViaUi } from './helpers';

/**
 * The Price Checker that hides the other screens (owner's decisions, 2026-12-25), on the website:
 *  - the optional fifth step of the set-up wizard (who will use it, and for customers whether to hide the other screens), the checklist on the dashboard that reopens the wizard at a step, and the small set-up panel
 *    on the Price Look-up screen;
 *  - a shopper's device whose company says yes: "Tap to start" and full screen, no sign-out, the device remembers it, a signed-out device shows only the Price Checker sign-in, and the screens come back only
 *    when someone who holds the right types their details (and stay hidden for wrong ones, for a person without the right and for a staff view that is never hidden).
 * The real API is the backend of the same programme; only what cannot be reached (a lost connection, a plan without the module) is simulated, and each test says so.
 */

const LOOKUP = /\/app\/pos\/price-lookup$/;
const CUSTOMER_PIN = '4826';
const STAFF_PIN = '7391';
const FLAG = 'zp.kiosk';

/** One API call made from a signed-in page (it holds the sign-in cookie), the way the other specs reach what the screens do not offer. */
async function call(page: Page, method: string, path: string, body?: unknown): Promise<{ status: number; result: unknown; message: string | null }> {
  return page.evaluate(async ([m, p, b]) => {
    const auth = await fetch('/api/v1/auth/refresh', { method: 'POST', headers: { 'X-Requested-With': 'ZestPoint' } });
    const token = (await auth.json()).result.accessToken as string;
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    if (b !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(p, { method: m, headers, body: b === undefined ? undefined : JSON.stringify(b) });
    const text = await response.text();
    const parsed = text ? (JSON.parse(text) as { result: unknown; message: string | null }) : { result: null, message: null };
    return { status: response.status, result: parsed.result, message: parsed.message };
  }, [method, path, body] as const);
}

async function addPerson(page: Page, name: string, pin: string, role: 'price-checker-customer' | 'price-checker-staff' | 'cashier'): Promise<string> {
  await page.goto('/app/staff');
  await page.getByTestId('add-staff').click();
  await page.getByTestId('new-name').fill(name);
  await page.getByTestId('new-pin').fill(pin);
  await page.getByTestId(`new-role-${role}`).check();
  await page.getByTestId('create-staff').click();
  const code = (await page.getByTestId('staff-added-code').innerText()).trim();
  await page.getByTestId('staff-added-done').click();
  return code;
}

/** Registers a company and publishes the starter brand; the page is on "Your brand is live" (the later steps are open). */
async function brandIsLive(page: Page): Promise<Registered> {
  const who = await registerViaUi(page);
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  return who;
}

/** Signs a fresh device in with a staff code and PIN at the ordinary sign-in. */
async function device(browser: Browser, who: Registered, code: string, pin: string): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByTestId('login-slug').fill(who.slug);
  await page.getByTestId('mode-pin').click();
  await page.getByTestId('login-code').fill(code);
  await page.getByTestId('login-pin').fill(pin);
  await page.getByTestId('login-submit').click();
  return { context, page };
}

/** The device's own memory that it is a Price Checker that hides the other screens. */
const flagOf = (page: Page): Promise<{ slug: string; hide: boolean } | null> => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as { slug: string; hide: boolean } | null, FLAG);

/**
 * Gives the one touch that "Tap to start" asks for, when it is on screen (it covers the page until somebody touches it). A page that has only just loaded has not drawn it yet, so it is waited for a moment:
 * a check made at once would pass by and the overlay would then take the next click.
 */
async function tapIfAsked(page: Page): Promise<void> {
  const tap = page.getByTestId('kiosk-tap');
  try { await tap.waitFor({ state: 'visible', timeout: 4_000 }); } catch { return; }   // not asked (the page is already full screen, or not a hidden device)
  await tap.click();
}

/** Press and hold the title for two full seconds (a shorter press does nothing). */
async function holdTitle(page: Page, ms = 2_600): Promise<void> {
  await page.getByTestId('lookup-title').hover();
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
}

test.describe('Price Checker: the set-up wizard step, the checklist and the set-up panel', () => {
  let owner: { context: BrowserContext; page: Page };

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext();
    const page = await context.newPage();
    await brandIsLive(page);
    owner = { context, page };
  });
  test.afterAll(async () => { await owner?.context.close(); });

  test('the dashboard checklist reopens the wizard at the step of its row, lists the Price Checker as optional, and the optional row never counts', async () => {
    const page = owner.page;
    await page.goto('/app/dashboard');
    const card = page.getByTestId('setup-checklist');
    await expect(card).toBeVisible();
    await expect(card).toContainText('Finish setting up (50%)');                       // the company and the brand are done; the optional step is not in the percentage
    await expect(page.getByTestId('step-Staff')).toContainText('To do: Invite staff and set roles');
    await expect(page.getByTestId('step-Subscription')).toContainText('To do: Choose a plan and payment method');
    await expect(page.getByTestId('step-PriceChecker')).toContainText('Optional: Set up the Price Checker');

    // Open on the Staff row goes into the wizard at that step, not out to the real Staff screen.
    await page.getByTestId('step-Staff').getByRole('link', { name: 'Open' }).click();
    await expect(page).toHaveURL(/\/onboarding\?step=Staff$/);
    await expect(page.getByTestId('panel-staff')).toBeVisible();
    await expect(page.getByText('Step 3 of 5: Staff & roles')).toBeVisible();          // the optional step is counted in "of N", and the tracker is there
    await expect(page.getByTestId('wizard-step-PriceChecker')).toContainText('Optional');
    await expect(page.getByTestId('progress-percent')).toHaveText('50% complete');

    await page.goto('/app/dashboard');
    await page.getByTestId('step-Subscription').getByRole('link', { name: 'Open' }).click();
    await expect(page).toHaveURL(/\/onboarding\?step=Subscription$/);
    await expect(page.getByTestId('panel-plan')).toBeVisible();

    await page.goto('/app/dashboard');
    await page.getByTestId('step-PriceChecker').getByRole('link', { name: 'Open' }).click();
    await expect(page).toHaveURL(/\/onboarding\?step=PriceChecker$/);
    await expect(page.getByTestId('panel-pricechecker')).toBeVisible();
    await expect(page.getByText('Step 5 of 5: Price Checker')).toBeVisible();

    // A step the wizard does not know is not an error: it starts where it always did, at the first required step not done.
    await page.goto('/onboarding?step=Nonsense');
    await expect(page.getByTestId('panel-staff')).toBeVisible();
  });

  test('a person who may not set the Price Checker up, or a plan without the module, has no Price Checker step', async () => {
    const page = owner.page;
    // The plan has no price look-up (simulated: the session snapshot the page reads at load says the module is locked; the server would refuse the save anyway).
    await page.route('**/api/v1/auth/refresh', async (route) => {
      const response = await route.fetch();
      const body = await response.json() as { result?: { entitlements?: Record<string, string> } };
      if (body.result?.entitlements) body.result.entitlements['price_lookup'] = 'locked';
      await route.fulfill({ response, json: body });
    });
    await page.goto('/onboarding');
    await expect(page.getByTestId('wizard-step-Branding')).toBeVisible();
    await expect(page.getByTestId('wizard-step-PriceChecker')).toHaveCount(0);
    await expect(page.getByText(/Step \d of 4:/)).toBeVisible();                        // four steps, as it was before this step existed
    await page.goto('/app/dashboard');
    await expect(page.getByTestId('setup-checklist')).toBeVisible();
    await expect(page.getByTestId('step-PriceChecker')).toHaveCount(0);
    await page.unroute('**/api/v1/auth/refresh');
  });

  test('the step asks who will use it, asks about hiding only for customers, says what yes does, and a failed save says so in one plain line', async () => {
    const page = owner.page;
    await page.goto('/onboarding?step=PriceChecker');
    await expect(page.getByTestId('panel-pricechecker')).toBeVisible();
    await expect(page.getByTestId('pc-save')).toBeDisabled();                           // nothing chosen yet
    await expect(page.getByTestId('pc-hide-question')).toHaveCount(0);

    await page.getByTestId('pc-audience-staff').check();
    await expect(page.getByTestId('pc-hide-question')).toHaveCount(0);                  // hiding is never offered for staff
    await expect(page.getByTestId('pc-save')).toBeEnabled();

    await page.getByTestId('pc-audience-customers').check();
    await expect(page.getByTestId('pc-hide-question')).toBeVisible();
    await expect(page.getByTestId('pc-hide-question')).toContainText('Hide the other screens on the Price Checker?');
    await expect(page.getByTestId('pc-save')).toBeDisabled();                           // the hiding question must be answered
    await page.getByTestId('pc-hide-yes').check();
    const explain = page.getByTestId('pc-hide-explain');
    await expect(explain).toContainText('fills the whole screen and shows only the look-up');
    await expect(explain).toContainText('staff code and PIN, or their e-mail and password');
    await page.getByTestId('pc-hide-no').check();
    await expect(explain).toContainText('Nothing is put in full screen');
    await page.getByTestId('pc-audience-both').check();
    await expect(page.getByTestId('pc-hide-question')).toBeVisible();

    // The server cannot be reached for the save: one plain line, the form stays, and nothing is marked done.
    await page.route('**/api/v1/price-lookup/setup', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ result: null, message: 'Something went wrong. Please try again.', code: 'server_error', errors: null, successful: false }) }));
    await page.getByTestId('pc-hide-yes').check();
    await page.getByTestId('pc-save').click();
    await expect(page.getByTestId('pc-error')).toHaveText('Something went wrong. Please try again.');
    await expect(page.getByTestId('pc-saved')).toHaveCount(0);
    await expect(page.getByTestId('wizard-step-PriceChecker')).not.toContainText('Done');
    await page.unroute('**/api/v1/price-lookup/setup');
  });

  test('saving completes the step without moving the percentage, says what to do next, and the next step button goes to Staff & roles; the dashboard then shows it done', async () => {
    const page = owner.page;
    await page.goto('/onboarding?step=PriceChecker');
    await page.getByTestId('pc-audience-customers').check();
    await page.getByTestId('pc-hide-yes').check();
    const saved = page.waitForResponse((r) => r.url().includes('/api/v1/price-lookup/setup') && r.request().method() === 'PUT');
    await page.getByTestId('pc-save').click();
    expect((await saved).status()).toBe(200);
    const done = page.getByTestId('pc-saved');
    await expect(done).toBeVisible();
    await expect(page.getByTestId('pc-next')).toContainText('add a person with the role Price Checker (customer) in Staff & roles, then sign the shelf device in with their staff code and PIN');
    await expect(done).toContainText('hides the other screens');
    await expect(page.getByTestId('wizard-step-PriceChecker')).toContainText('Done: Price Checker');
    await expect(page.getByTestId('progress-percent')).toHaveText('50% complete');       // the optional step is not part of the percentage (the server's own figure)
    await page.getByTestId('pc-go-staff').click();
    await expect(page.getByTestId('panel-staff')).toBeVisible();

    await page.goto('/app/dashboard');
    await expect(page.getByTestId('setup-checklist')).toContainText('Finish setting up (50%)');
    await expect(page.getByTestId('step-PriceChecker')).toContainText('Done: Set up the Price Checker');
  });

  test('the small set-up panel on Price Look-up shows the saved choice, saves a change, keeps it after a reload, and says plainly when the save fails', async () => {
    const page = owner.page;
    await page.goto('/app/pos/price-lookup');
    const panel = page.getByTestId('pc-setup');
    await expect(panel).toBeVisible();
    await expect(page.getByTestId('price-lookup')).toHaveAttribute('data-kiosk', 'off');   // the owner has every screen: never a kiosk
    await expect(page.getByTestId('kiosk-tap')).toHaveCount(0);
    const hide = page.getByTestId('pc-setup-hide');
    await expect(hide).toBeChecked();                                                   // the wizard saved Yes
    await expect(panel).toContainText('Shoppers\' price checkers show only the look-up');

    await hide.uncheck();
    await expect(page.getByTestId('pc-setup-saved')).toContainText('stops hiding the other screens');
    await page.reload();
    await expect(page.getByTestId('pc-setup-hide')).not.toBeChecked();

    // A failed save leaves the switch where the server still has it, with one plain line.
    await page.route('**/api/v1/price-lookup/setup', (route) => route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ result: null, message: 'You do not have access to this action.', code: 'forbidden', errors: null, successful: false }) }));
    // click, not check(): the component puts the box back the moment the refusal returns, and check() fails when the box has already reverted
    await page.getByTestId('pc-setup-hide').click();
    await expect(page.getByTestId('pc-setup-error')).toHaveText('You do not have access to this action.');
    await expect(page.getByTestId('pc-setup-hide')).not.toBeChecked();
    await page.unroute('**/api/v1/price-lookup/setup');

    await page.getByTestId('pc-setup-hide').check();
    await expect(page.getByTestId('pc-setup-saved')).toContainText('shows only the look-up');
    await page.reload();
    await expect(page.getByTestId('pc-setup-hide')).toBeChecked();                       // left on for the devices of this company
  });
});

test.describe('Price Checker: a shopper\'s device that hides the other screens', () => {
  let who: Registered;
  let customerCode = '';
  let staffCode = '';
  let cashierCode = '';
  let owner: { context: BrowserContext; page: Page };

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    const context = await browser.newContext();
    const page = await context.newPage();
    who = await brandIsLive(page);
    await page.goto('/app/staff');
    customerCode = await addPerson(page, 'Shelf Screen', CUSTOMER_PIN, 'price-checker-customer');
    staffCode = await addPerson(page, 'Counter Screen', STAFF_PIN, 'price-checker-staff');
    cashierCode = await addPerson(page, 'Till Person', '5927', 'cashier');
    const saved = await call(page, 'PUT', '/api/v1/price-lookup/setup', { audience: 'customers', hideScreens: true });
    expect(saved.status, JSON.stringify(saved.result)).toBe(200);
    owner = { context, page };
  });
  test.afterAll(async () => { await owner?.context.close(); });

  test('a shopper\'s device asks for a touch, goes full screen, remembers it, and has no way to sign out or reach another screen', async ({ browser }) => {
    test.setTimeout(120_000);
    const { context, page } = await device(browser, who, customerCode, CUSTOMER_PIN);
    await expect(page).toHaveURL(LOOKUP);
    await expect(page.getByTestId('price-lookup')).toHaveAttribute('data-kiosk', 'on');
    expect(await flagOf(page)).toEqual({ slug: who.slug, hide: true });                  // remembered on the device: the company's address and nothing else

    // Tap to start covers the look-up; one touch goes full screen.
    await expect(page.getByTestId('kiosk-tap')).toContainText('Tap to start');
    expect(await page.evaluate(() => !!document.fullscreenElement)).toBe(false);
    await page.getByTestId('kiosk-tap').click();
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement), { message: 'the page is full screen after the touch' }).toBe(true);
    await expect(page.getByTestId('kiosk-tap')).toHaveCount(0);

    // Only the look-up: no menu, no way out, no sign-out button, not even the one a keyboard could reach.
    for (const id of ['main-nav', 'nav-open', 'header-search', 'help-menu', 'lookup-sign-out', 'lookup-sign-out-keyboard', 'lookup-mode', 'pc-setup']) await expect(page.getByTestId(id), id).toHaveCount(0);

    // Leaving full screen (the Esc key) asks again.
    await page.evaluate(() => document.exitFullscreen());
    await expect(page.getByTestId('kiosk-tap')).toBeVisible();
    await page.getByTestId('kiosk-tap').click();
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);

    // A short press on the title does nothing; two seconds opens the window and nothing signs the device out.
    await page.getByTestId('lookup-title').hover();
    await page.mouse.down();
    await page.waitForTimeout(500);
    await page.mouse.up();
    await expect(page.getByTestId('kiosk-restore')).toHaveCount(0);
    await holdTitle(page);
    await expect(page.getByTestId('kiosk-restore')).toBeVisible();
    await expect(page.getByTestId('kiosk-restore')).toContainText('Bring the screens back');
    await expect(page).toHaveURL(LOOKUP);
    await page.getByTestId('kiosk-restore-cancel').click();
    await expect(page.getByTestId('kiosk-restore')).toHaveCount(0);
    await expect(page.getByTestId('price-lookup')).toHaveAttribute('data-kiosk', 'on');

    // A person at a keyboard has the same way in: a button that is out of sight until Tab reaches it (the hold is a pointer's gesture), and Escape closes the window again.
    const keyboardWay = page.getByTestId('lookup-restore-keyboard');
    await keyboardWay.focus();
    await expect(keyboardWay).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('kiosk-restore')).toBeVisible();
    await expect(page.getByTestId('kiosk-restore-code')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('kiosk-restore')).toHaveCount(0);

    // Another address, typed or bookmarked, is brought back to the look-up.
    await page.goto('/app/dashboard');
    await expect(page).toHaveURL(LOOKUP);
    await context.close();
  });

  test('wrong details (one plain line, whichever part is wrong) and a person without the right (told plainly) leave the device hidden', async ({ browser }) => {
    test.setTimeout(120_000);
    const { context, page } = await device(browser, who, customerCode, CUSTOMER_PIN);
    await expect(page.getByTestId('price-lookup')).toHaveAttribute('data-kiosk', 'on');
    await holdTitle(page);
    const dialog = page.getByTestId('kiosk-restore');
    await expect(dialog).toBeVisible();

    // The submit button waits for a full pair.
    await expect(page.getByTestId('kiosk-restore-submit')).toBeDisabled();
    // A wrong PIN for a real code.
    await page.getByTestId('kiosk-restore-code').fill(customerCode);
    await page.getByTestId('kiosk-restore-pin').fill('0000');
    await page.getByTestId('kiosk-restore-submit').click();
    await expect(page.getByTestId('kiosk-restore-error')).toBeVisible();
    const wrongDetails = (await page.getByTestId('kiosk-restore-error').innerText()).trim();
    await expect(page.getByTestId('kiosk-restore-pin')).toHaveValue('');                // the secret is emptied after the answer
    await expect(page).toHaveURL(LOOKUP);

    // Right details, but of someone who may not set the Price Checker up (the staff Price Checker, then a cashier): the server proves the person first and then says plainly that they may not do this. Nothing is released.
    for (const [code, pin] of [[staffCode, STAFF_PIN], [cashierCode, '5927']]) {
      await page.getByTestId('kiosk-restore-code').fill(code);
      await page.getByTestId('kiosk-restore-pin').fill(pin);
      await page.getByTestId('kiosk-restore-submit').click();
      await expect(page.getByTestId('kiosk-restore-error')).toContainText('is not allowed to authorise this');
      await expect(page.getByTestId('kiosk-restore-pin')).toHaveValue('');
    }
    // Wrong e-mail and password: the very same line as a wrong PIN, so nothing says which part was wrong or whether the account exists.
    await page.getByTestId('kiosk-restore-mode-password').click();
    await expect(page.getByTestId('kiosk-restore-error')).toHaveCount(0);
    await page.getByTestId('kiosk-restore-email').fill(who.email);
    await page.getByTestId('kiosk-restore-password').fill('Wr0ng-Passw0rd!');
    await page.getByTestId('kiosk-restore-submit').click();
    await expect(page.getByTestId('kiosk-restore-error')).toBeVisible();
    expect((await page.getByTestId('kiosk-restore-error').innerText()).trim(), 'one message for every wrong-details case: it never says which part was wrong').toBe(wrongDetails);
    expect(wrongDetails.length).toBeGreaterThan(5);

    // Still hidden: the flag is there, the dialog is open, the page is the look-up, and there is no menu.
    expect(await flagOf(page)).toEqual({ slug: who.slug, hide: true });
    await expect(page).toHaveURL(LOOKUP);
    await expect(page.getByTestId('main-nav')).toHaveCount(0);
    await context.close();
  });

  test('the owner\'s details bring the screens back: the device signs itself out, forgets that it hides them, leaves full screen and shows the ordinary sign-in', async ({ browser }) => {
    test.setTimeout(120_000);
    const { context, page } = await device(browser, who, customerCode, CUSTOMER_PIN);
    await expect(page.getByTestId('price-lookup')).toHaveAttribute('data-kiosk', 'on');
    await page.getByTestId('kiosk-tap').click();
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
    await holdTitle(page);
    await page.getByTestId('kiosk-restore-mode-password').click();
    await page.getByTestId('kiosk-restore-email').fill(who.email);
    await page.getByTestId('kiosk-restore-password').fill(PASSWORD);
    await page.getByTestId('kiosk-restore-submit').click();

    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByTestId('login-restored')).toContainText('The other screens are back on this device');
    await expect(page.getByTestId('login-slug')).toBeVisible();                        // the ordinary sign-in again: a venue box, both ways to sign in, the register link
    await expect(page.getByTestId('mode-password')).toBeVisible();
    expect(await flagOf(page)).toBeNull();
    expect(await page.evaluate(() => !!document.fullscreenElement), 'full screen is left').toBe(false);

    // The company still says yes, so the same shopper's sign-in is hidden again: bringing the screens back frees this device, it does not change the company's choice (the owner's switch does).
    await page.getByTestId('mode-pin').click();
    await page.getByTestId('login-slug').fill(who.slug);
    await page.getByTestId('login-code').fill(customerCode);
    await page.getByTestId('login-pin').fill(CUSTOMER_PIN);
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(LOOKUP);
    await expect(page.getByTestId('price-lookup')).toHaveAttribute('data-kiosk', 'on');
    expect(await flagOf(page)).toEqual({ slug: who.slug, hide: true });
    await context.close();
  });

  test('a signed-out device that remembers it shows only the Price Checker sign-in, whatever address it is given, and a manager can still sign in there', async ({ browser }) => {
    test.setTimeout(120_000);
    const { context, page } = await device(browser, who, customerCode, CUSTOMER_PIN);
    await expect(page.getByTestId('price-lookup')).toHaveAttribute('data-kiosk', 'on');

    // The session ends (the cookie is gone): the device is signed out but the device remembers.
    await context.clearCookies();
    await page.goto('/login');
    const login = page.getByTestId('kiosk-login');
    await expect(login).toBeVisible();
    await expect(page.getByTestId('kiosk-login-title')).toHaveText('Price Checker');
    await expect(page.getByTestId('kiosk-login-company')).toHaveText(who.name);         // the remembered company, not typed
    for (const id of ['login-slug', 'mode-password', 'mode-pin', 'login-email', 'login-password', 'login-status-link']) await expect(page.getByTestId(id), id).toHaveCount(0);
    await expect(page.getByRole('link', { name: /register/i })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /forgot/i })).toHaveCount(0);
    await expect(page.getByTestId('kiosk-tap')).toBeVisible();                           // still asks for full screen on the first touch
    await page.getByTestId('kiosk-tap').click();
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
    await expect(page.getByTestId('kiosk-tap')).toHaveCount(0);

    // Any other address, public or private, leads back to this sign-in and nowhere else.
    for (const path of ['/', '/register', '/pricing', '/status', '/app/dashboard', '/app/pos/price-lookup']) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/login/);
      await expect(page.getByTestId('kiosk-login'), path).toBeVisible();
    }

    // A wrong PIN stays here with the one plain line; the right one opens the look-up, hidden again.
    await tapIfAsked(page);
    await page.getByTestId('login-code').fill(customerCode);
    await page.getByTestId('login-pin').fill('0000');
    await page.getByTestId('login-submit').click();
    await expect(page.getByTestId('login-error')).toBeVisible();
    await expect(page.getByTestId('kiosk-login')).toBeVisible();
    await page.getByTestId('login-pin').fill(CUSTOMER_PIN);
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(LOOKUP);
    await expect(page.getByTestId('price-lookup')).toHaveAttribute('data-kiosk', 'on');

    // A signed-in kiosk is kept off the public pages too.
    await page.goto('/pricing');
    await expect(page).toHaveURL(LOOKUP);

    // The sign-in takes anybody's own staff code and PIN: someone whose role has other screens (a cashier here) gets them, and no kiosk is drawn for them.
    await context.clearCookies();
    await page.goto('/login');
    await tapIfAsked(page);
    await page.getByTestId('login-code').fill(cashierCode);
    await page.getByTestId('login-pin').fill('5927');
    await page.getByTestId('login-submit').click();
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.getByTestId('kiosk-frame')).toHaveCount(0);
    await expect(page.getByTestId('main-nav')).toBeVisible();
    await expect(page.getByTestId('kiosk-tap')).toHaveCount(0);
    await context.close();
  });

  test('when the server cannot be reached the device goes by what it remembers; when the company says no, it forgets', async ({ browser }) => {
    test.setTimeout(150_000);
    const { context, page } = await device(browser, who, customerCode, CUSTOMER_PIN);
    await expect(page.getByTestId('price-lookup')).toHaveAttribute('data-kiosk', 'on');

    // No answer for the company's setting (a lost connection, simulated): the remembered flag stands in and the device is still hidden.
    await page.route('**/api/v1/price-lookup/kiosk', (route) => route.abort('connectionrefused'));
    await page.reload();
    await expect(page.getByTestId('price-lookup')).toHaveAttribute('data-kiosk', 'on');
    await expect(page.getByTestId('kiosk-tap')).toBeVisible();
    await page.unroute('**/api/v1/price-lookup/kiosk');

    // The owner turns it off for the company: the next time the device asks, it is an ordinary look-up screen and forgets that it hid the screens.
    const turnedOff = await call(owner.page, 'PUT', '/api/v1/price-lookup/setup', { hideScreens: false });
    expect(turnedOff.status).toBe(200);
    await page.reload();
    await expect(page.getByTestId('price-lookup')).toHaveAttribute('data-kiosk', 'off');
    await expect(page.getByTestId('kiosk-tap')).toHaveCount(0);
    expect(await flagOf(page)).toBeNull();
    await expect(page.getByTestId('lookup-sign-out-keyboard')).toHaveCount(1);          // as it was before: the hold signs it out
    await expect(page.getByTestId('main-nav')).toHaveCount(0);                          // and its role still allows only the look-up: that is the role's doing, not this setting's

    await holdTitle(page);
    await expect(page).toHaveURL(/\/login/);                                             // an ordinary Price Checker: the hold signs it out, no details asked
    await expect(page.getByTestId('login-slug')).toBeVisible();

    const turnedOn = await call(owner.page, 'PUT', '/api/v1/price-lookup/setup', { hideScreens: true });
    expect(turnedOn.status).toBe(200);
    await context.close();
  });

  test('the staff view of the Price Checker is never hidden, whatever the company says', async ({ browser }) => {
    test.setTimeout(120_000);
    const { context, page } = await device(browser, who, staffCode, STAFF_PIN);
    await expect(page).toHaveURL(LOOKUP);
    await expect(page.getByTestId('price-lookup')).toHaveAttribute('data-mode', 'staff');
    await expect(page.getByTestId('price-lookup')).toHaveAttribute('data-kiosk', 'off');
    await expect(page.getByTestId('kiosk-tap')).toHaveCount(0);
    await expect(page.getByTestId('lookup-sign-out')).toBeVisible();                     // an ordinary Sign out
    expect(await flagOf(page)).toBeNull();                                               // nothing remembered
    await context.close();
  });

  test('the server refuses a set-up from a device or a person without the right, and refuses hiding for staff only', async ({ browser }) => {
    test.setTimeout(120_000);
    // The shopper's own sign-in holds the look-up and nothing else: the set-up is refused, and so is bringing the screens back with a person who lacks the right.
    const shopper = await device(browser, who, customerCode, CUSTOMER_PIN);
    await expect(shopper.page.getByTestId('price-lookup')).toHaveAttribute('data-kiosk', 'on');
    const refused = await call(shopper.page, 'PUT', '/api/v1/price-lookup/setup', { hideScreens: false });
    expect(refused.status).toBe(403);
    const branches = await call(owner.page, 'GET', '/api/v1/branches');
    const branchId = (branches.result as { id: string }[])[0]!.id;
    const lacking = await call(shopper.page, 'POST', '/api/v1/price-lookup/kiosk/restore', { branchId, authorizer: { staffCode: cashierCode, pin: '5927' } });
    expect([400, 403]).toContain(lacking.status);
    expect(lacking.message).toBeTruthy();
    // The company's choice is as the owner left it.
    expect(((await call(owner.page, 'GET', '/api/v1/price-lookup/kiosk')).result as { hideScreens: boolean }).hideScreens).toBe(true);
    await shopper.context.close();

    // Hiding is only for the shoppers' view: staff only with hiding on is refused with a reason, and nothing is saved.
    const staffOnly = await call(owner.page, 'PUT', '/api/v1/price-lookup/setup', { audience: 'staff', hideScreens: true });
    expect(staffOnly.status).toBe(400);
    expect(staffOnly.message).toContain('only for a shopper');
    expect(((await call(owner.page, 'GET', '/api/v1/price-lookup/kiosk')).result as { hideScreens: boolean }).hideScreens).toBe(true);
  });
});
