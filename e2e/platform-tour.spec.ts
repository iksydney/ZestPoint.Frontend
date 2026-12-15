import { APIRequestContext, Page, expect, test } from '@playwright/test';
import { PLATFORM_EMAIL_TOUR, PLATFORM_TOURS } from '../src/app/core/tour/platform-tours';
import { newContext } from './helpers';

/**
 * The guided tour of the operator console's E-mail screen (batch W10, WP5b). The console has its own tours (core/tour/platform-tours.ts), drawn by the same host as the company's. What an operator has
 * seen is kept for their account in the browser's own storage, because the server has no place for it (FND-326): nothing is sent to the company's tour endpoint, which an operator's token is not for.
 * Every step is walked here on the real screen, so a step that points at something that has moved fails this test (the same rule as e2e/tour.spec.ts for the company's tours).
 *
 * Tours do not start by themselves in the other browser tests; this one switches that on for itself.
 */

const ADMIN_EMAIL = 'operator@zestpoint.e2e';
const ADMIN_PASSWORD = 'Operat0r-E2E-Passw0rd!';
const RUN = Math.random().toString(36).slice(2, 8);
const ADMIN2 = { name: 'Tour Admin', email: `tour-admin-${RUN}@zestpoint.e2e`, password: 'TourAdmin-Passw0rd-123!', role: 'Admin' };
const SEEN_KEY_PREFIX = 'zp.platform.tours.';

async function toursOn(page: Page): Promise<void> {
  await page.addInitScript(() => { try { localStorage.setItem('zp.tours.auto', 'on'); } catch { /* ignore */ } });
}

async function operatorSignIn(page: Page, email = ADMIN_EMAIL, password = ADMIN_PASSWORD): Promise<void> {
  await page.goto('/platform/login');
  await page.getByTestId('platform-email').fill(email);
  await page.getByTestId('platform-password').fill(password);
  await page.getByTestId('platform-submit').click();
  await expect(page).toHaveURL(/\/platform\/overview$/);
}

async function addAdmin(request: APIRequestContext): Promise<void> {
  const login = await request.post('/api/v1/platform/auth/login', { data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  expect(login.status(), 'sign-in of the first administrator').toBe(200);
  const token = ((await login.json()) as { result: { accessToken: string } }).result.accessToken;
  const made = await request.post('/api/v1/platform/operators', {
    headers: { Authorization: `Bearer ${token}` },
    data: { displayName: ADMIN2.name, email: ADMIN2.email, role: ADMIN2.role, initialPassword: ADMIN2.password }
  });
  expect(made.status(), 'adding the second administrator').toBe(200);
}

/** Steps through the tour on screen to its end and returns the ids of the steps that were shown. Fails on any step that was missing or worded differently from its definition. */
async function walk(page: Page): Promise<string[]> {
  const tour = PLATFORM_TOURS.find((t) => t.key === PLATFORM_EMAIL_TOUR)!;
  const host = page.getByTestId('tour');
  await expect(host).toBeVisible();
  await expect(host).toHaveAttribute('data-tour-key', tour.key);
  const shown: string[] = [];
  for (let guard = 0; guard < tour.steps.length + 2; guard++) {
    await expect(page.getByTestId('tour-title')).toBeVisible();
    const id = (await host.getAttribute('data-tour-step'))!;
    shown.push(id);
    const step = tour.steps.find((s) => s.id === id)!;
    await expect(page.getByTestId('tour-title'), `${tour.key}/${id}`).toHaveText(step.title);
    await expect(page.getByTestId('tour-body'), `${tour.key}/${id}`).toHaveText(step.body);
    // The card is inside the window, whatever it is pointing at (it slides to its place when the step changes, so it is looked at once it has settled).
    const view = page.viewportSize()!;
    const card = page.getByRole('dialog', { name: step.title });
    const edges = async () => { const b = (await card.boundingBox())!; return { left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height }; };
    await expect.poll(async () => (await edges()).left, { message: `${tour.key}/${id} left` }).toBeGreaterThanOrEqual(0);
    await expect.poll(async () => (await edges()).top, { message: `${tour.key}/${id} top` }).toBeGreaterThanOrEqual(0);
    await expect.poll(async () => (await edges()).right, { message: `${tour.key}/${id} right` }).toBeLessThanOrEqual(view.width + 1);
    await expect.poll(async () => (await edges()).bottom, { message: `${tour.key}/${id} bottom` }).toBeLessThanOrEqual(view.height + 1);
    expect(await host.getAttribute('data-tour-missing'), `${tour.key}: a step points at something that is not on screen`).toBe('');

    const last = (await page.getByTestId('tour-next').innerText()).trim() === 'Done';
    await page.getByTestId('tour-next').click();
    if (last) break;
    await expect(host).not.toHaveAttribute('data-tour-step', id);
  }
  await expect(host).toHaveCount(0);
  return shown;
}

/** What the browser holds about which console tours were seen: one entry for each operator. */
async function seenEntries(page: Page): Promise<Record<string, Record<string, number>>> {
  return page.evaluate((prefix) => {
    const out: Record<string, Record<string, number>> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)!;
      if (key.startsWith(prefix)) out[key.slice(prefix.length)] = JSON.parse(localStorage.getItem(key)!) as Record<string, number>;
    }
    return out;
  }, SEEN_KEY_PREFIX);
}

test.describe('The operator console tour of the E-mail screen', () => {
  test('it starts by itself the first time the E-mail screen is opened, is walked on the real screen, is kept for the operator in this browser and never offered again; the button takes it again', async ({ browser }) => {
    test.setTimeout(180_000);
    const { context, page } = await newContext(browser);
    await toursOn(page);
    const companyCalls: string[] = [];
    page.on('request', (r) => { if (r.url().includes('/api/v1/me/tours')) companyCalls.push(`${r.method()} ${r.url()}`); });

    await operatorSignIn(page);
    // The other screens of the console have no tour, so nothing starts and there is no button.
    await expect(page.getByTestId('operator-name')).toBeVisible();
    await expect(page.getByTestId('tour')).toHaveCount(0);
    await expect(page.getByTestId('platform-tour')).toHaveCount(0);

    // The E-mail screen has one, and it starts at once.
    await page.getByTestId('nav-email').click();
    await expect(page).toHaveURL(/\/platform\/email$/);
    const tour = PLATFORM_TOURS.find((t) => t.key === PLATFORM_EMAIL_TOUR)!;
    await expect(page.getByTestId('tour')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('tour-progress')).toHaveText(`1 of ${tour.steps.length}`);
    // Back goes back, and the first step has no Back.
    await expect(page.getByTestId('tour-back')).toHaveCount(0);
    await page.getByTestId('tour-next').click();
    await expect(page.getByTestId('tour')).toHaveAttribute('data-tour-step', tour.steps[1].id);
    await page.getByTestId('tour-back').click();
    await expect(page.getByTestId('tour')).toHaveAttribute('data-tour-step', tour.steps[0].id);

    expect(await walk(page)).toEqual(tour.steps.map((s) => s.id));

    // Seen is kept, for this operator, in this browser: one entry, this tour, this version. Nothing went to the company's tour endpoint.
    const entries = await seenEntries(page);
    expect(Object.keys(entries)).toHaveLength(1);
    expect(Object.values(entries)[0]).toEqual({ [PLATFORM_EMAIL_TOUR]: tour.version });
    expect(companyCalls, 'an operator\'s tours must not be sent to the company tour endpoint').toEqual([]);

    // It does not start again on a reload, nor when the screen is opened again.
    await page.reload();
    await expect(page.getByTestId('email-title')).toBeVisible();
    await expect(page.getByTestId('tour')).toHaveCount(0);
    await page.getByTestId('nav-overview').click();
    await page.getByTestId('nav-email').click();
    await expect(page.getByTestId('email-routing')).toBeVisible();
    await expect(page.getByTestId('tour')).toHaveCount(0);

    // The button takes it again, from the first step, and Leave puts it away.
    await expect(page.getByTestId('platform-tour')).toHaveText('Tour of this screen');
    await page.getByTestId('platform-tour').click();
    await expect(page.getByTestId('tour-progress')).toHaveText(`1 of ${tour.steps.length}`);
    await page.getByTestId('tour-skip').click();
    await expect(page.getByTestId('tour')).toHaveCount(0);
    expect(companyCalls).toEqual([]);

    // Escape leaves it too.
    await page.getByTestId('platform-tour').click();
    await expect(page.getByTestId('tour')).toBeVisible();
    await expect(page.getByTestId('tour-next')).toBeFocused();   // the keyboard is on the card once it has settled
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('tour')).toHaveCount(0);
    await context.close();
  });

  test('what an operator has seen is theirs alone: a second administrator in the same browser is shown the tour, and the first is not shown it again', async ({ browser, request }) => {
    test.setTimeout(180_000);
    await addAdmin(request);
    const { context, page } = await newContext(browser);
    await toursOn(page);

    // The first administrator leaves the tour early: that counts as seen.
    await operatorSignIn(page);
    await page.getByTestId('nav-email').click();
    await expect(page.getByTestId('tour')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('tour-skip').click();
    await expect(page.getByTestId('tour')).toHaveCount(0);
    await page.getByTestId('platform-signout').click();
    await expect(page).toHaveURL(/\/platform\/login$/);

    // The second one, in the very same browser, is offered it.
    await operatorSignIn(page, ADMIN2.email, ADMIN2.password);
    await page.getByTestId('nav-email').click();
    await expect(page.getByTestId('tour')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('tour')).toHaveAttribute('data-tour-key', PLATFORM_EMAIL_TOUR);
    await page.getByTestId('tour-skip').click();
    expect(Object.keys(await seenEntries(page))).toHaveLength(2);
    await page.getByTestId('platform-signout').click();
    await expect(page).toHaveURL(/\/platform\/login$/);

    // And the first is still not shown it.
    await operatorSignIn(page);
    await page.getByTestId('nav-email').click();
    await expect(page.getByTestId('email-routing')).toBeVisible();
    await expect(page.getByTestId('tour')).toHaveCount(0);
    await context.close();
  });

  test('a tour on screen is put away when the operator is signed out from another tab, and is not counted as seen', async ({ browser }) => {
    test.setTimeout(120_000);
    const { context, page } = await newContext(browser);
    await toursOn(page);
    await operatorSignIn(page);
    await page.getByTestId('nav-email').click();
    await expect(page.getByTestId('tour')).toBeVisible({ timeout: 15_000 });

    // Another tab of the same browser signs the operator out (the console hears it on the channel it uses for that). The second tab restores the session from the same cookie, then signs out for real.
    const other = await context.newPage();
    await other.goto('/platform/overview');
    await expect(other.getByTestId('operator-name')).toBeVisible();
    await other.getByTestId('platform-signout').click();
    await expect(other).toHaveURL(/\/platform\/login$/);
    await expect(page).toHaveURL(/\/platform\/login$/);
    await expect(page.getByTestId('tour')).toHaveCount(0);
    expect(await seenEntries(page), 'a tour that was cut short by a sign-out is not seen').toEqual({});

    // Signing in again finds no tour left on screen from before.
    await operatorSignIn(page);
    await expect(page.getByTestId('operator-name')).toBeVisible();
    await expect(page.getByTestId('tour')).toHaveCount(0);
    await context.close();
  });
});
