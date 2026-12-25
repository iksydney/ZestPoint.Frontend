import { SITE } from '../site';
import { FAQ_ENTRIES } from './faq.data';
import { LOGO_PATH, SITE_NAME, SeoPage, absoluteUrl } from './seo.model';

/**
 * Structured data (schema.org JSON-LD) for a page, built from facts that are true today.
 *
 * What is NOT here, on purpose: no `aggregateRating`, no `review`, no `offers` or price (the prices are the platform operator's live price book, in two currencies,
 * and an `Offer` written here would go stale the day an operator edits it), no `telephone`, no `address` (SITE.phone and SITE.address are still PLACEHOLDERS in site.ts and must never reach a search engine).
 * Only the fields named below are read from SITE. e2e/public-seo-sources.spec.ts fails if a block contains PLACEHOLDER, "0000" or a bracketed address fragment.
 * No Angular import: the specs read this file in plain Node.
 */

type JsonLd = Record<string, unknown>;

const organizationId = (siteUrl: string): string => `${absoluteUrl(siteUrl, '/')}#organization`;
const websiteId = (siteUrl: string): string => `${absoluteUrl(siteUrl, '/')}#website`;

/** What the product does, as the structured data's `featureList`: each line is a thing ZestPoint does today (see the manual). */
export const FEATURE_LIST: readonly string[] = [
  'Point of sale with tabs, tables, split bills and barcode scanning',
  'Kitchen and bar order screens with a ticket for each station',
  'Table ordering by QR code',
  'Stock control with stock takes, adjustments, bins and labels',
  'Purchase orders, goods receiving and supplier payments',
  'Recipe costing and food cost',
  'Gift cards, loyalty points, laybys and customer accounts',
  'Staff roles and permissions with an activity log',
  'Multi-branch head office reporting and central prices',
  'Android phone app for waiters, tills, stock and owners'
];

function organization(siteUrl: string): JsonLd {
  return {
    '@type': 'Organization',
    '@id': organizationId(siteUrl),
    name: SITE_NAME,
    url: absoluteUrl(siteUrl, '/'),
    logo: { '@type': 'ImageObject', url: absoluteUrl(siteUrl, LOGO_PATH), width: 512, height: 512 },
    parentOrganization: { '@type': 'Organization', name: SITE.parent },
    contactPoint: [{ '@type': 'ContactPoint', contactType: 'customer support', email: SITE.supportEmail, availableLanguage: 'English' }]
  };
}

function website(siteUrl: string): JsonLd {
  return {
    '@type': 'WebSite',
    '@id': websiteId(siteUrl),
    url: absoluteUrl(siteUrl, '/'),
    name: SITE_NAME,
    inLanguage: 'en',
    publisher: { '@id': organizationId(siteUrl) }
  };
}

function software(siteUrl: string, page: SeoPage): JsonLd {
  return {
    '@type': 'SoftwareApplication',
    '@id': `${absoluteUrl(siteUrl, '/')}#software`,
    name: SITE_NAME,
    url: absoluteUrl(siteUrl, page.path),
    applicationCategory: 'BusinessApplication',
    applicationSubCategory: 'Point of sale',
    operatingSystem: 'Web browser',
    description:
      'Cloud point of sale software for restaurants, bars, lounges, nightclubs and shops, with stock control, purchasing, recipe costing, staff roles and reports.',
    featureList: [...FEATURE_LIST],
    inLanguage: 'en',
    publisher: { '@id': organizationId(siteUrl) }
  };
}

function faq(siteUrl: string, page: SeoPage): JsonLd {
  return {
    '@type': 'FAQPage',
    '@id': `${absoluteUrl(siteUrl, page.path)}#faq`,
    url: absoluteUrl(siteUrl, page.path),
    mainEntity: FAQ_ENTRIES.map((e) => ({
      '@type': 'Question',
      name: e.question,
      acceptedAnswer: { '@type': 'Answer', text: e.answer }
    }))
  };
}

function breadcrumb(siteUrl: string, page: SeoPage): JsonLd {
  const steps = [{ name: 'Home', path: '/' }, ...page.breadcrumb];
  return {
    '@type': 'BreadcrumbList',
    '@id': `${absoluteUrl(siteUrl, page.path)}#breadcrumb`,
    itemListElement: steps.map((s, i) => ({ '@type': 'ListItem', position: i + 1, name: s.name, item: absoluteUrl(siteUrl, s.path) }))
  };
}

/** The `@graph` of a page, or null when the page carries none. */
export function buildJsonLd(page: SeoPage, siteUrl: string): JsonLd | null {
  const blocks: JsonLd[] = [];
  for (const kind of page.jsonLd) {
    switch (kind) {
      case 'organization': blocks.push(organization(siteUrl)); break;
      case 'website': blocks.push(website(siteUrl)); break;
      case 'software': blocks.push(software(siteUrl, page)); break;
      case 'faq': blocks.push(faq(siteUrl, page)); break;
      case 'breadcrumb': blocks.push(breadcrumb(siteUrl, page)); break;
    }
  }
  return blocks.length === 0 ? null : { '@context': 'https://schema.org', '@graph': blocks };
}

/** The `@type` of every block of a page's graph, in order (what the specs expect to find). */
export function jsonLdTypes(page: SeoPage): readonly string[] {
  const names: Record<string, string> = { organization: 'Organization', website: 'WebSite', software: 'SoftwareApplication', faq: 'FAQPage', breadcrumb: 'BreadcrumbList' };
  return page.jsonLd.map((k) => names[k]);
}
