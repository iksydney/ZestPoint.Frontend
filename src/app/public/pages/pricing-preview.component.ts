import { ChangeDetectionStrategy, Component, afterNextRender, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Check, LucideAngularModule } from 'lucide-angular';
import { CUSTOM_PLAN_CODE, PlanSelectionDto, PricingCurrency, QuoteDto } from '../../core/models/pricing.model';
import { BuilderQuote, PlanBuilderComponent } from '../../core/pricing/plan-builder.component';
import {
  describeSelection, formatMinor, monthsFreeText, newSelection, selectionToQuery, tidySelection, tierFeatures, tierList
} from '../../core/pricing/pricing.logic';
import { PricingApi } from '../../core/services/pricing.services';
import { PublicPricingService } from '../public-pricing.service';
import { REGISTER_URL } from '../site';

/** The tier a visitor is pointed at first. A label on a card, not a price: it only shows when the catalogue has that plan. */
const POPULAR_PLAN = 'pro';

interface Card {
  readonly code: string;
  readonly name: string;
  readonly description: string;
  readonly quoteOnly: boolean;
  readonly popular: boolean;
  /** The price as text ("₦10,000"), or null for a plan priced by quote. */
  readonly price: string | null;
  readonly per: string;
  readonly features: readonly string[];
  readonly query: Readonly<Record<string, string>>;
}

/**
 * The plans and what they cost, on the home page (the five cards) and on the Pricing page (the cards and "build your own").
 *
 * Every figure is the platform operator's LIVE price book, fetched in the browser. The prerendered page, the moment before the answer and a failed fetch show the standard list
 * (core/pricing/pricing.fallback.ts), and the page says when it is not the live one. The builder prices through the server and is therefore offered only on the live list.
 */
@Component({
  selector: 'zp-pricing-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, LucideAngularModule, PlanBuilderComponent],
  template: `
    <section class="section" aria-labelledby="pricing-heading">
      <div class="container-page">
        <div class="mx-auto max-w-2xl text-center">
          <p class="eyebrow">Pricing</p>
          <h2 id="pricing-heading" class="mt-3 text-3xl font-bold sm:text-4xl">Plans that scale with your business</h2>
          <p class="mt-3 text-slate-700 dark:text-slate-300">Start with a ready-made plan, or build your own from the modules, branches and staff you need. A new company starts on a free trial.</p>

          <div class="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
            <div class="inline-flex items-center gap-3">
              <span class="text-sm font-medium" [class]="!annual() ? 'text-navy-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'">Monthly</span>
              <button
                type="button"
                role="switch"
                [attr.aria-checked]="annual()"
                aria-label="Pay yearly"
                data-testid="pricing-interval-switch"
                (click)="toggleInterval()"
                class="inline-grid h-11 min-w-14 place-items-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand dark:focus-visible:outline-glow-400"
              >
                <span class="relative block h-7 w-12 rounded-full transition" [class]="annual() ? 'bg-brand' : 'bg-slate-500 dark:bg-slate-600'">
                  <span class="absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform" [class.translate-x-5]="annual()"></span>
                </span>
              </button>
              <span class="text-sm font-medium" [class]="annual() ? 'text-navy-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'">Yearly</span>
              @if (freeText()) { <span class="zp-badge" data-testid="pricing-free-badge">{{ freeText() }}</span> }
            </div>

            <div class="inline-flex overflow-hidden rounded-lg border border-line-light dark:border-line-dark" role="group" aria-label="Currency" data-testid="pricing-currency">
              @for (c of currencies; track c.code) {
                <button type="button" class="min-h-11 px-4 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand dark:focus-visible:outline-glow-400"
                        [class]="pricing.currency() === c.code ? 'bg-brand text-white dark:bg-glow-400 dark:text-navy-900' : 'bg-white text-slate-700 hover:bg-slate-100 dark:bg-navy-900 dark:text-slate-300 dark:hover:bg-white/10'"
                        [attr.aria-pressed]="pricing.currency() === c.code" [attr.data-testid]="'pricing-currency-' + c.code.toLowerCase()" (click)="pricing.setCurrency(c.code)">{{ c.label }}</button>
              }
            </div>
          </div>
        </div>

        @if (pricing.status() === 'failed') {
          <div class="mx-auto mt-6 flex max-w-2xl flex-wrap items-center justify-center gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-400/50 dark:bg-amber-950/40 dark:text-amber-200" role="alert" data-testid="pricing-error">
            <span>We could not load the latest prices ({{ pricing.failure() }}). These are our standard prices and may be out of date.</span>
            <button type="button" class="zp-btn zp-btn-secondary zp-btn-sm" data-testid="pricing-retry" (click)="pricing.retry()">Try again</button>
          </div>
        } @else if (pricing.status() === 'loading') {
          <p class="mt-6 text-center text-sm text-slate-600 dark:text-slate-400" role="status" data-testid="pricing-checking">Checking the latest prices…</p>
        }

        <div class="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5" [attr.aria-busy]="pricing.status() === 'loading'" [attr.data-live]="pricing.live()" data-testid="pricing-cards">
          @for (card of cards(); track card.code) {
            <div class="zp-card flex flex-col !p-5" [class]="card.popular ? 'border-brand ring-1 ring-brand dark:border-glow-400 dark:ring-glow-400 dark:shadow-glow-sm' : ''" [attr.data-testid]="'plan-card-' + card.code">
              <div class="flex items-center justify-between gap-2">
                <h3 class="text-xl font-semibold">{{ card.name }}</h3>
                @if (card.popular) { <span class="zp-badge">Most popular</span> }
              </div>
              <p class="mt-1 min-h-10 text-sm text-slate-700 dark:text-slate-300">{{ card.description }}</p>
              <p class="mt-5 flex flex-wrap items-baseline gap-x-1">
                @if (card.price === null) {
                  <span class="font-display text-3xl font-bold text-navy-900 dark:text-white" [attr.data-testid]="'plan-price-' + card.code">Talk to us</span>
                } @else {
                  <span class="font-display text-3xl font-bold text-navy-900 dark:text-white" [attr.data-testid]="'plan-price-' + card.code">{{ card.price }}</span>
                  <span class="text-sm text-slate-600 dark:text-slate-400">{{ card.per }}</span>
                }
              </p>
              <ul class="mt-5 flex-1 space-y-2.5 text-sm">
                @for (f of card.features; track f) {
                  <li class="flex gap-2">
                    <lucide-icon [img]="Check" [size]="16" class="mt-0.5 shrink-0 text-brand dark:text-glow-400" aria-hidden="true" />
                    <span>{{ f }}</span>
                  </li>
                }
              </ul>
              <a
                [routerLink]="card.quoteOnly ? '/contact' : onboardingUrl"
                [queryParams]="card.quoteOnly ? null : card.query"
                class="zp-btn mt-6 w-full"
                [class]="card.popular ? 'zp-btn-primary' : 'zp-btn-secondary'"
                [attr.data-testid]="'plan-cta-' + card.code"
              >{{ card.quoteOnly ? 'Talk to us' : 'Start free trial' }}</a>
            </div>
          }
        </div>

        @if (full()) {
          <div class="mx-auto mt-16 max-w-4xl" aria-labelledby="builder-heading" role="region">
            <h2 id="builder-heading" class="text-center text-2xl font-bold sm:text-3xl">Build your own</h2>
            <p class="mx-auto mt-3 max-w-2xl text-center text-slate-700 dark:text-slate-300">Start from a plan or from nothing, then add the modules, branches, staff and messages you need. The price below is worked out for exactly what you pick.</p>

            <div class="mt-8">
              @if (pricing.live()) {
                <zp-plan-builder theme="public" prefix="pb" [catalog]="pricing.catalog()" [(selection)]="selection" [quoteFn]="quoteFn()" [showInterval]="false" (quoted)="quoted.set($event)" />
                <div class="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line-light bg-white p-5 dark:border-line-dark dark:bg-navy-900/60">
                  <p class="text-sm text-slate-700 dark:text-slate-300">
                    @if (quoted().quote; as q) { <span>{{ describe() }}: <strong class="text-navy-900 dark:text-white" data-testid="builder-summary-total">{{ money(q) }}</strong></span> }
                    @else { <span>Choose what you need and the price appears here.</span> }
                  </p>
                  <a [routerLink]="onboardingUrl" [queryParams]="builderQuery()" class="zp-btn zp-btn-primary" data-testid="builder-start">Start free trial</a>
                </div>
              } @else if (pricing.status() === 'failed') {
                <div class="rounded-2xl border border-line-light bg-white p-5 text-center text-sm text-slate-700 dark:border-line-dark dark:bg-navy-900/60 dark:text-slate-300" role="alert" data-testid="builder-unavailable">
                  <p>The builder needs the live prices to work out your price, and they could not be loaded.</p>
                  <button type="button" class="zp-btn zp-btn-secondary mt-3" data-testid="builder-retry" (click)="pricing.retry()">Try again</button>
                </div>
              } @else {
                <p class="rounded-2xl border border-line-light bg-white p-5 text-center text-sm text-slate-600 dark:border-line-dark dark:bg-navy-900/60 dark:text-slate-400" role="status" data-testid="builder-loading">Loading the live prices for the builder…</p>
              }
            </div>
          </div>
        }

        @if (!full()) {
          <p class="mt-8 text-center"><a routerLink="/pricing" class="zp-btn zp-btn-ghost">See every plan and build your own</a></p>
        }
        <p class="mt-4 text-center text-xs text-slate-600 dark:text-slate-400">
          Prices exclude taxes. A company that registers in Nigeria pays in naira; everywhere else it pays in US dollars. Yearly is paid once a year.
          @if (!pricing.live() && pricing.status() !== 'failed') { <span data-testid="pricing-standard-note"> Standard prices shown; the live prices load when the page opens.</span> }
        </p>
      </div>
    </section>
  `
})
export class PricingPreviewComponent {
  readonly full = input(false);

  protected readonly pricing = inject(PublicPricingService);
  private readonly api = inject(PricingApi);

  protected readonly onboardingUrl = REGISTER_URL;
  protected readonly Check = Check;
  protected readonly currencies: readonly { code: PricingCurrency; label: string }[] = [{ code: 'NGN', label: '₦ NGN' }, { code: 'USD', label: '$ USD' }];

  protected readonly annual = computed(() => this.pricing.interval() === 'Yearly');
  protected readonly freeText = computed(() => monthsFreeText(this.pricing.catalog().monthsFree));

  /** What the builder is building. It starts from nothing so that adding a module visibly adds to the price. */
  protected readonly selection = signal<PlanSelectionDto>(newSelection(CUSTOM_PLAN_CODE, this.pricing.interval()));
  protected readonly quoted = signal<BuilderQuote>({ quote: null, state: 'idle', selection: this.selection() });
  protected readonly quoteFn = computed(() => {
    const currency = this.pricing.currency();
    return (s: PlanSelectionDto) => this.api.publicQuote(s, currency);
  });

  protected readonly cards = computed<readonly Card[]>(() => {
    const catalog = this.pricing.catalog();
    const yearly = this.annual();
    const popular = catalog.plans.some((p) => p.code === POPULAR_PLAN) ? POPULAR_PLAN : null;
    return tierList(catalog).map((p): Card => {
      const minor = yearly ? p.yearlyMinor : p.monthlyMinor;
      return {
        code: p.code, name: p.name, description: p.description, quoteOnly: p.quoteOnly, popular: p.code === popular,
        price: p.quoteOnly || minor === null ? null : formatMinor(minor, catalog.currencyCode),
        per: yearly ? '/ year' : '/ month',
        features: tierFeatures(catalog, p.code),
        query: selectionToQuery(newSelection(p.code, this.pricing.interval()))
      };
    });
  });

  constructor() {
    // The live list is asked for in the browser only, after the first render, so the prerendered page and the page the browser takes over are the same.
    afterNextRender(() => this.pricing.ensure());
    // The builder follows the page's Monthly / Yearly switch (it has none of its own here).
    effect(() => {
      const interval = this.pricing.interval();
      untracked(() => this.selection.update((s) => (s.interval === interval ? s : { ...s, interval })));
    });
  }

  protected toggleInterval(): void {
    this.pricing.interval.set(this.annual() ? 'Monthly' : 'Yearly');
  }

  protected builderQuery(): Record<string, string> {
    return selectionToQuery(tidySelection(this.selection(), this.pricing.catalog()));
  }

  protected describe(): string {
    return describeSelection(this.quoted().selection, this.pricing.catalog());
  }

  protected money(q: QuoteDto): string {
    return `${formatMinor(q.periodMinor, q.currencyCode)} a ${q.interval === 'Yearly' ? 'year' : 'month'}`;
  }
}
