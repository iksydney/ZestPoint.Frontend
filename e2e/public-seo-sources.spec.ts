import { expect, test } from '@playwright/test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { FAQ_ENTRIES, FAQ_GROUPS } from '../src/app/public/seo/faq.data';
import { INDUSTRIES, industryPlainText } from '../src/app/public/seo/industries.data';
import { buildJsonLd, jsonLdTypes } from '../src/app/public/seo/json-ld';
import { ALL_SEO_PAGES, INDEXABLE_PAGES, INDUSTRY_SLUGS, PRIVATE_ROUTE_PATHS, SEO_PAGES } from '../src/app/public/seo/seo-pages';
import { ROBOTS_INDEX, ROBOTS_NOINDEX, SeoPage, absoluteUrl } from '../src/app/public/seo/seo.model';
import { SITE } from '../src/app/public/site';
import { PLACEHOLDER_PATTERN, ROOT, flat, siteUrlSetting } from './public-seo-helpers';

/**
 * The words, the structured data and the route lists behind the public site's search-engine records (batch W15). These read the plain TypeScript modules in
 * src/app/public/seo and the route files: no browser, no server, no build. The built pages are checked in public-seo-build.spec.ts and public-seo-browser.spec.ts.
 * They are on the stack of playwright.seo.config.ts with those two (a spec belongs to exactly one configuration, FND-314).
 */
const HOST = 'https://seo-test.example';

/** The kinds of business ZestPoint is NOT: any of these words in a title, a description or a keyword would claim something that is not built (Hard stop 9). */
const NOT_BUILT = /\b(hotel|hotels|PMS|room charging|room posting|multi-currency|multi currency|promotion engine|promotions engine|price look-?up|scales?|online ordering|accounting software|offline-first|works fully offline|certified|iOS|iPhone|App Store|aggregateRating|reviews?|awards?|best|#1|number one|leading|trusted by|top[- ]rated)\b/i;
/** The things ZestPoint does not do, as words that cannot be read another way ("scale" and "review" are also ordinary verbs, so they are left to the record guard above). */
const NOT_BUILT_THINGS = /\b(hotel|hotels|PMS|room charging|room posting|multi-currency|multi currency|promotions? engine|price look-?up|weighing scales?|online ordering|accounting software|offline-first|works fully offline|certified|iOS|iPhone|App Store)\b/i;
const SOCIAL_PROOF = /\b(award[- ]winning|best[- ]in[- ]class|world[- ]class|trusted by|rated \d|five[- ]star|\d[\d,]*\+? (customers|businesses|restaurants|venues|users|companies|shops|bars))\b/i;
/** The market is worldwide and in English: no country in a title, a description, a keyword or a heading. */
const COUNTRIES = /\b(Nigeria|Nigerian|Lagos|Abuja|Ghana|Kenya|Uganda|Tanzania|South Africa|Africa|African|UK|United Kingdom|Britain|USA|United States|America|India|Canada|Australia|UAE|Dubai|Europe|Asia)\b/i;

const text = (p: SeoPage): string => [p.title, p.description, ...p.keywords, p.imageAlt].join(' | ');

test.describe('Page records: titles, descriptions and keywords (W15)', () => {
  test('every title is 60 characters or fewer, every description 120 to 160, and none is repeated', () => {
    for (const p of ALL_SEO_PAGES) {
      expect(p.title.length, `${p.id} title "${p.title}"`).toBeLessThanOrEqual(60);
      expect(p.title.length, `${p.id} title`).toBeGreaterThan(10);
      expect(p.description.length, `${p.id} description "${p.description}"`).toBeGreaterThanOrEqual(120);
      expect(p.description.length, `${p.id} description "${p.description}"`).toBeLessThanOrEqual(160);
    }
    const titles = ALL_SEO_PAGES.map((p) => p.title);
    const descriptions = ALL_SEO_PAGES.map((p) => p.description);
    expect(new Set(titles).size, 'two pages share a title').toBe(titles.length);
    expect(new Set(descriptions).size, 'two pages share a description').toBe(descriptions.length);
    expect(ALL_SEO_PAGES.map((p) => p.path).length).toBe(new Set(ALL_SEO_PAGES.map((p) => p.path)).size);
  });

  test('the keywords stay short (10 or fewer a page, none repeated) and no word claims something that is not built', () => {
    for (const p of ALL_SEO_PAGES) {
      expect(p.keywords.length, `${p.id} keywords`).toBeLessThanOrEqual(10);
      expect(new Set(p.keywords.map((k) => k.toLowerCase())).size, `${p.id} repeats a keyword`).toBe(p.keywords.length);
      expect(text(p), `${p.id} names something that ZestPoint does not do (or a claim nobody can check)`).not.toMatch(NOT_BUILT);
      expect(text(p), `${p.id}: social proof is not claimed`).not.toMatch(SOCIAL_PROOF);
    }
  });

  test('the market is worldwide: no country appears in a title, a description, a keyword or a heading of the public pages', () => {
    for (const p of ALL_SEO_PAGES) expect(text(p), `${p.id}`).not.toMatch(COUNTRIES);
    for (const i of INDUSTRIES) {
      expect([i.menuLabel, i.eyebrow, i.h1, i.summary, i.lede, i.ctaHeading, ...i.sections.map((s) => s.heading)].join(' | '), `industry ${i.slug}`).not.toMatch(COUNTRIES);
    }
    for (const g of FAQ_GROUPS) expect([g.title, ...g.entries.map((e) => e.question)].join(' | '), `faq group ${g.id}`).not.toMatch(COUNTRIES);
  });

  test('the private pages are not in the list of pages a search engine may index, and the not-found page says noindex', () => {
    expect(SEO_PAGES.notFound.indexable).toBe(false);
    expect(INDEXABLE_PAGES.map((p) => p.id)).not.toContain('notFound');
    expect(ROBOTS_NOINDEX).toBe('noindex, nofollow');
    expect(ROBOTS_INDEX).toMatch(/^index, follow/);
    for (const path of PRIVATE_ROUTE_PATHS) expect(ALL_SEO_PAGES.map((p) => p.path), `${path} is private and has a record`).not.toContain(`/${path}`);
  });
});

test.describe('Industry pages and FAQ words (W15)', () => {
  test('each of the four industry pages has at least 300 words of its own, a "Good to know" list and links to the other pages', () => {
    expect(INDUSTRY_SLUGS).toEqual(['restaurant-pos', 'bar-pos', 'retail-pos', 'multi-branch-pos']);
    for (const i of INDUSTRIES) {
      const words = industryPlainText(i).split(/\s+/).filter((w) => w !== '').length;
      expect(words, `${i.slug} has ${words} words`).toBeGreaterThanOrEqual(300);
      expect(i.goodToKnow.length, `${i.slug} says what is not built`).toBeGreaterThanOrEqual(2);
      expect(i.related.map((r) => r.path), `${i.slug} links`).toEqual(expect.arrayContaining(['/features', '/pricing', '/faq']));
      expect(industryPlainText(i), `${i.slug}: social proof is not claimed`).not.toMatch(SOCIAL_PROOF);
      expect(SEO_PAGES[({ 'restaurant-pos': 'restaurantPos', 'bar-pos': 'barPos', 'retail-pos': 'retailPos', 'multi-branch-pos': 'multiBranchPos' } as const)[i.slug as 'bar-pos']].path).toBe(`/industries/${i.slug}`);
    }
  });

  test('the FAQ is a real list: unique anchors, plain-text answers, and the honest answers are there', () => {
    expect(FAQ_ENTRIES.length).toBeGreaterThanOrEqual(15);
    expect(new Set(FAQ_ENTRIES.map((e) => e.id)).size).toBe(FAQ_ENTRIES.length);
    expect(new Set(FAQ_ENTRIES.map((e) => e.question)).size).toBe(FAQ_ENTRIES.length);
    for (const e of FAQ_ENTRIES) {
      expect(e.question.trim().endsWith('?'), `${e.id} question`).toBe(true);
      expect(e.answer.length, `${e.id} answer`).toBeGreaterThan(40);
      expect(e.answer, `${e.id} answer is plain text`).not.toMatch(/<[^>]+>/);
      expect(e.answer, `${e.id}: social proof is not claimed`).not.toMatch(SOCIAL_PROOF);
    }
    const all = FAQ_ENTRIES.map((e) => e.answer).join(' ');
    expect(all, 'card payments are said to be recorded, not charged').toMatch(/record/i);
    expect(all, 'the phone app is said to be Android only').toMatch(/Android/);
    expect(all, 'what is not built is said').toMatch(/not (yet )?(built|do|support)|does not|do not/i);
  });
});

/** Every sentence of the public words that names something ZestPoint does not do must say that it is not done: a refused word is never used as a claim. */
const sentences = (text: string): string[] => text.split(/(?<=[.!?])\s+/);
const NEGATION = /\b(no|not|never|cannot|can't|without|yet|nor|only)\b/i;

test.describe('What the public words say about what is not built (W15)', () => {
  test('a word for something ZestPoint does not do (iPhone app, hotel room charging, price look-up...) appears in the FAQ and the industry pages only in a sentence that says it is not done', () => {
    // each answer, paragraph, list point and heading is a unit of its own (the points of a list carry no full stop)
    const texts = [
      ...FAQ_ENTRIES.map((e) => ({ where: `faq ${e.id}`, text: e.answer })),
      ...INDUSTRIES.flatMap((i) => [i.h1, i.lede, i.summary, ...i.sections.flatMap((s) => [s.heading, ...s.paragraphs, ...(s.points ?? [])]), ...i.goodToKnow].map((text) => ({ where: `industry ${i.slug}`, text })))
    ];
    let mentions = 0;
    for (const { where, text } of texts) {
      for (const s of sentences(text)) {
        if (!NOT_BUILT_THINGS.test(s)) continue;
        mentions++;
        expect(s, `${where}: "${s}" names something that is not built without saying it is not built`).toMatch(NEGATION);
      }
    }
    expect(mentions, 'the honest sentences exist').toBeGreaterThan(0);
  });
});

test.describe('Structured data (W15)', () => {
  test('every page carries the blocks its record names, on the host it is given, and nothing else', () => {
    for (const p of ALL_SEO_PAGES) {
      const doc = buildJsonLd(p, HOST) as { '@graph': { '@type': string; url?: string; '@id'?: string }[] } | null;
      if (p.jsonLd.length === 0) { expect(doc, `${p.id} has no block`).toBeNull(); continue; }
      expect(doc, p.id).not.toBeNull();
      expect(doc!['@graph'].map((b) => b['@type']), p.id).toEqual([...jsonLdTypes(p)]);
      for (const url of flat(doc).match(/https?:\/\/[^"]+/g) ?? []) {
        expect(url.startsWith(HOST) || url === 'https://schema.org', `${p.id}: ${url} is on the one site address`).toBe(true);
      }
    }
    expect(jsonLdTypes(SEO_PAGES.home)).toEqual(['Organization', 'WebSite', 'SoftwareApplication']);
    expect(jsonLdTypes(SEO_PAGES.faq)).toEqual(['FAQPage', 'BreadcrumbList']);
  });

  test('the structured data never carries a placeholder fact, a rating, a review, a price or a phone number', () => {
    for (const p of ALL_SEO_PAGES) {
      const doc = flat(buildJsonLd(p, HOST));
      const where = `${p.id} structured data`;
      expect(doc, where).not.toMatch(PLACEHOLDER_PATTERN);
      expect(doc, where).not.toContain(SITE.phone);
      for (const line of SITE.address.lines.slice(1)) expect(doc, where).not.toContain(line);
      expect(doc, where).not.toMatch(/aggregateRating|"review"|"offers"|"price"|"telephone"|"address"|"sameAs"|ratingValue|reviewCount/);
      // The FAQ names what ZestPoint does NOT do (no iPhone app, no hotel room charging...): its sentences are checked on their own, below.
      if (p.id !== 'faq') expect(doc, `${where} claims something that is not built`).not.toMatch(NOT_BUILT);
    }
    for (const p of ALL_SEO_PAGES) expect(text(p), `${p.id} record`).not.toMatch(PLACEHOLDER_PATTERN);
  });

  test('the FAQPage block is built from the same list as the visible FAQ, word for word', () => {
    const doc = buildJsonLd(SEO_PAGES.faq, HOST) as { '@graph': { '@type': string; mainEntity?: { name: string; acceptedAnswer: { text: string } }[] }[] };
    const block = doc['@graph'].find((b) => b['@type'] === 'FAQPage');
    expect(block?.mainEntity?.map((q) => [q.name, q.acceptedAnswer.text])).toEqual(FAQ_ENTRIES.map((e) => [e.question, e.answer]));
    // The page draws its words from FAQ_GROUPS (src/app/public/pages/faq.page.ts), and FAQ_ENTRIES is those groups flattened.
    expect(FAQ_GROUPS.flatMap((g) => g.entries)).toEqual([...FAQ_ENTRIES]);
    const page = readFileSync(join(ROOT, 'src/app/public/pages/faq.page.ts'), 'utf8');
    expect(page).toContain('FAQ_GROUPS');
    expect(page).toContain('{{ e.question }}');
    expect(page).toContain('{{ e.answer }}');
  });

  test('the breadcrumb of a page ends at the page itself, and the home page has none', () => {
    for (const p of ALL_SEO_PAGES.filter((x) => x.jsonLd.includes('breadcrumb'))) {
      expect(p.breadcrumb.at(-1)?.path, p.id).toBe(p.path);
      const list = (buildJsonLd(p, HOST) as { '@graph': { '@type': string; itemListElement?: { position: number; item: string }[] }[] })['@graph'].find((b) => b['@type'] === 'BreadcrumbList');
      expect(list?.itemListElement?.[0].item).toBe(`${HOST}/`);
      expect(list?.itemListElement?.at(-1)?.item).toBe(absoluteUrl(HOST, p.path));
      expect(list?.itemListElement?.map((s) => s.position)).toEqual(list!.itemListElement!.map((_, i) => i + 1));
    }
    expect(SEO_PAGES.home.breadcrumb).toEqual([]);
    expect(SEO_PAGES.home.jsonLd).not.toContain('breadcrumb');
  });
});

/** The top-level `path:` entries of the routes array in app.routes.ts, found by walking the brackets (comments and strings are skipped). */
function topLevelPaths(source: string): string[] {
  const start = source.indexOf('export const routes: Routes = [');
  expect(start, 'app.routes.ts has `export const routes: Routes = [`').toBeGreaterThan(-1);
  const src = source.slice(start + 'export const routes: Routes = ['.length);
  const found: string[] = [];
  const stack: string[] = ['['];
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2) + 1; continue; }
    if (c === "'" || c === '"' || c === '`') {
      const q = c; i++;
      while (i < src.length && src[i] !== q) { if (src[i] === '\\') i++; i++; }
      continue;
    }
    if (c === '{' || c === '[' || c === '(') { stack.push(c); continue; }
    if (c === '}' || c === ']' || c === ')') { stack.pop(); if (stack.length === 0) break; continue; }
    if (stack.length === 2 && stack[1] === '{' && src.startsWith('path:', i) && /\W/.test(src[i - 1] ?? ' ')) {
      const m = src.slice(i).match(/^path:\s*'([^']*)'/);
      if (m) found.push(m[1]);
    }
  }
  return found;
}

test.describe('Routes, prerendering and the host (W15)', () => {
  const routesSource = readFileSync(join(ROOT, 'src/app/app.routes.ts'), 'utf8');
  const vercel = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8')) as { rewrites: { source: string; destination: string }[] };

  test('every top-level route of app.routes.ts is a public page with a record or a listed private route: a new route cannot be forgotten', () => {
    const paths = topLevelPaths(routesSource);
    expect(paths.length, 'the walker found the routes').toBeGreaterThan(10);
    const publicTop = new Set(['', 'register', '**']);
    const owned = (p: string): boolean => PRIVATE_ROUTE_PATHS.some((priv) => p === priv || p.startsWith(`${priv}/`));
    const unlisted = paths.filter((p) => !publicTop.has(p) && !owned(p));
    expect(unlisted, 'routes that are neither a public page (SEO_PAGES) nor in PRIVATE_ROUTE_PATHS').toEqual([]);
    const stale = PRIVATE_ROUTE_PATHS.filter((priv) => !paths.some((p) => p === priv || p.startsWith(`${priv}/`)));
    expect(stale, 'PRIVATE_ROUTE_PATHS names a route that does not exist any more').toEqual([]);
  });

  test('every public route carries its own record as `data.seo` and takes its title from it, and every record has a route', () => {
    const wired = [...routesSource.matchAll(/path:\s*'([^']*)',\s*(?:pathMatch:\s*'full',\s*)?title:\s*SEO_PAGES\.(\w+)\.title,\s*data:\s*\{\s*seo:\s*SEO_PAGES\.(\w+)/g)];
    for (const [, path, titleKey, dataKey] of wired) {
      expect(titleKey, `route "${path}": title and data name the same record`).toBe(dataKey);
      const record = (SEO_PAGES as Record<string, SeoPage>)[dataKey];
      expect(record, `route "${path}" names a record that exists`).toBeDefined();
      // the wildcard route draws the not-found page for an address that is nothing at all
      expect(record.path, `route "${path}" is the record's path`).toBe(path === '' ? '/' : path === '**' ? '/not-found' : `/${path}`);
    }
    expect(wired.length, 'every `data: { seo:` in the routes has the same shape').toBe([...routesSource.matchAll(/data:\s*\{\s*seo:/g)].length);
    expect(new Set(wired.map((w) => w[3])), 'every record is routed once').toEqual(new Set(Object.keys(SEO_PAGES)));
    for (const slug of INDUSTRY_SLUGS) expect(routesSource).toContain(`industry: '${slug}'`);
  });

  test('the build prerenders exactly the pages that have a record, and everything else is client-rendered', () => {
    const server = readFileSync(join(ROOT, 'src/app/app.routes.server.ts'), 'utf8');
    expect(server).toMatch(/ALL_SEO_PAGES\.map/);
    expect(server).toMatch(/RenderMode\.Prerender/);
    expect(server).toMatch(/\{ path: '\*\*', renderMode: RenderMode\.Client \}/);
    const angular = JSON.parse(readFileSync(join(ROOT, 'angular.json'), 'utf8')) as { projects: { zestpoint: { architect: { build: { configurations: Record<string, Record<string, unknown>> } } } } };
    const configs = angular.projects.zestpoint.architect.build.configurations;
    for (const name of ['production', 'seo-e2e']) {
      expect(configs[name]['outputMode'], `${name} prerenders to static files`).toBe('static');
      expect(configs[name]['server'], name).toBe('src/main.server.ts');
    }
    for (const name of ['development', 'e2e']) expect(configs[name]['server'], `${name}: the development and test servers are not prerendered`).toBeUndefined();
  });

  test('the host serves the client shell only for the private routes: every private route has a rewrite, and no rewrite catches every address', () => {
    const sources = vercel.rewrites.map((r) => r.source);
    for (const r of vercel.rewrites) expect(r.destination, `${r.source} goes to the client shell`).toBe('/index.csr.html');
    for (const priv of PRIVATE_ROUTE_PATHS) {
      expect(sources, `${priv} has a rewrite: without it a refresh on this address is a 404`).toContain(`/${priv}`);
      if (priv === 'app' || priv === 'platform') expect(sources, `${priv}/** has a rewrite`).toContain(`/${priv}/:path*`);
    }
    for (const s of sources) {
      expect(s, 'a rewrite that catches every address would turn every unknown address into a page that says 200 (a soft 404)').not.toMatch(/^\/(:\w+\*?|\(\.\*\)|\*\*?)?$/);
      expect(s, 'the home page is prerendered and needs no rewrite').not.toBe('/');
      expect(ALL_SEO_PAGES.map((p) => p.path), `${s} is a private address, not a public page`).not.toContain(s);
    }
    const headers = (JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8')) as { headers: { source: string }[] }).headers.map((h) => h.source);
    expect(headers).toEqual(expect.arrayContaining(['/robots.txt', '/sitemap.xml']));
  });

  test('the repository carries the hosting contract: the host builds with `npm run build` (which makes robots.txt, sitemap.xml and 404.html) and serves the folder the build wrote', () => {
    const cfg = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8')) as { framework: unknown; installCommand: string; buildCommand: string; outputDirectory: string };
    expect(cfg.framework, 'no framework preset: the preset would run a plain `ng build`').toBeNull();
    expect(cfg.installCommand).toBe('npm ci');
    expect(cfg.buildCommand).toBe('npm run build');
    expect(cfg.outputDirectory).toBe('dist/zestpoint/browser');
    const scripts = (JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> }).scripts;
    expect(scripts['build'], 'writes the environment from .env.production, builds, then makes the search-engine files').toMatch(/^npm run env:prod && ng build && node scripts\/seo-postbuild\.mjs$/);
    const angular = readFileSync(join(ROOT, 'angular.json'), 'utf8');
    expect(angular, 'the output folder the host serves is the one the build writes').toContain('"outputPath": "dist/zestpoint"');
  });

  test('the public address is written in ONE place: .env.production; no source file carries a second copy', () => {
    const host = siteUrlSetting();
    expect(host).toMatch(/^https:\/\/[a-z0-9.-]+$/);
    const hostname = host.replace('https://', '');
    const skip = new Set(['node_modules', 'dist', 'test-results', '.angular', 'manual', 'environments']); // src/environments is generated from .env.production
    const offenders: string[] = [];
    const scan = (folder: string): void => {
      for (const name of readdirSync(folder)) {
        if (skip.has(name)) continue;
        const full = join(folder, name);
        if (statSync(full).isDirectory()) { scan(full); continue; }
        if (!/\.(ts|mjs|json|html|webmanifest|txt|xml|scss|css)$/.test(name) || /package-lock/.test(name)) continue;
        const content = readFileSync(full, 'utf8');
        if (content.includes(hostname)) offenders.push(relative(ROOT, full));
      }
    };
    for (const folder of ['src', 'public', 'scripts']) scan(join(ROOT, folder));
    for (const file of ['vercel.json', 'angular.json', 'ngsw-config.json', 'package.json']) if (readFileSync(join(ROOT, file), 'utf8').includes(hostname)) offenders.push(file);
    expect(offenders, 'files that write the public address themselves instead of reading SITE_URL').toEqual([]);
  });
});
