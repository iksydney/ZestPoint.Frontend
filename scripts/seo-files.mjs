// The files a search engine reads before anything else, made from the pages the build produced: robots.txt, sitemap.xml and the 404 page.
// Pure helpers (no side effects at import time): scripts/seo-postbuild.mjs runs them after `ng build`, and e2e/public-seo-build.spec.ts runs them on the built output.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/** The folders of the private application that robots.txt keeps crawlers out of. Token links (/r/..., /po/...) are kept out by a noindex tag instead: a page blocked in robots.txt can never show its noindex. */
export const DISALLOWED_PREFIXES = ['/app/', '/platform/'];

/** Every prerendered page under `dir`: { path: '/features', file, html }. index.csr.html (the client shell) is not a page. */
export function readPrerenderedPages(dir) {
  const pages = [];
  const walk = (folder) => {
    for (const name of readdirSync(folder)) {
      const full = join(folder, name);
      if (statSync(full).isDirectory()) { walk(full); continue; }
      if (name !== 'index.html') continue;
      const rel = relative(dir, folder).split(sep).join('/');
      pages.push({ path: rel === '' ? '/' : `/${rel}`, file: full, html: readFileSync(full, 'utf8') });
    }
  };
  walk(dir);
  return pages.sort((a, b) => (a.path === '/' ? -1 : b.path === '/' ? 1 : a.path.localeCompare(b.path)));
}

/** The title, description, robots and canonical of an HTML page, read from the markup as a crawler reads it (no script is run). */
export function headOf(html) {
  const head = html.slice(0, html.indexOf('</head>') + 7);
  const meta = (attr, name) => {
    for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
      const tag = m[0];
      if (new RegExp(`\\b${attr}\\s*=\\s*"${name}"`, 'i').test(tag)) {
        const c = tag.match(/\bcontent\s*=\s*"([^"]*)"/i);
        return c ? decodeEntities(c[1]) : null;
      }
    }
    return null;
  };
  const title = head.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const canonical = [...head.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).find((tag) => /\brel\s*=\s*"canonical"/i.test(tag));
  return {
    title: title ? decodeEntities(title[1].trim()) : null,
    description: meta('name', 'description'),
    robots: meta('name', 'robots'),
    canonical: canonical ? (canonical.match(/\bhref\s*=\s*"([^"]*)"/i)?.[1] ?? null) : null
  };
}

export function decodeEntities(s) {
  return s.replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

const escapeXml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function pageUrl(siteUrl, path) {
  const host = siteUrl.replace(/\/+$/, '');
  return path === '/' ? `${host}/` : `${host}${path}`;
}

export function isIndexable(head) {
  return !!head.canonical && !/noindex/i.test(head.robots ?? '');
}

/** robots.txt: the public site is open, the application folders are not, and the sitemap is named with the one site address. */
export function buildRobotsTxt(siteUrl) {
  return [
    '# robots.txt for ZestPoint. Made at build time by scripts/seo-postbuild.mjs from SITE_URL (.env.production): do not edit by hand.',
    'User-agent: *',
    'Allow: /',
    ...DISALLOWED_PREFIXES.map((p) => `Disallow: ${p}`),
    '',
    `Sitemap: ${siteUrl.replace(/\/+$/, '')}/sitemap.xml`,
    ''
  ].join('\n');
}

/** sitemap.xml: every indexable prerendered page, nothing else. `lastmod` is the build date (YYYY-MM-DD). */
export function buildSitemapXml(siteUrl, indexablePaths, lastmod) {
  const urls = indexablePaths.map((p) => `  <url>\n    <loc>${escapeXml(pageUrl(siteUrl, p))}</loc>\n    <lastmod>${lastmod}</lastmod>\n  </url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

/** The `<loc>` values of a sitemap. */
export function sitemapLocations(xml) {
  return [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => decodeEntities(m[1]));
}

export function hasClientShell(dir) {
  return existsSync(join(dir, 'index.csr.html'));
}
