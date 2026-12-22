import { INDUSTRIES } from './industries.data';
import { SeoPage } from './seo.model';

/**
 * The search-engine record of every page of the public site, in one list. A public route cannot be added without one: app.routes.ts reads
 * `data: { seo: SEO_PAGES.x }` and `title: SEO_PAGES.x.title` from here, app.routes.server.ts prerenders exactly these paths, and
 * e2e/public-seo-sources.spec.ts walks app.routes.ts and fails for a route that is neither here nor in PRIVATE_ROUTE_PATHS.
 *
 * The words are written from what ZestPoint does today (Hard stop 9). The market is worldwide and in English: no country appears in a title or a
 * description. Titles are 60 characters or fewer; descriptions are 120 to 160 (the spec checks both).
 * Search engines ignore the keywords list; the same words are spent in the headings and the text of the pages.
 */

const industryRecord = (slug: string, record: Omit<SeoPage, 'id' | 'path' | 'indexable' | 'jsonLd' | 'breadcrumb'>): SeoPage => ({
  id: `industry-${slug}`,
  path: `/industries/${slug}`,
  indexable: true,
  jsonLd: ['breadcrumb'],
  breadcrumb: [{ name: record.title.split(' | ')[0], path: `/industries/${slug}` }],
  ...record
});

export const SEO_PAGES = {
  home: {
    id: 'home',
    path: '/',
    title: 'ZestPoint | Cloud POS for Restaurants, Bars and Retail',
    description:
      'Cloud point of sale software for restaurants, bars and shops: tills, kitchen display, stock control, purchasing, recipe costing and reports, on web and Android.',
    keywords: [
      'cloud POS',
      'point of sale software',
      'POS system for restaurants',
      'bar POS',
      'retail POS',
      'supermarket POS',
      'inventory management software',
      'kitchen display system',
      'multi-branch POS',
      'Android POS app'
    ],
    indexable: true,
    imageAlt: 'ZestPoint, cloud point of sale software for restaurants, bars and retail',
    jsonLd: ['organization', 'website', 'software'],
    breadcrumb: []
  },
  features: {
    id: 'features',
    path: '/features',
    title: 'POS Features: Tills, Stock and Kitchen Display | ZestPoint',
    description:
      'Every ZestPoint feature: tills and table service, kitchen and bar screens, stock control, purchase orders, recipe costing, staff roles, branches and reports.',
    keywords: [
      'POS features',
      'point of sale features',
      'inventory management',
      'stock control',
      'purchase orders',
      'goods receiving',
      'recipe costing',
      'staff roles and permissions',
      'audit trail'
    ],
    indexable: true,
    imageAlt: 'ZestPoint features: tills, stock control, kitchen display, purchasing, recipes and reports',
    jsonLd: ['software', 'breadcrumb'],
    breadcrumb: [{ name: 'Features', path: '/features' }]
  },
  pricing: {
    id: 'pricing',
    path: '/pricing',
    title: 'Pricing | ZestPoint POS Plans for Bars, Restaurants, Shops',
    description:
      'See the example ZestPoint plans for bars, restaurants and shops, from one branch to many, with monthly or annual billing. Start a free trial or book a demo.',
    keywords: ['POS pricing', 'POS system cost', 'point of sale plans', 'restaurant POS pricing', 'bar POS pricing', 'free trial'],
    indexable: true,
    imageAlt: 'ZestPoint plans for bars, restaurants and shops',
    jsonLd: ['breadcrumb'],
    breadcrumb: [{ name: 'Pricing', path: '/pricing' }]
  },
  contact: {
    id: 'contact',
    path: '/contact',
    title: 'Book a Demo | Contact ZestPoint POS',
    description:
      'Book a live demo of ZestPoint, the cloud POS for restaurants, bars and shops. Tell us about your business and we will show it running a real shift.',
    keywords: ['POS demo', 'book a demo', 'contact ZestPoint', 'POS sales enquiry'],
    indexable: true,
    imageAlt: 'Book a live demo of ZestPoint',
    jsonLd: ['breadcrumb'],
    breadcrumb: [{ name: 'Contact', path: '/contact' }]
  },
  faq: {
    id: 'faq',
    path: '/faq',
    title: 'FAQ: ZestPoint POS, Stock, Offline and Phone App',
    description:
      'Answers about ZestPoint: free trial, card payments, working offline, table QR ordering, inventory, purchasing, recipe costing, branches and the Android app.',
    keywords: ['POS FAQ', 'POS offline mode', 'QR table ordering', 'POS free trial', 'POS card payments', 'Android POS app'],
    indexable: true,
    imageAlt: 'Frequently asked questions about ZestPoint',
    jsonLd: ['faq', 'breadcrumb'],
    breadcrumb: [{ name: 'FAQ', path: '/faq' }]
  },
  register: {
    id: 'register',
    path: '/register',
    title: 'Start Your Free Trial | ZestPoint POS',
    description:
      'Register your restaurant, bar or shop on ZestPoint and start a free trial: choose your business type, brand and branches, and set up your till and stock.',
    keywords: ['POS free trial', 'register business', 'start POS trial', 'cloud POS signup'],
    indexable: true,
    imageAlt: 'Start your free trial of ZestPoint',
    jsonLd: ['breadcrumb'],
    breadcrumb: [{ name: 'Register', path: '/register' }]
  },
  privacy: {
    id: 'privacy',
    path: '/privacy',
    title: 'Privacy Policy | ZestPoint',
    description:
      'How ZestNovaForge Limited collects, uses, stores and protects personal data on the ZestPoint website and platform, and the rights people have over their data.',
    keywords: ['ZestPoint privacy policy', 'data protection'],
    indexable: true,
    imageAlt: 'ZestPoint privacy policy',
    jsonLd: ['breadcrumb'],
    breadcrumb: [{ name: 'Privacy Policy', path: '/privacy' }]
  },
  terms: {
    id: 'terms',
    path: '/terms',
    title: 'Terms of Service | ZestPoint',
    description:
      'The terms on which ZestNovaForge Limited provides the ZestPoint platform: accounts, subscriptions, acceptable use, data, support and liability.',
    keywords: ['ZestPoint terms of service'],
    indexable: true,
    imageAlt: 'ZestPoint terms of service',
    jsonLd: ['breadcrumb'],
    breadcrumb: [{ name: 'Terms of Service', path: '/terms' }]
  },
  restaurantPos: industryRecord('restaurant-pos', {
    title: 'Restaurant POS System with Kitchen Display | ZestPoint',
    description:
      'Restaurant POS software: table service, kitchen display, split bills, QR table ordering, recipes and food cost, purchasing and stock control in one system.',
    keywords: ['restaurant POS', 'POS system for restaurants', 'kitchen display system', 'QR table ordering', 'recipe costing', 'food cost software'],
    imageAlt: 'ZestPoint restaurant POS with table service and kitchen display'
  }),
  barPos: industryRecord('bar-pos', {
    title: 'Bar POS System: Tabs, Bar Orders and Stock | ZestPoint',
    description:
      'Bar POS for bars, lounges and nightclubs: open tabs, Bar Orders tickets, split bills, gift cards, recipes in millilitres, stock takes and shift control.',
    keywords: ['bar POS', 'nightclub POS', 'lounge POS', 'bar tab software', 'bar inventory software', 'gift cards', 'loyalty points'],
    imageAlt: 'ZestPoint bar POS with tabs, Bar Orders and stock control'
  }),
  retailPos: industryRecord('retail-pos', {
    title: 'Retail and Supermarket POS with Stock Control | ZestPoint',
    description:
      'Retail and supermarket POS: barcode checkout, stock cards, labels, purchase orders, goods receiving, customers, gift cards, tax by rate and stock takes.',
    keywords: ['retail POS', 'supermarket POS', 'barcode POS', 'inventory management software', 'stock control software', 'purchase orders', 'goods receiving'],
    imageAlt: 'ZestPoint retail and supermarket POS with barcode checkout and stock control'
  }),
  multiBranchPos: industryRecord('multi-branch-pos', {
    title: 'Multi-Branch POS and Head Office Reporting | ZestPoint',
    description:
      'Multi-branch POS software: head office reports, central and branch prices, branch-by-branch staff access, roles and permissions, and an audit trail.',
    keywords: ['multi-branch POS', 'multi-location POS', 'head office reporting', 'central pricing', 'role-based access', 'audit trail'],
    imageAlt: 'ZestPoint multi-branch POS with head office reporting'
  }),
  notFound: {
    id: 'notFound',
    path: '/not-found',
    title: 'Page not found | ZestPoint',
    description: 'This page does not exist on ZestPoint. Go to the home page, the features, the pricing or the frequently asked questions.',
    keywords: [],
    indexable: false,
    imageAlt: 'ZestPoint',
    jsonLd: [],
    breadcrumb: []
  }
} as const satisfies Record<string, SeoPage>;

export type SeoPageKey = keyof typeof SEO_PAGES;

/** Every page record, in the order of the sitemap. */
export const ALL_SEO_PAGES: readonly SeoPage[] = Object.values(SEO_PAGES);

/** The pages a search engine may index. */
export const INDEXABLE_PAGES: readonly SeoPage[] = ALL_SEO_PAGES.filter((p) => p.indexable);

/**
 * Every top-level route path of app.routes.ts that is NOT a public page: the signed-in application, the platform console, the sign-in screens and the
 * links a customer or supplier opens with a key. Each one is client-rendered, carries `noindex, nofollow` and has an entry in vercel.json's rewrites.
 * A path here is written as the router writes it: `r/:token`, `app` (the whole of /app/**), `platform` (the whole of /platform/**).
 * e2e/public-seo-sources.spec.ts fails if app.routes.ts has a top-level path that is in neither this list nor SEO_PAGES.
 */
export const PRIVATE_ROUTE_PATHS: readonly string[] = [
  'login',
  'accept-invite',
  'onboarding',
  'app',
  'forbidden',
  'restricted',
  'platform',
  'upgrade',
  'r/:token',
  'rs/:token',
  't/:code',
  'status',
  'gift-card',
  'po/:token',
  'manual-print'
];

/** The industry pages are built from this list; it is exported so a page cannot be added to one list and not the other. */
export const INDUSTRY_SLUGS: readonly string[] = INDUSTRIES.map((i) => i.slug);
