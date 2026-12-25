import { Page, expect, test } from '@playwright/test';
import { FAQ_ENTRIES } from '../src/app/public/seo/faq.data';
import { buildJsonLd } from '../src/app/public/seo/json-ld';
import { INDEXABLE_PAGES, SEO_PAGES } from '../src/app/public/seo/seo-pages';
import { ROBOTS_INDEX, ROBOTS_NOINDEX, SeoPage, absoluteUrl } from '../src/app/public/seo/seo.model';
import { SEO_BASE, siteUrlSetting } from './public-seo-helpers';

/**
 * The public site in a real browser, on the BUILT, prerendered output (batch W15; see public-seo-build.spec.ts for what the build is and how it is served). It checks what the build
 * checks cannot: that the application takes over from the prerendered HTML without an error, that the search-engine tags follow the visitor from page to page without piling up,
 * that every private screen says noindex (also when the visitor arrives from a public page), and what a visitor sees at an address that does not exist.
 * No API exists on this stack: the address the build was given (http://api.invalid) answers 401 to everything, and nothing else outside the page's own server is reached.
 */
const HOST = siteUrlSetting();

interface Watched { problems: string[]; external: string[] }

// The service worker is left out of these specs (it has its own checks in public-seo-build.spec.ts and installable.spec.ts): its answers to blocked outside requests would be noise.
test.use({ serviceWorkers: 'block' });

/** Collects every console error, page error and hydration warning, and answers every request that leaves the page's own server (the API address, web fonts). */
async function watch(page: Page, notFoundPaths: string[] = []): Promise<Watched> {
  const seen: Watched = { problems: [], external: [] };
  page.on('console', (m) => {
    const text = m.text();
    // This stack has no API: the address the build was given answers 401 to everything, and the browser logs each 401 (the call every page makes, "am I signed in?", and the registration page's list of business types).
    const apiAnswered401 = m.type() === 'error' && /status of 401/.test(text) && m.location().url.includes('api.invalid');
    // the page asked for at an address that does not exist is itself answered 404, and the browser logs that
    const documentNotFound = m.type() === 'error' && /status of 404/.test(text) && notFoundPaths.includes(new URL(m.location().url || 'http://x/').pathname);
    // the web fonts are answered with nothing here (no network outside the page's own server)
    const fontNoise = /Failed to decode downloaded font/.test(text);
    const workerBlocked = /Service Worker registration blocked by Playwright/.test(text); // the test's own choice (test.use above)
    if ((m.type() === 'error' || m.type() === 'warning' || /NG0\d{3}|hydrat/i.test(text)) && !apiAnswered401 && !documentNotFound && !fontNoise && !workerBlocked) seen.problems.push(`${m.type()}: ${text}`);
  });
  page.on('pageerror', (e) => seen.problems.push(`pageerror: ${e.message}`));
  await page.route((url) => url.hostname !== 'localhost', async (route) => {
    const url = new URL(route.request().url());
    seen.external.push(url.hostname);
    if (url.hostname === 'api.invalid') return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ success: false, error: { code: 'unauthorized', message: 'No session.' } }) });
    if (/\.css|css2/.test(url.pathname + url.search)) return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
    return route.fulfill({ status: 200, contentType: 'text/plain', body: '' });
  });
  return seen;
}

interface HeadState {
  title: string;
  descriptions: string[];
  robots: string[];
  canonicals: string[];
  ogUrl: string[];
  ogTitle: string[];
  keywordsTags: number;
  jsonLd: unknown[];
}

const head = (page: Page): Promise<HeadState> => page.evaluate(() => {
  const metas = (sel: string): string[] => Array.from(document.head.querySelectorAll(sel)).map((m) => m.getAttribute('content') ?? '');
  return {
    title: document.title,
    descriptions: metas('meta[name="description"]'),
    robots: metas('meta[name="robots"]'),
    canonicals: Array.from(document.head.querySelectorAll('link[rel="canonical"]')).map((l) => l.getAttribute('href') ?? ''),
    ogUrl: metas('meta[property="og:url"]'),
    ogTitle: metas('meta[property="og:title"]'),
    keywordsTags: document.head.querySelectorAll('meta[name="keywords"]').length,
    jsonLd: Array.from(document.head.querySelectorAll('script[type="application/ld+json"]')).map((s) => JSON.parse(s.textContent ?? 'null') as unknown)
  };
});

/** The tags of a public page, exactly one of each. */
async function expectPublicHead(page: Page, record: SeoPage): Promise<void> {
  await expect.poll(async () => (await head(page)).title, { message: `title of ${record.path}` }).toBe(record.title);
  const h = await head(page);
  const where = record.path;
  expect(h.descriptions, `${where} description`).toEqual([record.description]);
  expect(h.robots, `${where} robots`).toEqual([ROBOTS_INDEX]);
  expect(h.canonicals, `${where} has ONE canonical, its own`).toEqual([absoluteUrl(HOST, record.path)]);
  expect(h.ogUrl, `${where} og:url`).toEqual([absoluteUrl(HOST, record.path)]);
  expect(h.ogTitle, `${where} og:title`).toEqual([record.title]);
  expect(h.keywordsTags, `${where} keywords tag`).toBe(1);
  const expected = buildJsonLd(record, HOST);
  expect(h.jsonLd, `${where} has its own structured data once, not the one of the page before`).toEqual(expected ? [expected] : []);
}

/** A page kept out of search engines: noindex, no canonical, no structured data. A private screen also carries none of the tags of a public page (the not-found page has its own title and description). */
async function expectPrivateHead(page: Page, where: string, publicTagsGone = true): Promise<void> {
  await expect.poll(async () => (await head(page)).robots, { message: `robots of ${where}` }).toEqual([ROBOTS_NOINDEX]);
  const h = await head(page);
  expect(h.canonicals, `${where} has no canonical`).toEqual([]);
  expect(h.jsonLd, `${where} has no structured data`).toEqual([]);
  if (!publicTagsGone) return;
  expect(h.ogTitle, `${where} has no og:title`).toEqual([]);
  expect(h.ogUrl, `${where} has no og:url`).toEqual([]);
  expect(h.descriptions, `${where} has no public description`).toEqual([]);
}

test.describe('Public pages without any script (W15)', () => {
  test.use({ javaScriptEnabled: false });

  test('a crawler that runs no script reads every public page: title, one h1, canonical, the navigation links and the structured data', async ({ page }) => {
    for (const record of INDEXABLE_PAGES) {
      const res = await page.goto(record.path);
      expect(res?.status(), record.path).toBe(200);
      await expect(page, record.path).toHaveTitle(record.title);
      await expect(page.locator('h1'), `${record.path} has one visible h1`).toHaveCount(1);
      await expect(page.locator('h1').first()).toBeVisible();
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', absoluteUrl(HOST, record.path));
      if (record.path !== '/register') {
        for (const href of ['/features', '/pricing', '/faq', '/contact', '/industries/restaurant-pos']) {
          expect(await page.locator(`header a[href="${href}"], header [id="industries-menu"] a[href="${href}"]`).count(), `${record.path} links to ${href} from its header`).toBeGreaterThan(0);
        }
      }
      expect(await page.locator('script[type="application/ld+json"]').count(), `${record.path} structured data`).toBe(record.jsonLd.length > 0 ? 1 : 0);
    }
  });

  test('the FAQ page shows every question and every answer in full, the same words as its structured data', async ({ page }) => {
    await page.goto('/faq');
    const shown = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
    for (const e of FAQ_ENTRIES) {
      expect(shown, `question ${e.id}`).toContain(e.question);
      expect(shown, `answer ${e.id}`).toContain(e.answer.replace(/\s+/g, ' '));
    }
    const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').first().textContent()) ?? 'null') as { '@graph': { '@type': string; mainEntity?: { name: string; acceptedAnswer: { text: string } }[] }[] };
    const faq = ld['@graph'].find((b) => b['@type'] === 'FAQPage');
    expect(faq?.mainEntity?.length).toBe(FAQ_ENTRIES.length);
    for (const q of faq!.mainEntity!) {
      expect(shown, 'a question in the structured data is on the page').toContain(q.name);
      expect(shown, 'an answer in the structured data is on the page, word for word').toContain(q.acceptedAnswer.text.replace(/\s+/g, ' '));
    }
  });
});

test.describe('The application takes over from the prerendered page (W15)', () => {
  test('every public page starts the application with no console error, no hydration warning and no second copy of its content', async ({ page }) => {
    const seen = await watch(page);
    for (const record of INDEXABLE_PAGES) {
      await page.goto(record.path);
      await page.waitForLoadState('networkidle');
      await expectPublicHead(page, record);
      await expect(page.locator('h1'), `${record.path} still has one h1 after the application started`).toHaveCount(1);
      if (record.path !== '/register') {
        await expect(page.locator('main'), `${record.path} has one main area`).toHaveCount(1);
        const menu = page.getByTestId('industries-button').first();
        if (await menu.isVisible()) { await menu.click(); await expect(page.getByRole('link', { name: 'Bars and lounges' }).first()).toBeVisible(); await page.keyboard.press('Escape'); }
      }
    }
    expect(seen.problems, 'what the browser reported while the public pages started').toEqual([]);
    expect(seen.external.filter((h) => h === 'zestpoint.runasp.net'), 'no test may reach the live server').toEqual([]);
  });

  test('the registration page is drawn afresh in the browser and asks for its business types there, not at build time', async ({ page }) => {
    await watch(page);
    const asked: string[] = [];
    page.on('request', (r) => { if (r.url().includes('enterprise-types')) asked.push(r.url()); });
    await page.goto('/register');
    await page.waitForLoadState('networkidle');
    expect(asked.length, 'the browser asks the API for the types').toBeGreaterThan(0);
  });
});

test.describe('The prerendered forms still work (W15)', () => {
  test('the demo request form, prerendered into the page, is filled in and sent after the application takes over, and the visitor is thanked only when the server answered', async ({ page }) => {
    const seen = await watch(page);
    let sent = 0;
    await page.route('**/api/v1/public/contact', async (route) => { sent++; await route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }); });
    await page.goto('/contact');
    await page.waitForLoadState('networkidle');
    await page.locator('#f-name').fill('Ada Obi');
    await page.locator('#f-businessName').fill('Blue Heron');
    await page.locator('#f-venueType').selectOption('Nightclub');
    await page.locator('#f-staffCount').selectOption('11-25');
    await page.locator('#f-email').fill('ada@example.com');
    await page.locator('#f-phone').fill('+2348012345678');
    await page.locator('#f-message').fill('We would like a demo of the POS and inventory next week.');
    await page.getByRole('button', { name: /request|send|book|submit/i }).first().click();
    await expect(page.getByText('Thanks! Our team will reach out')).toBeVisible();
    expect(sent).toBe(1);
    expect(seen.problems).toEqual([]);
  });
});

test.describe('The search-engine tags follow the visitor (W15)', () => {
  test('moving from page to page with the menu keeps one canonical, one description and one set of structured data, each the page\'s own', async ({ page }) => {
    const seen = await watch(page);
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expectPublicHead(page, SEO_PAGES.home);

    for (const [name, record] of [['Features', SEO_PAGES.features], ['FAQ', SEO_PAGES.faq], ['Contact', SEO_PAGES.contact], ['Pricing', SEO_PAGES.pricing]] as const) {
      await page.locator('header').getByRole('link', { name, exact: true }).first().click();
      await expect(page).toHaveURL(`${SEO_BASE}${record.path}`);
      await expectPublicHead(page, record);
      await expect(page.locator('h1')).toHaveCount(1);
    }
    await page.locator('footer a[href="/industries/bar-pos"]').first().click();
    await expect(page).toHaveURL(`${SEO_BASE}/industries/bar-pos`);
    await expectPublicHead(page, SEO_PAGES.barPos);
    await page.locator('footer a[href="/industries/retail-pos"]').first().click();
    await expectPublicHead(page, SEO_PAGES.retailPos);
    await page.goBack();
    await expectPublicHead(page, SEO_PAGES.barPos);
    await page.locator('header a[href="/"]').first().click();
    await expectPublicHead(page, SEO_PAGES.home);
    expect(seen.problems).toEqual([]);
  });

  test('leaving a public page for a private screen by a link turns the page to noindex and removes every public tag', async ({ page }) => {
    await watch(page);
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expectPublicHead(page, SEO_PAGES.home);
    await page.locator('header').getByRole('link', { name: 'Login', exact: true }).first().click();
    await expect(page).toHaveURL(`${SEO_BASE}/login`);
    await expectPrivateHead(page, '/login (from the home page)');

    await page.goto('/register');
    await page.waitForLoadState('networkidle');
    await expectPublicHead(page, SEO_PAGES.register);
    await page.getByRole('link', { name: 'Sign in' }).first().click();
    await expect(page).toHaveURL(`${SEO_BASE}/login`);
    await expectPrivateHead(page, '/login (from the registration page)');
    await page.goBack();
    await expectPublicHead(page, SEO_PAGES.register);
  });

  test('every private address says noindex, nofollow and carries no public tag, whether it is opened directly or through the host\'s rewrite', async ({ page }) => {
    await watch(page);
    const addresses = ['/login', '/accept-invite', '/onboarding', '/forbidden', '/restricted', '/upgrade', '/status', '/gift-card', '/manual-print', '/r/some-key', '/rs/some-key', '/t/some-key', '/po/some-key', '/app/dashboard', '/platform/login', '/platform/forgot', '/platform/reset'];
    for (const path of addresses) {
      const res = await page.goto(path);
      expect(res?.status(), `${path} is answered by the client shell`).toBe(200);
      await page.waitForLoadState('networkidle');
      await expectPrivateHead(page, path);
    }
    await page.goto('/app/dashboard');
    await expect(page, 'a refresh on a private address boots the application, which asks the visitor to sign in').toHaveURL(`${SEO_BASE}/login?returnUrl=%2Fapp%2Fdashboard`);
    await expect(page.getByTestId('login-title')).toBeVisible();
  });
});

test.describe('An address that does not exist (W15)', () => {
  test('the host answers 404 with a page that says so, noindex, and the visitor stays on it with a way back into the site', async ({ page }) => {
    const seen = await watch(page, ['/this-page-does-not-exist']);
    const res = await page.goto('/this-page-does-not-exist');
    expect(res?.status()).toBe(404);
    await page.waitForLoadState('networkidle');
    await expect(page, 'the application does not move the visitor to the home page').toHaveURL(`${SEO_BASE}/this-page-does-not-exist`);
    await expect(page.locator('h1')).toHaveText('This page does not exist');
    await expect(page).toHaveTitle(SEO_PAGES.notFound.title);
    await expectPrivateHead(page, '/this-page-does-not-exist', false);
    expect(seen.problems).toEqual([]);
    await page.locator('main').getByRole('link', { name: 'Pricing', exact: true }).click();
    await expect(page).toHaveURL(`${SEO_BASE}/pricing`);
    await expectPublicHead(page, SEO_PAGES.pricing);
  });
});
