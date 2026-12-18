import { APIRequestContext, Page, expect, test } from '@playwright/test';
import { PLATFORM_EMAIL_TOUR, PLATFORM_TOURS } from '../src/app/core/tour/platform-tours';
import { newContext } from './helpers';

/**
 * The guided tour of the operator console's E-mail screen (batch W10, WP5b; the store moved in W12). The console has its own tours (core/tour/platform-tours.ts), drawn by the same host as the company's. What an
 * operator has seen is kept for their account on the server (`/api/v1/platform/me/tours`, FND-326, backend B8): nothing is sent to the company's tour endpoint, which an operator's token is not for, and the browser's
 * own storage is only the fallback for a server that cannot be reached (and holds what an earlier version of the console kept there, which is sent up once and then cleared).
 * Every step is walked here on the real screen, so a step that points at something that has moved fails this test (the same rule as e2e/tour.spec.ts for the company's tours).
 *
 * Tours do not start by themselves in the other browser tests; this one switches that on for itself.
 */

const ADMIN_EMAIL = 'operator@zestpoint.e2e';
const ADMIN_PASSWORD = 'Operat0r-E2E-Passw0rd!';
const RUN = Math.random().toString(36).slice(2, 8);
const SEEN_KEY_PREFIX = 'zp.platform.tours.';

interface OperatorLogin { id: string; token: string }

/** An operator's own sign-in through the API: their id and a token for their own requests. */
async function operatorLogin(request: APIRequestContext, email: string, password: string): Promise<OperatorLogin> {
  const login = await request.post('/api/v1/platform/auth/login', { data: { email, password } });
  expect(login.status(), `sign-in of ${email}`).toBe(200);
  const result = ((await login.json()) as { result: { id: string; accessToken: string } }).result;
  return { id: result.id, token: result.accessToken };
}

interface SeenRow { key: string; version: number; skipped: boolean }

/** What the server holds about which console tours this operator has taken. */
async function serverSeen(request: APIRequestContext, email: string, password: string): Promise<SeenRow[]> {
  const who = await operatorLogin(request, email, password);
  const got = await request.get('/api/v1/platform/me/tours', { headers: { Authorization: `Bearer ${who.token}` } });
  expect(got.status()).toBe(200);
  return ((await got.json()) as { result: SeenRow[] }).result;
}

interface Operator { name: string; email: string; password: string }
let made = 0;

/**
 * A new operator (an Administrator made by the first one), so that each test begins from a known place: the database of the tests is kept between runs, and "start over" (`DELETE platform/me/tours`) cannot be used
 * for it, because it removes the rows softly and the next save of the same tour is then refused with a 500 (FND-340: the unique index still holds the removed row).
 */
async function newOperator(request: APIRequestContext, label: string): Promise<Operator> {
  const who: Operator = { name: `Tour ${label}`, email: `tour-${label}-${RUN}-${++made}@zestpoint.e2e`, password: 'TourAdmin-Passw0rd-123!' };
  const login = await request.post('/api/v1/platform/auth/login', { data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  expect(login.status(), 'sign-in of the first administrator').toBe(200);
  const token = ((await login.json()) as { result: { accessToken: string } }).result.accessToken;
  const done = await request.post('/api/v1/platform/operators', { headers: { Authorization: `Bearer ${token}` }, data: { displayName: who.name, email: who.email, role: 'Admin', initialPassword: who.password } });
  expect(done.status(), `adding the operator ${label}`).toBe(200);
  expect(await serverSeen(request, who.email, who.password), 'a new operator has seen nothing').toEqual([]);
  return who;
}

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
  test('it starts by itself the first time the E-mail screen is opened, is walked on the real screen, is kept for the operator on the server and never offered again; the button takes it again', async ({ browser, request }) => {
    test.setTimeout(180_000);
    const op = await newOperator(request, 'one');
    const { context, page } = await newContext(browser);
    await toursOn(page);
    const companyCalls: string[] = [];
    const platformCalls: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/api/v1/me/tours')) companyCalls.push(`${r.method()} ${r.url()}`);
      if (r.url().includes('/api/v1/platform/me/tours')) platformCalls.push(`${r.method()} ${new URL(r.url()).pathname}`);
    });

    await operatorSignIn(page, op.email, op.password);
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

    // Seen is kept, for this operator, on the server: this tour, this version, finished (not skipped). The browser holds nothing; nothing went to the company's tour endpoint.
    expect(await serverSeen(request, op.email, op.password)).toMatchObject([{ key: PLATFORM_EMAIL_TOUR, version: tour.version, skipped: false }]);
    expect(platformCalls).toContain(`PUT /api/v1/platform/me/tours/${PLATFORM_EMAIL_TOUR}`);
    expect(await seenEntries(page), 'the browser keeps nothing while the server can be reached').toEqual({});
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
    const first = await newOperator(request, 'first');
    const second = await newOperator(request, 'second');
    const { context, page } = await newContext(browser);
    await toursOn(page);

    // The first administrator leaves the tour early: that counts as seen.
    await operatorSignIn(page, first.email, first.password);
    await page.getByTestId('nav-email').click();
    await expect(page.getByTestId('tour')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('tour-skip').click();
    await expect(page.getByTestId('tour')).toHaveCount(0);
    await page.getByTestId('platform-signout').click();
    await expect(page).toHaveURL(/\/platform\/login$/);

    // The second one, in the very same browser, is offered it.
    await operatorSignIn(page, second.email, second.password);
    await page.getByTestId('nav-email').click();
    await expect(page.getByTestId('tour')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('tour')).toHaveAttribute('data-tour-key', PLATFORM_EMAIL_TOUR);
    await page.getByTestId('tour-skip').click();
    // Each operator has their own record on the server, both left early (skipped counts as seen); the browser holds none.
    await expect.poll(async () => (await serverSeen(request, second.email, second.password)).length).toBe(1);
    expect(await serverSeen(request, first.email, first.password)).toMatchObject([{ key: PLATFORM_EMAIL_TOUR, skipped: true }]);
    expect(await serverSeen(request, second.email, second.password)).toMatchObject([{ key: PLATFORM_EMAIL_TOUR, skipped: true }]);
    expect(await seenEntries(page)).toEqual({});
    await page.getByTestId('platform-signout').click();
    await expect(page).toHaveURL(/\/platform\/login$/);

    // And the first is still not shown it.
    await operatorSignIn(page, first.email, first.password);
    await page.getByTestId('nav-email').click();
    await expect(page.getByTestId('email-routing')).toBeVisible();
    await expect(page.getByTestId('tour')).toHaveCount(0);
    await context.close();
  });

  test('a tour on screen is put away when the operator is signed out from another tab, and is not counted as seen', async ({ browser, request }) => {
    test.setTimeout(120_000);
    const op = await newOperator(request, 'three');
    const { context, page } = await newContext(browser);
    await toursOn(page);
    await operatorSignIn(page, op.email, op.password);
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
    expect(await serverSeen(request, op.email, op.password), 'nor does the server hold it').toEqual([]);

    // Signing in again finds no tour left on screen from before.
    await operatorSignIn(page, op.email, op.password);
    await expect(page.getByTestId('operator-name')).toBeVisible();
    await expect(page.getByTestId('tour')).toHaveCount(0);
    await context.close();
  });

  test('what this browser held from the console\'s earlier version is sent up once and then cleared, and is not shown the tour again', async ({ browser, request }) => {
    test.setTimeout(120_000);
    const op = await newOperator(request, 'four');
    const operator = await operatorLogin(request, op.email, op.password);
    const tour = PLATFORM_TOURS.find((t) => t.key === PLATFORM_EMAIL_TOUR)!;
    const { context, page } = await newContext(browser);
    await toursOn(page);
    // The browser holds this operator's record from before the server had a place for it.
    await page.goto('/platform/login');
    await page.evaluate(([key, tourKey, version]) => localStorage.setItem(key as string, JSON.stringify({ [tourKey as string]: version })), [SEEN_KEY_PREFIX + operator.id, PLATFORM_EMAIL_TOUR, tour.version]);
    await operatorSignIn(page, op.email, op.password);
    await page.getByTestId('nav-email').click();
    await expect(page.getByTestId('email-routing')).toBeVisible();
    await expect(page.getByTestId('tour'), 'seen before, so not offered').toHaveCount(0);
    // The server has it now, and the browser's own copy is gone.
    await expect.poll(async () => (await serverSeen(request, op.email, op.password)).map((r) => `${r.key}:${r.version}`)).toEqual([`${PLATFORM_EMAIL_TOUR}:${tour.version}`]);
    await expect.poll(async () => Object.keys(await seenEntries(page)).length).toBe(0);
    await context.close();
  });

  test('a server that cannot be reached does not stop the console: the tour is kept in this browser, and sent up as soon as the server can be reached', async ({ browser, request }) => {
    test.setTimeout(180_000);
    const op = await newOperator(request, 'five');
    const operator = await operatorLogin(request, op.email, op.password);
    const tour = PLATFORM_TOURS.find((t) => t.key === PLATFORM_EMAIL_TOUR)!;
    const { context, page } = await newContext(browser);
    await toursOn(page);
    await operatorSignIn(page, op.email, op.password);
    // The tour record cannot be reached (the rest of the console can): the tour starts, is walked, and is kept in this browser.
    await page.route('**/api/v1/platform/me/tours**', (route) => route.abort());
    await page.getByTestId('nav-email').click();
    await expect(page.getByTestId('tour')).toBeVisible({ timeout: 15_000 });
    expect(await walk(page)).toEqual(tour.steps.map((s) => s.id));
    await expect.poll(async () => (await seenEntries(page))[operator.id]).toEqual({ [PLATFORM_EMAIL_TOUR]: tour.version });
    expect(await serverSeen(request, op.email, op.password), 'the server was never reached').toEqual([]);

    // The server can be reached again: the next time the console is opened, what the browser kept is sent up and cleared, and the tour is not offered again.
    await page.unroute('**/api/v1/platform/me/tours**');
    await page.reload();
    await expect(page.getByTestId('email-routing')).toBeVisible();
    await expect(page.getByTestId('tour')).toHaveCount(0);
    await expect.poll(async () => (await serverSeen(request, op.email, op.password)).map((r) => `${r.key}:${r.version}`)).toEqual([`${PLATFORM_EMAIL_TOUR}:${tour.version}`]);
    await expect.poll(async () => Object.keys(await seenEntries(page)).length).toBe(0);
    await context.close();
  });
});
