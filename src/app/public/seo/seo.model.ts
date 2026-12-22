/**
 * The shape of one page's search-engine record. This file and the ones next to it in this folder (seo-pages.ts, json-ld.ts, faq.data.ts, industries.data.ts)
 * import nothing from Angular, so the end-to-end specs can read them in plain Node and test the words and the structured data without a browser.
 */

/** Which structured-data (JSON-LD) blocks a page carries. Every block is built in json-ld.ts from facts that are true today. */
export type JsonLdKind = 'organization' | 'website' | 'software' | 'faq' | 'breadcrumb';

export interface BreadcrumbStep {
  readonly name: string;
  /** The path of that step, starting with '/' ('/' is the home page). */
  readonly path: string;
}

export interface SeoPage {
  /** Key in SEO_PAGES. */
  readonly id: string;
  /** The page's address path without the host: '/' for the home page, otherwise '/features', never with a trailing slash. */
  readonly path: string;
  /** 60 characters or fewer where possible. It is also the route's `title`. */
  readonly title: string;
  /** 120 to 160 characters: what a search result shows under the title. */
  readonly description: string;
  /** A short list. Search engines ignore <meta name="keywords">; these words are also spent in the visible text, the headings and the structured data. */
  readonly keywords: readonly string[];
  /** false = the page says `noindex, nofollow` and is kept out of the sitemap. */
  readonly indexable: boolean;
  /** What the share image shows, for people who cannot see it. */
  readonly imageAlt: string;
  readonly jsonLd: readonly JsonLdKind[];
  /** The steps between the home page and this page, this page last. Empty for the home page. */
  readonly breadcrumb: readonly BreadcrumbStep[];
}

/** What a page that carries no record of its own (every private screen) says. */
export const ROBOTS_NOINDEX = 'noindex, nofollow';
/** `max-image-preview:large` lets the share image be shown large in results. */
export const ROBOTS_INDEX = 'index, follow, max-image-preview:large';

export const SITE_NAME = 'ZestPoint';
/** The share image: a 1200 x 630 picture in public/og, made by scripts/make-share-image.mjs. */
export const SHARE_IMAGE_PATH = '/og/zestpoint-share.png';
export const SHARE_IMAGE_WIDTH = 1200;
export const SHARE_IMAGE_HEIGHT = 630;
/** The square logo used as the organisation's logo in structured data. */
export const LOGO_PATH = '/icons/icon-512.png';

/** The route `data` key the router reads a page's record from. */
export const SEO_DATA_KEY = 'seo';

/** Joins the host to a path: no double or missing slash, and no trailing slash except for the bare host. */
export function absoluteUrl(siteUrl: string, path: string): string {
  const host = siteUrl.replace(/\/+$/, '');
  if (path === '/' || path === '') return `${host}/`;
  return `${host}${path.startsWith('/') ? path : `/${path}`}`;
}
