import { expect, test } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildJsonLd } from '../src/app/public/seo/json-ld';
import { ALL_SEO_PAGES, INDEXABLE_PAGES, PRIVATE_ROUTE_PATHS, SEO_PAGES } from '../src/app/public/seo/seo-pages';
import { ROBOTS_INDEX, ROBOTS_NOINDEX, SHARE_IMAGE_HEIGHT, SHARE_IMAGE_PATH, SHARE_IMAGE_WIDTH, SeoPage, absoluteUrl } from '../src/app/public/seo/seo.model';
import { SITE } from '../src/app/public/site';
import { PLACEHOLDER_PATTERN, SEO_BUILD_LOG, SEO_DIST, builtExists, builtPages, graphTypes, parsePage, readBuilt, siteUrlSetting } from './public-seo-helpers';

/**
 * The BUILT public site, read the way a crawler reads it (batch W15): the HTML files the prerender wrote, the files the post-build step made (robots.txt, sitemap.xml, 404.html),
 * and the host's rules (vercel.json) applied by scripts/serve-dist.mjs. No script runs in these tests, so what they see is what a search engine or a link preview sees before it
 * runs any JavaScript. The build is made by scripts/seo-e2e-server.mjs (ng build --configuration seo-e2e, API address that cannot be reached).
 */
const HOST = siteUrlSetting();
const pageHtml = (page: SeoPage): string => readFileSync(page.path === '/' ? join(SEO_DIST, 'index.html') : join(SEO_DIST, page.path.slice(1), 'index.html'), 'utf8');
/** The head of a page without its inlined style sheets and comments: the tags and the structured data, which is where a placeholder fact must never be. */
const tagsOnly = (html: string): string => html.slice(0, html.indexOf('</head>')).replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
/** A page's file as the build wrote it: the not-found page is moved to 404.html by the post-build step. */
const fileOf = (page: SeoPage): string => (page.id === 'notFound' ? readBuilt('404.html') : pageHtml(page));

test.describe('The prerendered pages, as a crawler reads them (W15)', () => {
  test('the build prerendered every page that has a record, with no call to the API and no error', () => {
    const log = readFileSync(SEO_BUILD_LOG, 'utf8');
    expect(log, 'the build finished').toMatch(/Application bundle generation complete/);
    expect(log, 'every page of SEO_PAGES was prerendered').toContain(`Prerendered ${ALL_SEO_PAGES.length} static routes.`);
    expect(log, 'a page asked the API for something while it was prerendered').not.toContain('[prerender] blocked API call');
    expect(log).not.toMatch(/\[ERROR\]|NG0\d{3}|RuntimeError/);
    const pages = builtPages().map((p) => p.path);
    expect(pages, 'the files the host serves').toEqual(expect.arrayContaining(ALL_SEO_PAGES.filter((p) => p.id !== 'notFound').map((p) => p.path)));
    expect(pages, 'the not-found page is the host\'s 404.html and is not a page of its own').not.toContain('/not-found');
    expect(builtExists('404.html')).toBe(true);
    expect(builtExists('index.csr.html'), 'the client shell for the private screens').toBe(true);
  });

  test('every public page has its title, description, one canonical on the one site address, one h1, the English language and no alternate-language links', () => {
    for (const page of INDEXABLE_PAGES) {
      const p = parsePage(pageHtml(page));
      const where = page.path;
      expect(p.title, `${where} title`).toBe(page.title);
      expect(p.names['description'], `${where} has exactly one description`).toEqual([page.description]);
      expect(p.canonicals, `${where} has exactly one canonical, its own address on the one setting`).toEqual([absoluteUrl(HOST, page.path)]);
      expect(p.names['robots'], `${where} robots`).toEqual([ROBOTS_INDEX]);
      expect(p.h1.length, `${where} has exactly one <h1> (${JSON.stringify(p.h1)})`).toBe(1);
      expect(p.h1[0].length, `${where} h1 is not empty`).toBeGreaterThan(10);
      expect(p.lang, `${where} language`).toBe('en');
      expect(p.alternates, `${where}: the site is one market in one language, no hreflang`).toEqual([]);
      expect(p.names['keywords']?.length, `${where} keywords tag`).toBe(1);
      expect(p.names['keywords']?.[0].split(',').length, `${where} keywords stay short`).toBeLessThanOrEqual(10);
    }
  });

  test('the headings of every public page go down in order: no level is skipped and nothing is hidden by a missing heading', () => {
    for (const page of INDEXABLE_PAGES) {
      const levels = parsePage(pageHtml(page)).headings.map((h) => h.level);
      expect(levels[0], `${page.path} starts with its h1`).toBe(1);
      for (let i = 1; i < levels.length; i++) expect(levels[i] - levels[i - 1], `${page.path}: heading ${i} jumps from h${levels[i - 1]} to h${levels[i]}`).toBeLessThanOrEqual(1);
    }
  });

  test('every public page is shared with its own title, description, address and picture (Open Graph and Twitter)', () => {
    for (const page of INDEXABLE_PAGES) {
      const p = parsePage(pageHtml(page));
      const og = (k: string): string[] | undefined => p.properties[`og:${k}`];
      const where = page.path;
      expect(og('title'), `${where} og:title`).toEqual([page.title]);
      expect(og('description'), `${where} og:description`).toEqual([page.description]);
      expect(og('url'), `${where} og:url`).toEqual([absoluteUrl(HOST, page.path)]);
      expect(og('type'), `${where} og:type`).toEqual(['website']);
      expect(og('site_name'), `${where} og:site_name`).toEqual(['ZestPoint']);
      expect(og('image'), `${where} og:image`).toEqual([absoluteUrl(HOST, SHARE_IMAGE_PATH)]);
      expect(og('image:width'), `${where} og:image:width`).toEqual([String(SHARE_IMAGE_WIDTH)]);
      expect(og('image:height'), `${where} og:image:height`).toEqual([String(SHARE_IMAGE_HEIGHT)]);
      expect(og('image:alt'), `${where} og:image:alt`).toEqual([page.imageAlt]);
      expect(p.names['twitter:card'], `${where} twitter:card`).toEqual(['summary_large_image']);
      expect(p.names['twitter:title'], `${where} twitter:title`).toEqual([page.title]);
      expect(p.names['twitter:description'], `${where} twitter:description`).toEqual([page.description]);
      expect(p.names['twitter:image'], `${where} twitter:image`).toEqual([absoluteUrl(HOST, SHARE_IMAGE_PATH)]);
    }
  });

  test('the share picture exists in the build and is a 1200 x 630 PNG', () => {
    const file = join(SEO_DIST, SHARE_IMAGE_PATH.slice(1));
    expect(existsSync(file)).toBe(true);
    const png = readFileSync(file);
    expect(png.subarray(0, 8).toString('hex'), 'a PNG').toBe('89504e470d0a1a0a');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([SHARE_IMAGE_WIDTH, SHARE_IMAGE_HEIGHT]);
    expect(png.length, 'small enough for every network that fetches link previews').toBeLessThan(1_000_000);
    expect(existsSync(join(SEO_DIST, 'icons/icon-512.png')), 'the logo the structured data names').toBe(true);
  });

  test('the structured data in the HTML is valid JSON, has the blocks of its record, and states only what is true today', () => {
    for (const page of INDEXABLE_PAGES) {
      const p = parsePage(pageHtml(page));
      const where = page.path;
      if (page.jsonLd.length === 0) { expect(p.jsonLd, where).toEqual([]); continue; }
      expect(p.jsonLd.length, `${where} has one structured-data script`).toBe(1);
      expect(p.jsonLd[0], `${where} is exactly what json-ld.ts builds for the one site address`).toEqual(buildJsonLd(page, HOST));
      expect(graphTypes(p.jsonLd[0]), where).toEqual(page.jsonLd.map((k) => ({ organization: 'Organization', website: 'WebSite', software: 'SoftwareApplication', faq: 'FAQPage', breadcrumb: 'BreadcrumbList' })[k]));
    }
    const home = parsePage(pageHtml(SEO_PAGES.home)).jsonLd[0] as { '@graph': { '@type': string; featureList?: string[]; offers?: unknown; parentOrganization?: { name: string } }[] };
    const software = home['@graph'].find((b) => b['@type'] === 'SoftwareApplication');
    expect(software?.featureList?.length).toBeGreaterThanOrEqual(8);
    expect(software?.offers, 'the prices are the operator's live price book (naira and US dollars, monthly and yearly), so no fixed offer is claimed in structured data').toBeUndefined();
  });

  test('no page puts a placeholder fact (phone, address) in its tags or structured data, and no private screen leaks into a public page\'s head', () => {
    for (const page of ALL_SEO_PAGES) {
      const html = fileOf(page);
      const head = tagsOnly(html);
      expect(head, `${page.path} head`).not.toMatch(PLACEHOLDER_PATTERN);
      expect(head, `${page.path} head`).not.toContain(SITE.phone);
      for (const line of SITE.address.lines.slice(1)) expect(head, `${page.path} head`).not.toContain(line);
      expect(head, `${page.path} head`).not.toMatch(/localhost|api\.invalid|127\.0\.0\.1/);
    }
    for (const page of builtPages()) expect(tagsOnly(page.html), page.path).not.toMatch(PLACEHOLDER_PATTERN);
  });

  test('the home page is rendered with its words in the HTML: a visitor who runs no script still reads what ZestPoint is', () => {
    const p = parsePage(pageHtml(SEO_PAGES.home));
    expect(p.h1[0]).toMatch(/POS/i);
    expect(p.bodyText).toMatch(/restaurants/i);
    expect(p.bodyText).toMatch(/stock/i);
    for (const slug of ['restaurant-pos', 'bar-pos', 'retail-pos', 'multi-branch-pos']) expect(pageHtml(SEO_PAGES.home), `the home page links to /industries/${slug}`).toContain(`href="/industries/${slug}"`);
    for (const path of ['/features', '/pricing', '/faq', '/contact']) expect(pageHtml(SEO_PAGES.home), `the home page links to ${path}`).toContain(`href="${path}"`);
    expect(p.bodyText.split(' ').length, 'the home page is not an empty shell').toBeGreaterThan(300);
  });

  test('the industry pages and the FAQ page are prerendered with their full words', () => {
    for (const page of ALL_SEO_PAGES.filter((x) => x.path.startsWith('/industries/'))) {
      const p = parsePage(pageHtml(page));
      expect(p.bodyText.split(' ').length, `${page.path} words`).toBeGreaterThan(400);
      expect(p.bodyText, `${page.path} says what is not built`).toMatch(/Good to know/i);
    }
    const faq = parsePage(pageHtml(SEO_PAGES.faq));
    expect(faq.headings.filter((h) => h.level === 3).length, 'every question is a heading in the HTML').toBeGreaterThanOrEqual(15);
  });

  test('the client shell is the page of the private screens: noindex, with the home page\'s description, and no canonical', () => {
    const shell = parsePage(readBuilt('index.csr.html'));
    expect(shell.names['robots']).toEqual([ROBOTS_NOINDEX]);
    expect(shell.names['description']).toEqual([SEO_PAGES.home.description]);
    expect(shell.canonicals).toEqual([]);
    expect(shell.jsonLd).toEqual([]);
    expect(shell.h1, 'the shell has no heading of its own: the app draws it').toEqual([]);
    expect(shell.lang).toBe('en');
    expect(readBuilt('index.csr.html')).toMatch(/<noscript>[\s\S]*<a href="\/features">/);
  });

  test('the not-found page is a noindex page with its own heading and links back into the site', () => {
    const p = parsePage(readBuilt('404.html'));
    expect(p.title).toBe(SEO_PAGES.notFound.title);
    expect(p.names['robots']).toEqual([ROBOTS_NOINDEX]);
    expect(p.canonicals).toEqual([]);
    expect(p.h1.length).toBe(1);
    expect(readBuilt('404.html')).toMatch(/href="\/"/);
  });

  test('the service worker takes the client shell, not the prerendered home page, as the application shell', () => {
    const config = JSON.parse(readFileSync(join(SEO_DIST, 'ngsw.json'), 'utf8')) as { index: string };
    expect(config.index).toBe('/index.csr.html');
  });
});

test.describe('robots.txt and sitemap.xml (W15)', () => {
  test('robots.txt opens the public site, keeps crawlers out of the application, and names the sitemap on the one site address', () => {
    const robots = readBuilt('robots.txt');
    const lines = robots.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '' && !l.startsWith('#'));
    expect(lines).toContain('User-agent: *');
    expect(lines).toContain('Allow: /');
    expect(lines).toContain('Disallow: /app/');
    expect(lines).toContain('Disallow: /platform/');
    expect(lines.filter((l) => l.startsWith('Sitemap:')), 'one sitemap line').toEqual([`Sitemap: ${HOST}/sitemap.xml`]);
    expect(lines.filter((l) => /^Disallow:\s*\/?\s*$/i.test(l)), 'no rule closes the whole site').toEqual([]);
    for (const page of INDEXABLE_PAGES) for (const rule of lines.filter((l) => l.startsWith('Disallow:'))) {
      const prefix = rule.replace('Disallow:', '').trim();
      expect(page.path.startsWith(prefix) && prefix !== '', `${rule} would block the public page ${page.path}`).toBe(false);
    }
    // A token link (/r/..., /po/...) is kept out of the index by its noindex tag, which a crawler can only read if robots.txt lets it in.
    for (const priv of PRIVATE_ROUTE_PATHS.filter((x) => x !== 'app' && x !== 'platform')) expect(robots, `/${priv} is not blocked in robots.txt (it says noindex itself)`).not.toContain(`Disallow: /${priv.split('/')[0]}`);
  });

  test('sitemap.xml lists every indexable page once, on the one site address, and nothing else', () => {
    const xml = readBuilt('sitemap.xml');
    expect(xml).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>\s*<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/);
    const locs = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
    expect([...locs].sort()).toEqual(INDEXABLE_PAGES.map((p) => absoluteUrl(HOST, p.path)).sort());
    expect(new Set(locs).size, 'no address twice').toBe(locs.length);
    for (const loc of locs) expect(loc.startsWith(`${HOST}/`), `${loc} is on the one site address`).toBe(true);
    expect(locs.join(' '), 'no private screen, no not-found page, no query string').not.toMatch(/\/(app|platform|login|r|rs|t|po|status|gift-card|forbidden|restricted|upgrade|onboarding|accept-invite|manual-print|not-found)(\/|$)|\?|#/);
    const lastmods = [...xml.matchAll(/<lastmod>([^<]*)<\/lastmod>/g)].map((m) => m[1]);
    expect(lastmods.length).toBe(locs.length);
    for (const d of lastmods) expect(d).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test('every address in the sitemap answers 200 on the host, as HTML, with its own canonical and no noindex', async ({ request }) => {
    const xml = readBuilt('sitemap.xml');
    const locs = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
    expect(locs.length).toBe(INDEXABLE_PAGES.length);
    for (const loc of locs) {
      const path = loc.slice(HOST.length) || '/';
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), `${loc} answers`).toBe(200);
      expect(res.headers()['content-type'], loc).toMatch(/text\/html/);
      const p = parsePage(await res.text());
      expect(p.canonicals, `${loc} names itself`).toEqual([loc]);
      expect(p.names['robots']?.join(), `${loc} may be indexed`).not.toMatch(/noindex/);
    }
  });

  test('robots.txt and sitemap.xml are served with the right content types', async ({ request }) => {
    const robots = await request.get('/robots.txt');
    expect(robots.status()).toBe(200);
    expect(robots.headers()['content-type']).toMatch(/^text\/plain/);
    const sitemap = await request.get('/sitemap.xml');
    expect(sitemap.status()).toBe(200);
    expect(sitemap.headers()['content-type']).toMatch(/^application\/xml/);
  });
});

test.describe('The host: what each address answers (W15)', () => {
  test('a public page is answered with its own prerendered HTML, with or without a trailing slash', async ({ request }) => {
    for (const page of INDEXABLE_PAGES) {
      const res = await request.get(page.path, { maxRedirects: 0 });
      expect(res.status(), page.path).toBe(200);
      const p = parsePage(await res.text());
      expect(p.title, `${page.path} is its own page, not the shell`).toBe(page.title);
      expect(p.h1.length, page.path).toBe(1);
    }
    const slash = await request.get('/features/', { maxRedirects: 0 });
    expect(slash.status()).toBe(200);
    expect(parsePage(await slash.text()).title).toBe(SEO_PAGES.features.title);
  });

  test('a refresh on a private address boots the application: the host answers the client shell with 200', async ({ request }) => {
    const shell = readBuilt('index.csr.html');
    const sample = (priv: string): string => (priv === 'app' ? '/app/dashboard' : priv === 'platform' ? '/platform/login' : `/${priv.replace(/:\w+/g, 'some-key')}`);
    for (const priv of PRIVATE_ROUTE_PATHS) {
      const res = await request.get(sample(priv), { maxRedirects: 0 });
      expect(res.status(), `${sample(priv)} (${priv}) answers`).toBe(200);
      expect(await res.text(), `${sample(priv)} is the client shell`).toBe(shell);
    }
    for (const path of ['/app', '/platform', '/platform/overview', '/platform/forgot', '/platform/reset', '/app/pos/till', '/r/abc123']) expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(200);
  });

  test('an address that is nothing at all is answered 404 with the noindex page, not 200 and not a redirect to the home page', async ({ request }) => {
    for (const path of ['/no-such-page', '/features/nonsense', '/industries/hotel-pos', '/index', '/not-found', '/sitemap', '/faq.html', '/r']) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), `${path} is a real 404`).toBe(404);
      const p = parsePage(await res.text());
      expect(p.title, path).toBe(SEO_PAGES.notFound.title);
      expect(p.names['robots'], path).toEqual([ROBOTS_NOINDEX]);
    }
  });

  test('every address the site links to in its menus and footer exists: no link leads to a 404', async ({ request }) => {
    const hrefs = new Set<string>();
    for (const page of builtPages().filter((p) => p.path !== '/not-found')) {
      for (const m of page.html.matchAll(/<a\b[^>]*\bhref="([^"#?]+)"/g)) if (m[1].startsWith('/')) hrefs.add(m[1]);
    }
    expect(hrefs.size, `the links found: ${[...hrefs].join(' ')}`).toBeGreaterThan(10);
    for (const href of hrefs) {
      const res = await request.get(href, { maxRedirects: 0 });
      expect(res.status(), `${href} is linked from a public page`).toBe(200);
    }
  });
});
