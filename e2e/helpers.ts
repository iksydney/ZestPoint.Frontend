import { Browser, BrowserContext, Locator, Page, expect } from '@playwright/test';

export const PASSWORD = 'Str0ngPassw0rd!';

/** A real 32x32 PNG. */
export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAGklEQVR42u3BAQ0AAADCoPdPbQ43oAAAAAAAAAAA4G0QIAAB1wFq6gAAAABJRU5ErkJggg==',
  'base64'
);

export interface Registered {
  name: string;
  slug: string;
  email: string;
}

const unique = () => Math.random().toString(36).slice(2, 8);

/** Picks an option in a zp-search-select by typing and pressing Enter. */
export async function pick(page: Page, testId: string, text: string): Promise<void> {
  const box = page.getByTestId(testId);
  await box.click();
  await box.fill(text);
  await box.press('Enter');
}

/**
 * Chooses an entry of a searchable list (`zp-search-select`) the way a person does: click the box, type the words, press Enter. The first
 * entry that fits the words is taken, an exact name before a partial one, so type enough of the name to be the first fit. `scope` is the
 * page or any part of it. It takes the place of `selectOption` wherever a native select was made searchable.
 */
export async function choose(scope: Page | Locator, testId: string, text: string): Promise<void> {
  const box = scope.getByTestId(testId);
  const list = scope.getByTestId(`${testId}-list`);
  await box.click();
  await box.fill(text);
  // Entries read from the server can arrive a moment after the box is drawn: wait until one fits the words, then take it.
  await expect(list.locator('[data-value]').first()).toBeVisible();
  await box.press('Enter');
  await expect(list).toHaveCount(0);
}

/** A bar-type business must answer "Will you use the bar man method?" before it can continue. Fails when the question is not asked. */
export async function answerBarManQuestion(page: Page, use = false): Promise<void> {
  await expect(page.getByTestId('bar-man-question')).toBeVisible();
  await page.getByTestId(use ? 'bar-man-yes' : 'bar-man-no').check();
}

/**
 * Answers the bar man question when the chosen type is asked it, and does nothing otherwise. Typing a type name picks the first entry that fits
 * (the search lists an exact name first since 2026-11-22; before that "Bar" found Retail Store through "barcode": FND-076), so this looks at what
 * the page asks instead of trusting which type was picked.
 */
export async function answerBarManQuestionIfAsked(page: Page, use = false): Promise<void> {
  await expect(page.getByTestId('setup-summary')).not.toContainText('Pick your business type'); // the chosen type has been applied
  if (await page.getByTestId('bar-man-question').count()) await page.getByTestId(use ? 'bar-man-yes' : 'bar-man-no').check();
}

/** Walks the real registration flow in the browser and lands on the onboarding wizard. `query` is what a plan link on the pricing page adds to /register (for example `plan=pro&interval=yearly`). */
export async function registerViaUi(page: Page, opts: { name?: string; type?: string; barManMethod?: boolean; query?: string } = {}): Promise<Registered> {
  const id = unique();
  const name = opts.name ?? `E2E Venue ${id}`;
  const email = `owner-${id}@example.com`;
  const type = opts.type ?? 'Bar';

  await page.goto(opts.query ? `/register?${opts.query}` : '/register');
  await pick(page, 'enterprise-type', type);
  if (opts.barManMethod !== undefined) await answerBarManQuestion(page, opts.barManMethod); // the caller needs a bar-type business
  else await answerBarManQuestionIfAsked(page);
  await page.getByTestId('next').click();

  await page.getByTestId('company-name').fill(name);
  // The e2e database persists between runs, so make the subdomain unique.
  await page.getByTestId('slug').fill(`e2e-${id}`);
  await page.getByTestId('business-email').fill(`hello-${id}@example.com`);
  await page.getByTestId('business-phone').fill('+2348012345678');
  await page.getByTestId('location').fill('12 Admiralty Way, Lekki, Lagos');
  await expect(page.getByTestId('next')).toBeEnabled();
  const slug = await page.getByTestId('slug').inputValue();
  // The availability check can finish just as the button is pressed and swallow the click; press again until the next step appears.
  for (let attempt = 0; attempt < 4; attempt++) {
    if (await page.getByTestId('admin-name').isVisible()) break;
    await page.getByTestId('next').click({ timeout: 5000 }).catch(() => undefined);
    await page.getByTestId('admin-name').waitFor({ state: 'visible', timeout: 3000 }).catch(() => undefined);
  }

  await page.getByTestId('admin-name').fill('Ada Obi');
  await page.getByTestId('admin-email').fill(email);
  await page.getByTestId('admin-password').fill(PASSWORD);
  await page.getByTestId('admin-confirm').fill(PASSWORD);
  await page.getByTestId('accept-terms').check();
  await page.getByTestId('submit').click();

  await expect(page).toHaveURL(/\/onboarding$/);
  return { name, slug, email };
}

export async function signInViaUi(page: Page, who: Registered): Promise<void> {
  await page.goto('/login');
  await page.getByTestId('login-slug').fill(who.slug);
  await page.getByTestId('login-email').fill(who.email);
  await page.getByTestId('login-password').fill(PASSWORD);
  await page.getByTestId('login-submit').click();
}

/** Reads a CSS custom property from an element (or the document root when no selector is given). */
export async function cssVar(page: Page, name: string, testId?: string): Promise<string> {
  return page.evaluate(
    ([n, id]) => {
      const el = id ? document.querySelector(`[data-testid="${id}"]`)! : document.documentElement;
      return getComputedStyle(el).getPropertyValue(n).trim();
    },
    [name, testId ?? null] as const
  );
}

export async function newContext(browser: Browser): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  return { context, page: await context.newPage() };
}

/** Sets a colour through the hex field (the same path a person typing would use). */
export async function setHex(page: Page, which: 'primary' | 'secondary' | 'background' | 'surface' | 'text', value: string): Promise<void> {
  const field = page.getByTestId(`hex-${which}`);
  await field.fill(value);
}

/**
 * Anyone who sells or takes orders, the owner included, must start a shift the moment they open the Point of Sale (owner's rule, 2026-11-15,
 * changed 2026-11-24; sign-in is free and no other screen asks): the Start your shift box stands where the till would be. This fills it in and
 * starts the shift, and the till takes its place. It expects the box to be on screen, so it fails if the box was never asked for.
 */
export async function startShiftWhenAsked(page: Page, float = '0'): Promise<void> {
  const box = page.getByTestId('shift-box');
  await expect(box).toBeVisible();
  await box.getByTestId('shift-box-float').fill(float);
  await box.getByTestId('shift-box-confirm').check();
  await box.getByTestId('shift-box-start').click();
  await expect(box).toHaveCount(0);
}

/**
 * Gets past the Point of Sale's shift gate for someone who is on the Point of Sale screen: when the box is asked for, the shift is started with
 * `float`; when a shift is already running the till is simply there. It waits for one or the other, so it never judges the screen too early.
 */
export async function passShiftGate(page: Page, float = '0'): Promise<void> {
  const box = page.getByTestId('shift-box');
  await expect(box.or(page.getByTestId('bill-list'))).toBeVisible();
  if (await box.isVisible()) await startShiftWhenAsked(page, float);
  await expect(page.getByTestId('bill-list')).toBeVisible();
}

/** Opens the Point of Sale as a person does (the address) and gets past its shift gate. */
export async function openPos(page: Page, float = '0'): Promise<void> {
  await page.goto('/app/pos');
  await passShiftGate(page, float);
}

/**
 * Sets the company's tax the way the old Settings boxes did (the default rate's name and percentage, and whether prices include tax), through the settings call that the old screen and
 * the old phones still use and that still moves the default rate (backend architecture.md section 69). For the specs that are about something other than the tax screens and need a company
 * with a tax; the tax screens have their own spec (`tax-rates.spec.ts`). The page must be on a screen of the application (it holds the sign-in).
 */
export async function setCompanyTax(page: Page, name: string, percent: number, inclusive = false): Promise<void> {
  const result = await page.evaluate(async ([n, p, inc]) => {
    const auth = await fetch('/api/v1/auth/refresh', { method: 'POST', headers: { 'X-Requested-With': 'ZestPoint' } });
    const token = (await auth.json()).result.accessToken as string;
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const current = (await (await fetch('/api/v1/settings/operations', { headers })).json()).result as Record<string, unknown>;
    // Left out, the default rate stays as it is and the one name and percentage move it, as they always did.
    const { defaultTaxRateId, defaultTax, ...rest } = current;
    void defaultTaxRateId; void defaultTax;
    const response = await fetch('/api/v1/settings/operations', { method: 'PUT', headers, body: JSON.stringify({ ...rest, taxName: n, taxRatePercent: p, taxInclusive: inc }) });
    return { status: response.status, body: await response.json() };
  }, [name, percent, inclusive] as const);
  expect(result.status, JSON.stringify(result.body).slice(0, 300)).toBe(200);
}

/** WCAG contrast of the words in an element against the colours really behind them (every layer blended). */
export async function contrastOf(page: Page, selector: string): Promise<number> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) throw new Error(`Nothing matches ${sel}`);
    const ctx = document.createElement('canvas').getContext('2d')!;
    const rgba = (c: string): [number, number, number, number] => {
      ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return [d[0]!, d[1]!, d[2]!, d[3]! / 255];
    };
    const layers: [number, number, number, number][] = [];
    for (let e: Element | null = el; e; e = e.parentElement) {
      const c = rgba(getComputedStyle(e).backgroundColor);
      if (c[3] > 0) layers.push(c);
      if (c[3] === 1) break;
    }
    let bg: [number, number, number] = [255, 255, 255];
    for (const l of layers.reverse()) bg = [0, 1, 2].map((i) => l[i]! * l[3] + bg[i]! * (1 - l[3])) as [number, number, number];
    const fg = rgba(getComputedStyle(el).color);
    const text = [0, 1, 2].map((i) => fg[i]! * fg[3] + bg[i]! * (1 - fg[3]));
    const lum = (c: number[]): number => { const f = (v: number): number => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]!) + 0.7152 * f(c[1]!) + 0.0722 * f(c[2]!); };
    const [hi, lo] = [lum(text), lum(bg)].sort((a, b) => b - a) as [number, number];
    return (hi + 0.05) / (lo + 0.05);
  }, selector);
}

/** What the page's own `AuthService` offers the specs below. */
interface ShellAuth { refresh(): Promise<boolean>; reload(): Promise<void> }

/** The page's own `AuthService`, reached through Angular's development-mode debug API behind the application frame (the e2e build is not optimised). */
async function inPage<T>(page: Page, work: 'refresh' | 'reload'): Promise<T> {
  return page.evaluate(async (what) => {
    const ng = (window as unknown as { ng?: { getComponent(el: Element): { auth?: ShellAuth } | null } }).ng;
    const shell = document.querySelector('zp-app-shell');
    const auth = shell && ng ? ng.getComponent(shell)?.auth : undefined;
    if (!auth) throw new Error('The application frame is not on screen, or the debug API is not there.');
    if (what === 'refresh') return auth.refresh();
    try { await auth.reload(); } catch { /* a refused call is what some specs want to see */ }
    return undefined;
  }, work) as Promise<T>;
}

/** The page renews its session now, as its timer does when the access token is nearly out (the answer of the server is returned: true = the session was renewed). */
export async function renewNow(page: Page): Promise<boolean> {
  return inPage<boolean>(page, 'refresh');
}

/** The page re-reads the person's rights now (a call through the interceptor that a refused session turns into a renewal), and says nothing of how it went. */
export async function reloadRightsNow(page: Page): Promise<void> {
  await inPage<undefined>(page, 'reload');
}

/**
 * Brings `count` stock items into the signed-in company through the real file import, the way a company that has grown does (named `<prefix> 001`, `<prefix> 002`, ...; the number
 * is padded so they sort in order). `opening` gives opening stock to the items with those numbers. The page must be on a screen of the application (it holds the sign-in).
 */
export async function importItems(page: Page, count: number, opts: { prefix?: string; opening?: Record<number, string> } = {}): Promise<void> {
  const result = await page.evaluate(async ([total, prefix, opening]) => {
    const auth = await fetch('/api/v1/auth/refresh', { method: 'POST', headers: { 'X-Requested-With': 'ZestPoint' } });
    const token = (await auth.json()).result.accessToken as string;
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const branches = (await (await fetch('/api/v1/branches', { headers })).json()).result as { id: string }[];
    const rows = Array.from({ length: total as number }, (_, i) => ({ name: `${prefix} ${String(i + 1).padStart(3, '0')}`, unit: 'each', openingQuantity: (opening as Record<number, string>)[i + 1] ?? '' }));
    const response = await fetch('/api/v1/inventory/items/import', { method: 'POST', headers, body: JSON.stringify({ branchId: branches[0]!.id, dryRun: false, rows }) });
    return { status: response.status, body: await response.json() };
  }, [count, opts.prefix ?? 'Bulk Item', opts.opening ?? {}] as const);
  expect(result.status, JSON.stringify(result.body).slice(0, 300)).toBe(200);
  expect(result.body.result.imported).toBe(true);
  expect(result.body.result.rows).toBe(count);
}
