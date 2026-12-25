import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { CUSTOM_PLAN_CODE, PlanSelectionDto, PricingCatalogDto, PricingCurrency, QuoteAppliesAt, QuoteDto, isPricingCurrency } from '../../core/models/pricing.model';
import { SubscriptionDto } from '../../core/models/subscription.model';
import { BuilderQuote, PlanBuilderComponent } from '../../core/pricing/plan-builder.component';
import {
  describeSelection, formatMinor, isSellablePlan, monthsFreeText, newSelection, selectionsEqual, tidySelection, tierFeatures, tierList
} from '../../core/pricing/pricing.logic';
import { toApiError } from '../../core/services/api.util';
import { PricingApi } from '../../core/services/pricing.services';
import { ConfirmService, ToastService } from '../../shared/ui/feedback';

type Interval = 'Monthly' | 'Yearly';

interface TierCard {
  readonly code: string;
  readonly name: string;
  readonly description: string;
  readonly quoteOnly: boolean;
  readonly price: string | null;
  readonly features: readonly string[];
  readonly current: boolean;
}

/**
 * Changing the plan from the Subscription screen: the ready-made plans, and "Customise" (the same builder as the pricing page, priced by the company's own quote).
 * Every price on this screen is read from the server: the plan list and rate card in the company's currency, and a quote (with when it would start and whether the
 * company's limits allow it) before anything is confirmed. A change is applied with a fresh idempotency key for each attempt.
 */
@Component({
  selector: 'zp-plan-change',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PlanBuilderComponent, RouterLink],
  template: `
    <section id="plans" class="mb-6" aria-labelledby="plans-heading">
      <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="plans-heading" class="text-lg font-semibold">Change your plan</h2>
        @if (catalog()) {
          <div class="inline-flex overflow-hidden rounded-lg border border-ink/20" role="group" aria-label="How often you pay" data-testid="plan-interval">
            <button type="button" class="min-h-11 px-4 text-sm font-semibold" [class]="interval() === 'Monthly' ? 'bg-primary text-on-primary' : 'bg-panel text-ink hover:bg-ink/10'"
                    [attr.aria-pressed]="interval() === 'Monthly'" data-testid="plan-interval-monthly" (click)="interval.set('Monthly')">Monthly</button>
            <button type="button" class="min-h-11 border-l border-ink/20 px-4 text-sm font-semibold" [class]="interval() === 'Yearly' ? 'bg-primary text-on-primary' : 'bg-panel text-ink hover:bg-ink/10'"
                    [attr.aria-pressed]="interval() === 'Yearly'" data-testid="plan-interval-yearly" (click)="interval.set('Yearly')">Yearly@if (freeText()) { <span> · {{ freeText() }}</span> }</button>
          </div>
        }
      </div>

      @if (error()) { <p class="sys-alert sys-alert-danger mb-3" role="alert" data-testid="plan-change-error">{{ error() }}</p> }

      @if (loadError()) {
        <div class="app-card space-y-2" role="alert" data-testid="plans-load-error">
          <p class="sys-alert sys-alert-danger">{{ loadError() }}</p>
          <button type="button" class="btn-outline" data-testid="plans-retry" (click)="load()">Try again</button>
        </div>
      } @else if (catalog(); as c) {
        <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" data-testid="plan-cards">
          @for (p of cards(); track p.code) {
            <article class="app-card flex flex-col" [class.ring-2]="p.current" [class.ring-primary]="p.current" [attr.data-testid]="'plan-' + p.code">
              <h3 class="text-lg font-bold">{{ p.name }}</h3>
              <p class="text-sm text-ink/80">{{ p.description }}</p>
              <p class="mt-2 text-2xl font-bold" [attr.data-testid]="'plan-price-' + p.code">
                @if (p.price === null) { Talk to us } @else { {{ p.price }}<span class="text-sm font-normal text-ink/70"> / {{ interval() === 'Yearly' ? 'year' : 'month' }}</span> }
              </p>
              <ul class="mt-2 flex-1 space-y-0.5 text-sm">
                @for (f of p.features; track f) { <li>&#10003; {{ f }}</li> }
              </ul>
              @if (canManage()) {
                @if (p.quoteOnly) { <a routerLink="/contact" class="btn-outline mt-3 !min-h-11" [attr.data-testid]="'choose-' + p.code">Talk to us</a> }
                @else if (p.current) { <p class="mt-3 text-center text-sm font-semibold" [attr.data-testid]="'current-' + p.code">Your plan</p> }
                @else { <button type="button" class="btn-primary mt-3 !min-h-11" [attr.data-testid]="'choose-' + p.code" [disabled]="busy()" (click)="choose(p)">{{ actionLabel(p) }}</button> }
              }
            </article>
          }
        </div>

        @if (canManage()) {
          <div class="mt-4">
            <button type="button" class="btn-outline !min-h-11" data-testid="customise-open" [attr.aria-expanded]="customising()" aria-controls="customise-panel" (click)="toggleCustomise()">
              {{ customising() ? 'Close the builder' : 'Customise: add branches, staff, messages or modules' }}
            </button>
          </div>
          @if (customising()) {
            <div id="customise-panel" class="app-card mt-3" data-testid="customise-panel">
              @if (currentOutOfCatalogue()) {
                <p class="mb-3 text-sm text-ink/80" data-testid="customise-legacy">Your current plan is no longer sold, so the builder starts from nothing. Pick a plan or modules and see what it would cost before you confirm.</p>
              }
              <zp-plan-builder theme="app" prefix="cs" [catalog]="c" [(selection)]="selection" [quoteFn]="quoteFn" [showInterval]="false" [disabled]="busy()" (quoted)="quoted.set($event)" />
              <div class="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p class="text-sm text-ink/80" data-testid="customise-summary">{{ summaryText() }}</p>
                <button type="button" class="btn-primary" data-testid="customise-apply" [disabled]="!canApply()" (click)="applyCustom()">Apply this plan</button>
              </div>
            </div>
          }
        }
      } @else {
        <p class="text-sm text-ink/70" role="status" data-testid="plans-loading">Loading the plans…</p>
      }
    </section>
  `
})
export class PlanChangeComponent implements OnInit {
  readonly sub = input.required<SubscriptionDto>();
  readonly canManage = input(false);
  /** The change went through: the screen reads everything again (the banner, the menu and the modules follow the new plan). */
  readonly changed = output<void>();

  private readonly api = inject(PricingApi);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);

  protected readonly catalog = signal<PricingCatalogDto | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly customising = signal(false);
  protected readonly interval = signal<Interval>('Monthly');
  protected readonly selection = signal<PlanSelectionDto>(newSelection(CUSTOM_PLAN_CODE));
  protected readonly quoted = signal<BuilderQuote>({ quote: null, state: 'idle', selection: newSelection(CUSTOM_PLAN_CODE) });

  protected readonly currency = computed<PricingCurrency>(() => (isPricingCurrency(this.sub().currencyCode) ? (this.sub().currencyCode as PricingCurrency) : 'USD'));
  protected readonly freeText = computed(() => monthsFreeText(this.catalog()?.monthsFree ?? 0));
  protected readonly quoteFn = (s: PlanSelectionDto) => this.api.companyQuote(s);

  /** What the company has now, as a selection the builder can start from. Null for a subscription from before plan selections. */
  private readonly current = computed(() => this.sub().selection);

  protected readonly cards = computed<readonly TierCard[]>(() => {
    const c = this.catalog();
    if (!c) return [];
    const s = this.sub();
    const own = this.current();
    const yearly = this.interval() === 'Yearly';
    return tierList(c).map((p): TierCard => {
      const minor = yearly ? p.yearlyMinor : p.monthlyMinor;
      return {
        code: p.code, name: p.name, description: p.description, quoteOnly: p.quoteOnly,
        price: p.quoteOnly || minor === null ? null : formatMinor(minor, c.currencyCode),
        features: tierFeatures(c, p.code),
        // "Your plan" only when nothing is waiting and the company really is on this tier as it is sold: same tier, same interval, no extras. A company on its free trial is on
        // its plan too (the server refuses a change to what a company already has, so there is nothing to press; paying for it starts from the payment section).
        current: own !== null && own.planCode === p.code && own.interval === this.interval() && own.extraBranches === 0 && own.extraStaffPacks === 0 && own.messagePacks === 0
          && own.modules.length === 0 && (s.status === 'Active' || s.status === 'Trialing') && s.pendingSelection === null && s.pendingPlan === null
      };
    });
  });

  protected readonly currentOutOfCatalogue = computed(() => {
    const c = this.catalog();
    const own = this.current();
    return c !== null && own !== null && !isSellablePlan(c, own.planCode);
  });

  /** The server's quote is what is shown; nothing is worked out here. */
  protected readonly summaryText = computed(() => {
    const view = this.quoted();
    const c = this.catalog();
    if (!view.quote || !c) return 'Choose what you need and the price appears here.';
    return `${describeSelection(view.selection, c)}: ${formatMinor(view.quote.periodMinor, view.quote.currencyCode)} a ${view.quote.interval === 'Yearly' ? 'year' : 'month'}.`;
  });

  protected readonly canApply = computed(() => {
    const view = this.quoted();
    const c = this.catalog();
    if (!c || this.busy() || view.state !== 'ready' || !view.quote) return false;
    // The price on screen must be the price of what is picked now: a tick made a moment ago has no answer yet, and applying then would apply the earlier choice.
    if (!selectionsEqual(view.selection, tidySelection(this.selection(), c))) return false;
    if (view.quote.problems && view.quote.problems.length > 0) return false;
    // Nothing to apply when the builder shows what the company has now.
    const own = this.current();
    return own === null || !selectionsEqual(view.selection, tidySelection(own, c));
  });

  constructor() {
    // The builder follows the screen's Monthly / Yearly switch (it carries none of its own here).
    effect(() => {
      const interval = this.interval();
      untracked(() => this.selection.update((s) => (s.interval === interval ? s : { ...s, interval })));
    });
  }

  ngOnInit(): void {
    this.interval.set(this.sub().interval);
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loadError.set(null);
    try {
      this.catalog.set(await firstValueFrom(this.api.catalog(this.currency())));
    } catch (err) {
      this.loadError.set(toApiError(err).message);
    }
  }

  protected actionLabel(p: TierCard): string {
    const s = this.sub();
    if (s.status !== 'Active' && s.status !== 'Trialing') return `Subscribe to ${p.name}`;
    return `Choose ${p.name}`;
  }

  protected toggleCustomise(): void {
    if (this.customising()) { this.customising.set(false); return; }
    const c = this.catalog();
    const own = this.current();
    // Start from what the company has now when that is something the catalogue sells; otherwise from nothing.
    const start = c && own && isSellablePlan(c, own.planCode) ? tidySelection(own, c) : newSelection(CUSTOM_PLAN_CODE);
    this.selection.set({ ...start, interval: this.interval() });
    this.customising.set(true);
  }

  protected async choose(p: TierCard): Promise<void> {
    await this.review(newSelection(p.code, this.interval()), p.name);
  }

  protected async applyCustom(): Promise<void> {
    const c = this.catalog();
    if (!c || !this.canApply()) return;
    await this.review(this.quoted().selection, describeSelection(this.quoted().selection, c));
  }

  /** Asks the server what the change would do, tells the person in plain words and, once they confirm, applies it. */
  private async review(selection: PlanSelectionDto, title: string): Promise<void> {
    this.error.set(null);
    this.busy.set(true);
    let quote: QuoteDto;
    try {
      quote = await firstValueFrom(this.api.companyQuote(selection));
    } catch (err) {
      this.error.set(toApiError(err).message);
      this.busy.set(false);
      return;
    }
    this.busy.set(false);
    if (quote.problems && quote.problems.length > 0) { this.error.set(quote.problems.join(' ')); return; }

    const price = `${formatMinor(quote.periodMinor, quote.currencyCode)} a ${quote.interval === 'Yearly' ? 'year' : 'month'}`;
    // What the server says to know before choosing (for example that an agreed price would be replaced by the list price) is told before the person confirms.
    const warned = (quote.warnings ?? []).map((w) => ` ${w}`).join('');
    const ok = await this.confirm.ask({ title: `Move to ${title}?`, message: `${price}. ${this.when(quote.appliesAt ?? null)}${warned}`, confirmLabel: 'Confirm' });
    if (!ok) return;

    this.busy.set(true);
    const before = this.current();
    try {
      const after = await firstValueFrom(this.api.changeSelection(selection));
      // A payment that is declined leaves the company as it was and answers with the subscription unchanged: say so, never "done".
      const unchanged = before !== null && after.selection !== null && selectionsEqual(after.selection, before) && after.pendingSelection === null;
      if (unchanged) {
        this.error.set('That change was not made, so your plan is as it was. If a payment was needed, check your payment method and try again.');
      } else {
        this.toast.success(`Plan: ${title}.`);
        this.customising.set(false);
      }
      this.changed.emit();
    } catch (err) {
      this.error.set(toApiError(err).message);
      this.changed.emit(); // the screen reads the server's state again, whatever happened
    } finally { this.busy.set(false); }
  }

  private when(at: QuoteAppliesAt | null): string {
    switch (at) {
      case 'trial': return 'It is free while your trial lasts. Nothing is charged today.';
      case 'renewal': return 'It starts at the end of your current period. Nothing is charged today.';
      case 'now': return 'It starts now, and the new period is charged to your saved payment method today.';
      default: return '';
    }
  }
}
