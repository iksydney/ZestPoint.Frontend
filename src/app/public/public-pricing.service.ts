import { Injectable, computed, inject, signal } from '@angular/core';
import { PricingCatalogDto, PricingCurrency } from '../core/models/pricing.model';
import { BillingInterval } from '../core/models/subscription.model';
import { fallbackCatalog } from '../core/pricing/pricing.fallback';
import { PricingApi } from '../core/services/pricing.services';
import { toApiError } from '../core/services/api.util';

export type CatalogStatus = 'standby' | 'loading' | 'ready' | 'failed';

/**
 * What the public pages show of the price list, shared by the home page and the Pricing page so the Monthly / Yearly and naira / dollar choices stay as they were
 * when the visitor moves between them.
 *
 * The live list is fetched in the browser only (the prerender at build time has no server to ask). Until it arrives, and when it cannot be fetched, the standard
 * list (core/pricing/pricing.fallback.ts) is shown and `live` is false: a page that says "not live" or turns the builder off reads that flag.
 */
@Injectable({ providedIn: 'root' })
export class PublicPricingService {
  private readonly api = inject(PricingApi);
  private readonly loaded = signal<Readonly<Partial<Record<PricingCurrency, PricingCatalogDto>>>>({});
  private readonly failed = signal<Readonly<Partial<Record<PricingCurrency, string>>>>({});
  private readonly asking = signal<ReadonlySet<PricingCurrency>>(new Set());

  /** The home market first: naira until the visitor chooses dollars. */
  readonly currency = signal<PricingCurrency>('NGN');
  readonly interval = signal<BillingInterval>('Monthly');

  /** Whether the live list for the chosen currency is on screen, or the standard list is standing in for it. */
  readonly live = computed(() => this.loaded()[this.currency()] !== undefined);
  readonly catalog = computed<PricingCatalogDto>(() => this.loaded()[this.currency()] ?? fallbackCatalog(this.currency()));
  readonly status = computed<CatalogStatus>(() => {
    const c = this.currency();
    if (this.loaded()[c]) return 'ready';
    if (this.failed()[c] !== undefined) return 'failed';
    return this.asking().has(c) ? 'loading' : 'standby';
  });
  readonly failure = computed(() => this.failed()[this.currency()] ?? '');

  /** Asks for the live list of the chosen currency, once. Called from the browser only (after the first render). */
  ensure(): void {
    const c = this.currency();
    if (this.loaded()[c] || this.asking().has(c)) return;
    this.failed.update((f) => ({ ...f, [c]: undefined }));
    this.asking.update((s) => new Set(s).add(c));
    this.api.catalog(c).subscribe({
      next: (catalog) => {
        this.loaded.update((l) => ({ ...l, [c]: catalog }));
        this.asking.update((s) => { const n = new Set(s); n.delete(c); return n; });
      },
      error: (e: unknown) => {
        this.failed.update((f) => ({ ...f, [c]: toApiError(e).message }));
        this.asking.update((s) => { const n = new Set(s); n.delete(c); return n; });
      }
    });
  }

  setCurrency(code: PricingCurrency): void {
    this.currency.set(code);
    this.ensure();
  }

  retry(): void {
    this.failed.update((f) => ({ ...f, [this.currency()]: undefined }));
    this.ensure();
  }
}
