import { expect, test, Page } from '@playwright/test';
import { PLATFORM_SECURITY_TOUR, PLATFORM_TOURS } from '../src/app/core/tour/platform-tours';
import { ApiMock, ok, securityDto, session } from './console-mock-helpers';

/**
 * The Security screen's guided tour after batch C added the e-mailed code and the address list to the screen (operator security programme; core/tour/platform-tours.ts, version 2). Against a MOCKED API
 * (e2e/console-mock-helpers.ts), so that it can be held to a person who took version 1 as well as to a new one: every step is walked on the real screen (a step that points at something that has moved
 * fails the walk), and a person who has seen version 1 is shown only what is new. The real server's own record of what an operator has seen is held by e2e/platform-security-tour.spec.ts.
 */
const TOURS = '/api/v1/platform/me/tours';

async function open(page: Page, mock: ApiMock, seen: { key: string; version: number; skipped: boolean }[]): Promise<void> {
  mock.on('POST /api/v1/platform/auth/refresh', ok(session()))
    .on('GET /api/v1/platform/security', ok(securityDto()))
    .on(`GET ${TOURS}`, ok(seen))
    .on(`PUT ${TOURS}/${PLATFORM_SECURITY_TOUR}`, (call) => ok({ key: PLATFORM_SECURITY_TOUR, version: call.body.version, skipped: call.body.skipped }));
  await page.addInitScript(() => { try { localStorage.setItem('zp.tours.auto', 'on'); } catch { /* ignore */ } });
  await mock.install(page);
  await page.goto('/platform/security');
}

/** Steps through the tour on screen to its end; returns the ids shown. Fails on a step whose target is not on the screen. */
async function walk(page: Page): Promise<string[]> {
  const host = page.getByTestId('tour');
  await expect(host).toBeVisible({ timeout: 20_000 });
  const shown: string[] = [];
  for (let guard = 0; guard < 20; guard++) {
    await expect(page.getByTestId('tour-title')).toBeVisible();
    const id = (await host.getAttribute('data-tour-step'))!;
    shown.push(id);
    expect(await host.getAttribute('data-tour-missing'), `step ${id} points at something that is not on screen`).toBe('');
    const last = (await page.getByTestId('tour-next').innerText()).trim() === 'Done';
    await page.getByTestId('tour-next').click();
    if (last) break;
    await expect(host).not.toHaveAttribute('data-tour-step', id);
  }
  await expect(host).toHaveCount(0);
  return shown;
}

const tour = PLATFORM_TOURS.find((t) => t.key === PLATFORM_SECURITY_TOUR)!;

test('the tour is version 2 and says what changed for a person who took version 1', () => {
  expect(tour.version).toBe(2);
  expect(tour.changes?.map((c) => c.version)).toEqual([2]);
  expect(tour.changes![0]!.steps.map((s) => s.id)).toEqual(['email', 'allowlist']);
  for (const s of tour.changes![0]!.steps) expect(tour.steps.some((t) => t.id === s.id), `${s.id} is also a step of the whole tour`).toBe(true);
});

test('a new operator is walked through every step on the real screen, the e-mailed code and the address list included, and it is kept as seen at version 2', async ({ page }) => {
  const mock = new ApiMock();
  await open(page, mock, []);
  await expect(page.getByTestId('tour-progress')).toHaveText(`1 of ${tour.steps.length}`, { timeout: 20_000 });
  const shown = await walk(page);
  expect(shown).toEqual(tour.steps.map((s) => s.id));
  expect(shown.indexOf('email')).toBeGreaterThan(shown.indexOf('add'));
  expect(shown.indexOf('allowlist')).toBeGreaterThan(shown.indexOf('email'));
  await expect.poll(() => mock.to(`PUT ${TOURS}/${PLATFORM_SECURITY_TOUR}`).map((c) => c.body)).toEqual([{ version: 2, skipped: false }]);
});

test('an operator who took version 1 is shown only the two boxes that are new', async ({ page }) => {
  const mock = new ApiMock();
  await open(page, mock, [{ key: PLATFORM_SECURITY_TOUR, version: 1, skipped: false }]);
  await expect(page.getByTestId('tour-progress')).toHaveText('1 of 2', { timeout: 20_000 });
  expect(await walk(page)).toEqual(['email', 'allowlist']);
  await expect.poll(() => mock.to(`PUT ${TOURS}/${PLATFORM_SECURITY_TOUR}`).map((c) => c.body)).toEqual([{ version: 2, skipped: false }]);
});

test('an operator who has seen version 2 is not shown it again', async ({ page }) => {
  const mock = new ApiMock();
  await open(page, mock, [{ key: PLATFORM_SECURITY_TOUR, version: 2, skipped: false }]);
  await expect(page.getByTestId('sec-factors')).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('tour')).toHaveCount(0);
});
