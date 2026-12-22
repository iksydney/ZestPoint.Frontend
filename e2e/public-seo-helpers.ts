import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

/**
 * Shared by the public-site search-engine specs (e2e/public-seo-*.spec.ts), which run on their own stack (playwright.seo.config.ts): the website is BUILT
 * (ng build --configuration seo-e2e, prerendered, then scripts/seo-postbuild.mjs), served from dist/seo-e2e/browser by scripts/serve-dist.mjs with the rules of vercel.json,
 * and nothing else runs: no API, no database. The build points the API at an address that cannot be reached (http://api.invalid), so no spec can touch a live server.
 * The HTML is read the way a crawler reads it: as text, with no script run.
 */
export const ROOT = resolve(__dirname, '..');
export const SEO_WEB_PORT = 4310;
export const SEO_BASE = `http://localhost:${SEO_WEB_PORT}`;
export const SEO_DIST = resolve(ROOT, 'dist/seo-e2e/browser');
export const SEO_BUILD_LOG = resolve(ROOT, 'dist/seo-e2e/seo-build.log');

/** The ONE setting the public address is written in (.env.production, SITE_URL), without a trailing slash. */
export function siteUrlSetting(): string {
  const text = readFileSync(resolve(ROOT, '.env.production'), 'utf8');
  const m = text.match(/^\s*SITE_URL\s*=\s*(.*?)\s*$/m);
  if (!m) throw new Error('.env.production has no SITE_URL');
  return m[1].replace(/\/+$/, '');
}

export interface PrerenderedPage { path: string; file: string; html: string }

/** Every `index.html` under the build output, as the page it is at (`/features/index.html` is `/features`). */
export function builtPages(dir = SEO_DIST): PrerenderedPage[] {
  const pages: PrerenderedPage[] = [];
  const walk = (folder: string): void => {
    for (const name of readdirSync(folder)) {
      const full = join(folder, name);
      if (statSync(full).isDirectory()) { walk(full); continue; }
      if (name !== 'index.html') continue;
      const rel = relative(dir, folder).split(sep).join('/');
      pages.push({ path: rel === '' ? '/' : `/${rel}`, file: full, html: readFileSync(full, 'utf8') });
    }
  };
  walk(dir);
  return pages.sort((a, b) => a.path.localeCompare(b.path));
}

export const readBuilt = (name: string): string => readFileSync(join(SEO_DIST, name), 'utf8');
export const builtExists = (name: string): boolean => existsSync(join(SEO_DIST, name));

const decode = (s: string): string => s.replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const tagsOf = (html: string, name: string): string[] => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'gi'))].map((m) => m[0]);
const attr = (tag: string, name: string): string | null => {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, 'i'));
  return m ? decode(m[1]) : null;
};

export interface ParsedPage {
  lang: string | null;
  title: string | null;
  /** content of every <meta name="x"> */
  names: Record<string, string[]>;
  /** content of every <meta property="x"> */
  properties: Record<string, string[]>;
  canonicals: string[];
  alternates: string[];
  jsonLd: unknown[];
  jsonLdRaw: string[];
  /** the visible text of each <h1> of the body (noscript excluded) */
  h1: string[];
  headings: { level: number; text: string }[];
  bodyText: string;
}

/** What a crawler that runs no script sees in one HTML document. */
export function parsePage(html: string): ParsedPage {
  const headEnd = html.indexOf('</head>');
  const head = html.slice(0, headEnd + 7);
  const body = html.slice(headEnd + 7);
  const names: Record<string, string[]> = {};
  const properties: Record<string, string[]> = {};
  for (const tag of tagsOf(head, 'meta')) {
    const content = attr(tag, 'content');
    if (content === null) continue;
    const n = attr(tag, 'name'); const p = attr(tag, 'property');
    if (n) (names[n.toLowerCase()] ??= []).push(content);
    if (p) (properties[p.toLowerCase()] ??= []).push(content);
  }
  const links = tagsOf(head, 'link');
  const jsonLdRaw = [...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  const jsonLd = jsonLdRaw.map((raw) => JSON.parse(raw) as unknown);
  const noNoscript = body.replace(/<noscript[\s\S]*?<\/noscript>/gi, '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
  const text = (s: string): string => decode(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  const headings = [...noNoscript.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)].map((m) => ({ level: Number(m[1]), text: text(m[2]) }));
  const title = head.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return {
    lang: attr(html.match(/<html\b[^>]*>/i)?.[0] ?? '', 'lang'),
    title: title ? decode(title[1].trim()) : null,
    names, properties,
    canonicals: links.filter((l) => /\brel\s*=\s*"canonical"/i.test(l)).map((l) => attr(l, 'href') ?? ''),
    alternates: links.filter((l) => /\brel\s*=\s*"alternate"/i.test(l)).map((l) => attr(l, 'href') ?? ''),
    jsonLd, jsonLdRaw,
    h1: headings.filter((h) => h.level === 1).map((h) => h.text),
    headings,
    bodyText: text(noNoscript)
  };
}

/** The `@type` of every block of a JSON-LD document's graph. */
export function graphTypes(doc: unknown): string[] {
  const g = (doc as { '@graph'?: { '@type': string }[] })['@graph'] ?? [];
  return g.map((b) => b['@type']);
}

/** Everything the public text and the structured data must never contain: the placeholder facts of src/app/public/site.ts. */
export const PLACEHOLDER_PATTERN = /PLACEHOLDER|0000|\[[^\]]*(street|city|country|address|postcode|zip)[^\]]*\]/i;

/** The plain text of a page record or a block, for the word guards. */
export const flat = (value: unknown): string => JSON.stringify(value);
