import { DOCUMENT, Injectable, InjectionToken, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { environment } from '../../../environments/environment';
import { buildJsonLd } from './json-ld';
import {
  ROBOTS_INDEX, ROBOTS_NOINDEX, SEO_DATA_KEY, SHARE_IMAGE_HEIGHT, SHARE_IMAGE_PATH, SHARE_IMAGE_WIDTH, SITE_NAME, SeoPage, absoluteUrl
} from './seo.model';

/**
 * The ONE setting that says where the public site lives. It is `environment.siteUrl`, which scripts/generate-env.mjs writes from SITE_URL in
 * .env.production (or .env.development). Every canonical link, og:url, the JSON-LD urls, the sitemap and robots.txt are built from it:
 * moving to an own domain means changing that one value and building again.
 */
export const SITE_URL = new InjectionToken<string>('SITE_URL', {
  providedIn: 'root',
  factory: () => (environment.siteUrl || '').replace(/\/+$/, '')
});

/** Marks the tags this service wrote, so that a page change replaces them and never stacks a second copy. */
const OWNED_ATTR = 'data-zp-seo';

/**
 * Sets a page's title, description, canonical link, robots, Open Graph and Twitter tags and structured data from the route's `seo` record, on every
 * navigation, in the browser and while the public pages are prerendered (it touches the document only through Angular's DOCUMENT, Meta and Title).
 *
 * A route WITHOUT a record is a private screen (the signed-in application, the platform console, the sign-in screens, the links a customer or a supplier
 * opens with a key): it gets `noindex, nofollow`, and every public-page tag is removed. So a screen added later is kept out of search engines until
 * someone gives it a record on purpose.
 */
@Injectable({ providedIn: 'root' })
export class SeoService {
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly meta = inject(Meta);
  private readonly title = inject(Title);
  private readonly siteUrl = inject(SITE_URL);
  private started = false;

  /** Starts following the router. Called once at start-up (app.config.ts). */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd)).subscribe(() => this.apply(this.recordOf(this.router.routerState.snapshot.root)));
  }

  /** The record of the deepest activated route that has one. */
  private recordOf(node: ActivatedRouteSnapshot): SeoPage | null {
    let found: SeoPage | null = null;
    for (let n: ActivatedRouteSnapshot | null = node; n; n = n.firstChild) {
      const seo = n.data[SEO_DATA_KEY] as SeoPage | undefined;
      if (seo) found = seo;
    }
    return found;
  }

  apply(page: SeoPage | null): void {
    if (!page) {
      this.applyPrivate();
      return;
    }
    const url = absoluteUrl(this.siteUrl, page.path);
    const image = absoluteUrl(this.siteUrl, SHARE_IMAGE_PATH);

    this.title.setTitle(page.title);
    this.setName('description', page.description);
    if (page.keywords.length > 0) this.setName('keywords', page.keywords.join(', ')); else this.meta.removeTag('name="keywords"');
    this.setName('robots', page.indexable ? ROBOTS_INDEX : ROBOTS_NOINDEX);
    this.setCanonical(page.indexable ? url : null);

    this.setProperty('og:type', 'website');
    this.setProperty('og:site_name', SITE_NAME);
    this.setProperty('og:locale', 'en');
    this.setProperty('og:title', page.title);
    this.setProperty('og:description', page.description);
    this.setProperty('og:url', url);
    this.setProperty('og:image', image);
    this.setProperty('og:image:width', String(SHARE_IMAGE_WIDTH));
    this.setProperty('og:image:height', String(SHARE_IMAGE_HEIGHT));
    this.setProperty('og:image:alt', page.imageAlt);
    this.setName('twitter:card', 'summary_large_image');
    this.setName('twitter:title', page.title);
    this.setName('twitter:description', page.description);
    this.setName('twitter:image', image);
    this.setName('twitter:image:alt', page.imageAlt);

    this.setJsonLd(page.indexable ? buildJsonLd(page, this.siteUrl) : null);
  }

  /** A route with no record: out of search engines, and none of the public-page tags left behind from the page before. */
  private applyPrivate(): void {
    this.setName('robots', ROBOTS_NOINDEX);
    this.setCanonical(null);
    this.setJsonLd(null);
    for (const name of ['description', 'keywords', 'twitter:card', 'twitter:title', 'twitter:description', 'twitter:image', 'twitter:image:alt']) this.meta.removeTag(`name="${name}"`);
    for (const property of ['og:type', 'og:site_name', 'og:locale', 'og:title', 'og:description', 'og:url', 'og:image', 'og:image:width', 'og:image:height', 'og:image:alt']) {
      this.meta.removeTag(`property="${property}"`);
    }
  }

  private setName(name: string, content: string): void {
    this.meta.updateTag({ name, content }, `name="${name}"`);
  }

  private setProperty(property: string, content: string): void {
    this.meta.updateTag({ property, content }, `property="${property}"`);
  }

  private setCanonical(href: string | null): void {
    const head = this.document.head;
    const existing = Array.from(head.querySelectorAll('link[rel="canonical"]'));
    if (href === null) {
      for (const l of existing) l.remove();
      return;
    }
    const [keep, ...extra] = existing;
    for (const l of extra) l.remove();
    const link = keep ?? this.document.createElement('link');
    link.setAttribute('rel', 'canonical');
    link.setAttribute('href', href);
    if (!keep) head.appendChild(link);
  }

  private setJsonLd(graph: object | null): void {
    const head = this.document.head;
    for (const s of Array.from(head.querySelectorAll(`script[type="application/ld+json"][${OWNED_ATTR}]`))) s.remove();
    if (graph === null) return;
    const script = this.document.createElement('script');
    script.setAttribute('type', 'application/ld+json');
    script.setAttribute(OWNED_ATTR, '');
    // "<" is written as < so a value can never close the script element
    script.textContent = JSON.stringify(graph).replace(/</g, '\\u003c');
    head.appendChild(script);
  }
}
