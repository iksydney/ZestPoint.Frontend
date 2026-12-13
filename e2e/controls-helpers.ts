import { Browser, BrowserContext, Page, expect } from '@playwright/test';
import { newContext } from './helpers';
import { Answer, api } from './till-tax-helpers';

/**
 * What the specs of the controls batch (backend B3b: favourite items, the cash-out limit, a supervisor for a large discount or cash out) share: the company's operations settings read and written
 * as the screens do, a custom role that may give discounts but may not approve one, staff made through the API with a PIN, and a person signed in on a screen of their own. Everything is done as
 * whoever is signed in on the page, against the throw-away database.
 */

/** The operations settings as the server holds them (what the settings screen reads). */
export async function readSettings(page: Page): Promise<Record<string, unknown>> {
  const got = await api(page, 'GET', '/api/v1/settings/operations');
  expect(got.status, JSON.stringify(got.body).slice(0, 200)).toBe(200);
  return got.body.result as Record<string, unknown>;
}

/**
 * Writes the settings back with `patch` changed, the way the settings screen does (everything it read, less the default rate, which stays as it is when left out).
 * `leave` names fields to leave out of the request altogether, as an older screen that does not know them would. Answers the server's answer.
 */
export async function putSettings(page: Page, patch: Record<string, unknown>, leave: readonly string[] = []): Promise<Answer> {
  const current = await readSettings(page);
  const { defaultTaxRateId, defaultTax, ...rest } = current;
  void defaultTaxRateId; void defaultTax;
  const body: Record<string, unknown> = { ...rest, ...patch };
  for (const key of leave) delete body[key];
  return api(page, 'PUT', '/api/v1/settings/operations', body);
}

/** The company's discount limit, in percent, and the cash-out limit (a number sets it, null takes it away, left out keeps it), set through the API. */
export async function setLimits(page: Page, limits: { discountPercent?: number; cashOut?: number | null }): Promise<void> {
  const patch: Record<string, unknown> = {};
  const leave: string[] = [];
  if (limits.discountPercent !== undefined) patch['discountApprovalPercent'] = limits.discountPercent;
  if (typeof limits.cashOut === 'number') patch['cashOutSupervisorLimit'] = limits.cashOut;
  else if (limits.cashOut === null) { patch['clearCashOutSupervisorLimit'] = true; leave.push('cashOutSupervisorLimit'); }
  const done = await putSettings(page, patch, leave);
  expect(done.status, JSON.stringify(done.body).slice(0, 300)).toBe(200);
}

interface RoleJson { id: string; name: string; systemKey: string | null; permissions: string[] }

/** The id of a ready-made role by its key ("cashier", "supervisor", ...). */
export async function roleIdOf(page: Page, systemKey: string): Promise<string> {
  const roles = (await api(page, 'GET', '/api/v1/roles')).body.result as RoleJson[];
  const found = roles.find((r) => r.systemKey === systemKey);
  expect(found, `the company has the ${systemKey} role`).toBeTruthy();
  return found!.id;
}

/** A custom role with everything the ready-made Cashier role holds, and `extra` besides (for example the discount right, which no ready-made seller role holds). Answers its id. */
export async function sellerRole(page: Page, name: string, extra: readonly string[]): Promise<string> {
  const roles = (await api(page, 'GET', '/api/v1/roles')).body.result as RoleJson[];
  const cashier = roles.find((r) => r.systemKey === 'cashier')!;
  const made = await api(page, 'POST', '/api/v1/roles', { name, description: null, permissions: [...new Set([...cashier.permissions, ...extra])] });
  expect(made.status, JSON.stringify(made.body).slice(0, 300)).toBeLessThan(300);
  return (made.body.result as RoleJson).id;
}

/** A person who signs in with a staff code and this PIN, working at every branch; answers their staff code. */
export async function addPinStaff(page: Page, name: string, roleId: string, pin: string): Promise<string> {
  const made = await api(page, 'POST', '/api/v1/staff', { displayName: name, email: null, roleIds: [roleId], hasAllBranches: true, branchIds: [], pin, sendInvitation: false });
  expect(made.status, JSON.stringify(made.body).slice(0, 300)).toBeLessThan(300);
  return (made.body.result.staff.staffCode as string).trim();
}

/** Signs a person in with their staff code and PIN on the page. */
export async function pinSignIn(page: Page, slug: string, code: string, pin: string): Promise<void> {
  await page.goto('/login');
  await page.getByTestId('login-slug').fill(slug);
  await page.getByTestId('mode-pin').click();
  await page.getByTestId('login-code').fill(code);
  await page.getByTestId('login-pin').fill(pin);
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(/\/app\/(dashboard|pos)/);
}

/** A person on a screen of their own (another browser context), signed in. */
export async function personOnTheirOwnScreen(browser: Browser, slug: string, code: string, pin: string): Promise<{ context: BrowserContext; page: Page }> {
  const own = await newContext(browser);
  await pinSignIn(own.page, slug, code, pin);
  return own;
}

/** The testids of the tiles in the till's item list, in the order they are shown. */
export async function tileOrder(page: Page): Promise<string[]> {
  return page.getByTestId('product-grid').locator('[data-testid^="product-"]').evaluateAll((els) => els.map((e) => (e.getAttribute('data-testid') ?? '').replace(/^product-/, '')));
}

/** Opens the owner's Activity log, narrowed to one area of the filter (the area's value, for example "pos.discount"). */
export async function openActivityLog(page: Page, area: string): Promise<void> {
  await page.goto('/app/staff');
  await page.getByRole('tab', { name: 'Activity log' }).click();
  await page.getByTestId('audit-filter').selectOption(area);
}

/** Keeps the body of every request the page sends to the sync route (what a till sends from its queue), so that a spec can look at what was really sent. */
export async function recordSyncBodies(page: Page): Promise<string[]> {
  const bodies: string[] = [];
  await page.route('**/api/v1/sync', async (route) => {
    bodies.push(route.request().postData() ?? '');
    try { await route.continue(); } catch { /* the page is offline: the request fails as it would anyway */ }
  });
  return bodies;
}

/** What a person typed to authorise something is never part of what a till queues: no authoriser, PIN, password or e-mail in what was sent. */
export function expectNoCredentials(bodies: readonly string[]): void {
  const sent = bodies.join('\n');
  expect(sent).not.toMatch(/authori[sz]er|"pin"|"password"|"staffCode"|"email"/i);
}
