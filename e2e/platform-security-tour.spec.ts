import { APIRequestContext, Page, expect, test } from '@playwright/test';
import { PLATFORM_AUDIT_TOUR, PLATFORM_SECURITY_TOUR, PLATFORM_TOURS } from '../src/app/core/tour/platform-tours';
import { newContext } from './helpers';

/**
 * The guided tours of the operator console's Security and Audit screens (operator security programme, work package 9; the E-mail screen's tour and how tours are kept are in e2e/platform-tour.spec.ts).
 * Every step of each is walked here on the real screen, so a step that points at something that has moved or been renamed fails this test (the same rule as e2e/tour.spec.ts for the company's tours).
 * Tours do not start by themselves in the other browser tests; this one switches that on for itself. Each test makes its own Administrator, so each starts with nothing seen.
 */

const ADMIN_EMAIL = 'operator@zestpoint.e2e';
const ADMIN_PASSWORD = 'Operat0r-E2E-Passw0rd!';
const RUN = Math.random().toString(36).slice(2, 8);
let made = 0;

interface Operator { email: string; password: string }

async function newAdmin(request: APIRequestContext, label: string): Promise<Operator> {
  const who = { name: `Sectour ${label}`, email: `sectour-${label}-${RUN}-${++made}@zestpoint.e2e`, password: 'SecTour-Passw0rd-123!' };
  const login = await request.post('/api/v1/platform/auth/login', { data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  expect(login.status(), 'sign-in of the first administrator').toBe(200);
  const token = ((await login.json()) as { result: { accessToken: string } }).result.accessToken;
  const done = await request.post('/api/v1/platform/operators', { headers: { Authorization: `Bearer ${token}` }, data: { displayName: who.name, email: who.email, role: 'Admin', initialPassword: who.password } });
  expect(done.status(), `adding the operator ${label}`).toBe(200);
  return who;
}

interface SeenRow { key: string; version: number; skipped: boolean }

async function serverSeen(request: APIRequestContext, op: Operator): Promise<SeenRow[]> {
  const login = await request.post('/api/v1/platform/auth/login', { data: { email: op.email, password: op.password } });
  expect(login.status()).toBe(200);
  const token = ((await login.json()) as { result: { accessToken: string } }).result.accessToken;
  const got = await request.get('/api/v1/platform/me/tours', { headers: { Authorization: `Bearer ${token}` } });
  expect(got.status()).toBe(200);
  return ((await got.json()) as { result: SeenRow[] }).result;
}

async function signIn(page: Page, op: Operator): Promise<void> {
  await page.goto('/platform/login');
  await page.getByTestId('platform-email').fill(op.email);
  await page.getByTestId('platform-password').fill(op.password);
  await page.getByTestId('platform-submit').click();
  await expect(page).toHaveURL(/\/platform\/overview$/);
}

/** Steps through the tour on screen to its end and returns the ids of the steps that were shown. Fails on any step that was missing, worded differently from its definition, or drawn outside the window. */
async function walk(page: Page, key: string): Promise<string[]> {
  const tour = PLATFORM_TOURS.find((t) => t.key === key)!;
  const host = page.getByTestId('tour');
  await expect(host).toBeVisible({ timeout: 20_000 });
  await expect(host).toHaveAttribute('data-tour-key', key);
  const shown: string[] = [];
  for (let guard = 0; guard < tour.steps.length + 2; guard++) {
    await expect(page.getByTestId('tour-title')).toBeVisible();
    const id = (await host.getAttribute('data-tour-step'))!;
    shown.push(id);
    const step = tour.steps.find((s) => s.id === id)!;
    await expect(page.getByTestId('tour-title'), `${key}/${id}`).toHaveText(step.title);
    await expect(page.getByTestId('tour-body'), `${key}/${id}`).toHaveText(step.body);
    const view = page.viewportSize()!;
    const card = page.getByRole('dialog', { name: step.title });
    const edges = async () => { const b = (await card.boundingBox())!; return { left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height }; };
    await expect.poll(async () => (await edges()).left, { message: `${key}/${id} left` }).toBeGreaterThanOrEqual(0);
    await expect.poll(async () => (await edges()).top, { message: `${key}/${id} top` }).toBeGreaterThanOrEqual(0);
    await expect.poll(async () => (await edges()).right, { message: `${key}/${id} right` }).toBeLessThanOrEqual(view.width + 1);
    await expect.poll(async () => (await edges()).bottom, { message: `${key}/${id} bottom` }).toBeLessThanOrEqual(view.height + 1);
    expect(await host.getAttribute('data-tour-missing'), `${key}: a step points at something that is not on screen`).toBe('');

    const last = (await page.getByTestId('tour-next').innerText()).trim() === 'Done';
    await page.getByTestId('tour-next').click();
    if (last) break;
    await expect(host).not.toHaveAttribute('data-tour-step', id);
  }
  await expect(host).toHaveCount(0);
  return shown;
}

test.describe('The operator console tours of the Security and Audit screens', () => {
  test('each starts by itself the first time its screen is opened, every step is on the real screen, and it is kept as seen for the operator on the server', async ({ browser, request }) => {
    test.setTimeout(240_000);
    const op = await newAdmin(request, 'both');
    const { context, page } = await newContext(browser);
    await page.addInitScript(() => { try { localStorage.setItem('zp.tours.auto', 'on'); } catch { /* ignore */ } });
    await signIn(page, op);

    // Security: opened from the link beside the operator's name.
    await page.getByTestId('nav-security').click();
    await expect(page).toHaveURL(/\/platform\/security$/);
    const security = PLATFORM_TOURS.find((t) => t.key === PLATFORM_SECURITY_TOUR)!;
    await expect(page.getByTestId('tour-progress')).toHaveText(`1 of ${security.steps.length}`, { timeout: 20_000 });
    expect(await walk(page, PLATFORM_SECURITY_TOUR)).toEqual(security.steps.map((s) => s.id));
    expect(security.steps.map((s) => s.id), 'the e-mailed code and the address list (batch C) are steps of the tour').toEqual(expect.arrayContaining(['email', 'allowlist']));

    // Audit: a different tour for a different screen.
    await page.getByTestId('nav-audit').click();
    await expect(page).toHaveURL(/\/platform\/audit$/);
    const audit = PLATFORM_TOURS.find((t) => t.key === PLATFORM_AUDIT_TOUR)!;
    await expect(page.getByTestId('tour-progress')).toHaveText(new RegExp(`^1 of ${audit.steps.length}$`), { timeout: 20_000 });
    expect(await walk(page, PLATFORM_AUDIT_TOUR)).toEqual(audit.steps.map((s) => s.id));

    // Both are kept on the server, for this operator, finished (not skipped).
    await expect.poll(async () => (await serverSeen(request, op)).map((r) => `${r.key}:${r.version}:${r.skipped}`).sort())
      .toEqual([`${PLATFORM_AUDIT_TOUR}:${audit.version}:false`, `${PLATFORM_SECURITY_TOUR}:${security.version}:false`]);

    // Neither starts again; the button takes it again.
    await page.reload();
    await expect(page.getByTestId('audit-title')).toBeVisible();
    await expect(page.getByTestId('tour')).toHaveCount(0);
    await expect(page.getByTestId('platform-tour')).toHaveText('Tour of this screen');
    await page.getByTestId('platform-tour').click();
    await expect(page.getByTestId('tour-progress')).toHaveText(`1 of ${audit.steps.length}`);
    await page.getByTestId('tour-skip').click();
    await expect(page.getByTestId('tour')).toHaveCount(0);
    await context.close();
  });
});
