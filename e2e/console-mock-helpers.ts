import { Page, expect } from '@playwright/test';

/**
 * What the mocked-API console specs share (`playwright.console-mock.config.ts`, specs named `platform-*-mock.spec.ts`; see e2e/spec-stacks.ts). The website runs for real; every `/api` call it makes is
 * answered here, by the spec. A call the spec did not make an answer for is answered with a 404 AND listed in `unexpected`, so a spec can say "nothing else was asked", and nothing ever reaches a real
 * server (the stack starts none). Nothing here is a real credential: the tokens, codes and addresses in these specs are made up.
 */
export const MOCK_WEB_PORT = 4395;

export interface Call { method: string; path: string; query: Record<string, string>; body: any; headers: Record<string, string> }
export interface Reply { status?: number; body?: unknown; raw?: string; contentType?: string; delayMs?: number; abort?: boolean }
export type Handler = Reply | ((call: Call) => Reply | Promise<Reply>);

/** One of the operator's own second steps as `GET security` lists it: an authenticator app unless a spec says otherwise. */
export function factor(over: Record<string, unknown> = {}): Record<string, unknown> {
  return { id: 'f1', kind: 'totp', label: 'Mock phone', createdAtUtc: new Date().toISOString(), lastUsedAtUtc: null, effective: true, ...over };
}

/** The e-mailed code as a second step of the operator. */
export const emailFactor = (over: Record<string, unknown> = {}): Record<string, unknown> => factor({ id: 'f2', kind: 'email', label: 'E-mailed code', ...over });

/** What `GET /api/v1/platform/security` answers for a signed-in operator (a Strict server, one authenticator app); a spec changes what it needs. */
export function securityDto(over: Record<string, unknown> = {}): Record<string, unknown> {
  const now = new Date().toISOString();
  return {
    factors: [factor()],
    recoveryCodesLeft: 10,
    sessions: [{ id: 's1', ipAddress: '127.0.0.1', userAgent: 'Mozilla/5.0 (Windows NT 10.0) Edg/120.0', amr: 'pwd,otp', signedInAtUtc: now, lastSeenAtUtc: now, current: true }],
    passwordChangedAtUtc: now,
    mustChangePassword: false,
    mode: 'strict',
    stepUpUntilUtc: null,
    offeredKinds: { totp: true, passkey: false, email: true },
    emailDelivers: true,
    emailOffer: { offered: true, emailHint: 'o***@m***.invalid' },
    allowList: { mode: 'off', entries: 0 },
    ...over
  };
}

/** The server's envelope for a call that worked. */
export const ok = (result: unknown = {}, message: string | null = null): Reply => ({ status: 200, body: { result, message, code: null, errors: null, successful: true } });

/** The server's envelope for a refusal: the status, the plain words, a stable code and, for a field, its message. */
export const refuse = (status: number, message: string, code: string | null = null, errors: Record<string, string[]> | null = null): Reply =>
  ({ status, body: { result: null, message, code, errors, successful: false } });

/** An answer that is not the server's envelope at all (the rate limiter's 429 has no body). */
export const bare = (status: number): Reply => ({ status, raw: '', contentType: 'text/plain' });

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** A signed-in operator as `auth/refresh` and the last step of the sign-in answer. */
export function session(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: '11111111-1111-1111-1111-111111111111',
    accessToken: 'mock-access-token',
    accessTokenExpiresAtUtc: new Date(Date.now() + 15 * 60_000).toISOString(),
    displayName: 'Mock Operator',
    email: 'operator@mock.invalid',
    role: 'Admin',
    permissions: ['platform.operators.manage', 'platform.audit.view', 'platform.email.view', 'platform.tickets.view', 'platform.crm.view', 'platform.users.view'],
    ...over
  };
}

/** The answers of one spec, keyed `METHOD /path` (no query). */
export class ApiMock {
  readonly calls: Call[] = [];
  readonly unexpected: string[] = [];
  private readonly handlers = new Map<string, Handler>();

  /** The website asks the companies' sign-in whether a session can be restored on every page it opens; nobody is signed in to a company here. */
  constructor() { this.on('POST /api/v1/auth/refresh', refuse(401, 'Sign in to continue.', 'unauthorized')); }

  on(key: string, handler: Handler): this { this.handlers.set(key, handler); return this; }

  /** The calls made to one route, in order. */
  to(key: string): Call[] { return this.calls.filter((c) => `${c.method} ${c.path}` === key); }

  async install(page: Page): Promise<void> {
    await page.route('**/api/**', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      let body: any = null;
      const text = request.postData();
      if (text) { try { body = JSON.parse(text); } catch { body = text; } }
      const call: Call = { method: request.method(), path: url.pathname, query: Object.fromEntries(url.searchParams.entries()), body, headers: request.headers() };
      this.calls.push(call);
      const handler = this.handlers.get(`${call.method} ${call.path}`);
      if (!handler) {
        this.unexpected.push(`${call.method} ${call.path}`);
        await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ result: null, message: 'No answer was made for this call.', code: 'notfound', errors: null, successful: false }) });
        return;
      }
      const reply = typeof handler === 'function' ? await handler(call) : handler;
      if (reply.delayMs) await sleep(reply.delayMs);
      if (reply.abort) { await route.abort('failed'); return; }
      await route.fulfill({
        status: reply.status ?? 200,
        contentType: reply.contentType ?? 'application/json',
        body: reply.raw !== undefined ? reply.raw : JSON.stringify(reply.body ?? {})
      });
    });
  }
}

/**
 * Looks for secrets (a token, a code, a password, an address) everywhere a page could keep one: web storage, cookies, the text and every field of the page, the address, and what the page wrote to
 * the console. Returns where each was found (an empty list when nowhere). Call `watchConsole` before the page loads.
 */
export function watchConsole(page: Page): string[] {
  const lines: string[] = [];
  page.on('console', (m) => lines.push(m.text()));
  page.on('pageerror', (e) => lines.push(String(e)));
  return lines;
}

export async function whereIs(page: Page, secrets: readonly string[], consoleLines: readonly string[] = []): Promise<string[]> {
  const found = await page.evaluate((needles) => {
    const places: string[] = [];
    const scan = (where: string, text: string) => { for (const n of needles) if (text.includes(n)) places.push(`${where}: ${n.slice(0, 6)}...`); };
    scan('address', location.href);
    scan('localStorage', JSON.stringify({ ...localStorage }));
    scan('sessionStorage', JSON.stringify({ ...sessionStorage }));
    scan('cookies', document.cookie);
    scan('page text', document.body.innerText);
    scan('page html', document.documentElement.outerHTML);
    scan('fields', Array.from(document.querySelectorAll('input,textarea')).map((i) => (i as HTMLInputElement).value).join('\n'));
    scan('history state', JSON.stringify(history.state ?? null));
    return places;
  }, [...secrets]);
  for (const line of consoleLines) for (const n of secrets) if (line.includes(n)) found.push(`console: ${n.slice(0, 6)}...`);
  return found;
}

/** No horizontal scrolling at the width of a phone (390 px): nothing is wider than the screen. */
export async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(wide, 'the page scrolls sideways at the width of a phone').toBeLessThanOrEqual(1);
}
