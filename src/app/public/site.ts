import { INDUSTRIES } from './seo/industries.data';

/** Central site constants. Values marked PLACEHOLDER must be replaced before launch. */
export const SITE = {
  name: 'ZestPoint',
  parent: 'ZestNovaForge Limited',
  tagline: 'The Modular Enterprise POS Built for High-Velocity Hospitality & Retail',
  supportEmail: 'support@zestnovaforge.com',
  infoEmail: 'info@zestpoint.io',
  privacyEmail: 'privacy@zestnovaforge.com', // PLACEHOLDER: confirm the mailbox exists
  phone: '+234 803 330 90486', // PLACEHOLDER
  address: {
    lines: ['ZestNovaForge Limited', '13 Harrison Ojemen', 'Off Abosede Aro Avenue, Ipaja, Lagos State, Nigeria'], // PLACEHOLDER
    hours: 'Mon-Fri, 08:00-18:00 WAT'
  },
  lastUpdated: '1 January 2026' // legal pages: update on every revision
} as const;

export const NAV_LINKS = [
  { href: '/features', label: 'Features' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/faq', label: 'FAQ' },
  { href: '/contact', label: 'Contact' }
] as const;

/** The industry pages, listed in the header's "Industries" menu, the footer and the home page (the words are in seo/industries.data.ts). */
export const INDUSTRY_LINKS = INDUSTRIES.map((i) => ({ href: `/industries/${i.slug}`, label: i.menuLabel }));

/** The manual as a PDF (public/manual): crawlable, and linked from the footer. */
export const MANUAL_PDF_URL = '/manual/ZestPoint-Manual.pdf';

export const PORTAL_LOGIN_URL = '/login';
export const REGISTER_URL = '/register';
