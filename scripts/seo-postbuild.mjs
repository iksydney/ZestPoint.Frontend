// Runs after `ng build` (npm run build): makes robots.txt, sitemap.xml and 404.html in the build output from the pages the build prerendered.
//   node scripts/seo-postbuild.mjs [output folder]     (default dist/zestpoint/browser)
// The public address is read from the home page's own canonical link, which the SeoService wrote from SITE_URL (.env.production): there is no second copy of it here.
// It stops the build (exit 1) when something a search engine depends on is wrong: no prerendered home page, a page whose canonical is not its own address, the not-found page
// missing, or an address that is not public (localhost) in a build that is meant to be deployed.
import { copyFileSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRobotsTxt, buildSitemapXml, hasClientShell, headOf, isIndexable, pageUrl, readPrerenderedPages } from './seo-files.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dir = resolve(root, process.argv[2] ?? 'dist/zestpoint/browser');
const fail = (message) => { console.error(`seo-postbuild: ${message}`); process.exit(1); };

if (!existsSync(dir)) fail(`${dir} does not exist: run ng build first.`);
if (!hasClientShell(dir)) fail('index.csr.html (the client shell) is not in the output: the build did not run with outputMode "static".');

const pages = readPrerenderedPages(dir);
const home = pages.find((p) => p.path === '/');
if (!home) fail('the home page was not prerendered (no index.html).');
const homeCanonical = headOf(home.html).canonical;
if (!homeCanonical) fail('the prerendered home page has no canonical link: the SeoService did not run while the page was prerendered.');
const siteUrl = homeCanonical.replace(/\/+$/, '');
if (!/^https:\/\//.test(siteUrl) && process.env['SEO_ALLOW_LOCAL'] !== '1') {
  fail(`the site address in this build is "${siteUrl}", which is not a public https address. Build with npm run build (it writes the address from .env.production first).`);
}

const indexable = [];
let notFound = null;
for (const page of pages) {
  const head = headOf(page.html);
  if (page.path === '/not-found') { notFound = page; continue; }
  if (!head.title) fail(`${page.path} has no <title>.`);
  if (!head.description) fail(`${page.path} has no meta description.`);
  if (isIndexable(head)) {
    if (head.canonical !== pageUrl(siteUrl, page.path)) fail(`${page.path} has the canonical "${head.canonical}", expected "${pageUrl(siteUrl, page.path)}".`);
    indexable.push(page.path);
  }
}
if (!notFound) fail('the not-found page was not prerendered (/not-found).');

// 404.html: the host serves it, with the status 404, for an address that is nothing at all. /not-found itself is then not a page of its own.
copyFileSync(notFound.file, join(dir, '404.html'));
rmSync(dirname(notFound.file), { recursive: true, force: true });

const lastmod = new Date().toISOString().slice(0, 10);
writeFileSync(join(dir, 'robots.txt'), buildRobotsTxt(siteUrl));
writeFileSync(join(dir, 'sitemap.xml'), buildSitemapXml(siteUrl, indexable, lastmod));
console.log(`seo-postbuild: ${siteUrl}: ${pages.length - 1} prerendered pages, ${indexable.length} in the sitemap, 404.html, robots.txt.`);
