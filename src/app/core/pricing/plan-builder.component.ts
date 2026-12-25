import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, model, output, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Observable, catchError, debounceTime, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';
import {
  CUSTOM_PLAN_CODE, PlanSelectionDto, PricingCatalogDto, QuoteAppliesAt, QuoteDto, SELECTION_LIMITS
} from '../models/pricing.model';
import { MODULE_LABELS } from '../models/reference-data';
import { FeatureCode } from '../models/rbac.model';
import { toApiError } from '../services/api.util';
import { MESSAGING_MODULE, formatMinor, limitsText, monthsFreeText, planModules, tidySelection } from './pricing.logic';

/** The look of the builder: it sits on the public site (the ZestNovaForge scales and `dark:`) and in the signed-in application (the company's own colour tokens), which must not be mixed. */
export type BuilderTheme = 'public' | 'app';

interface Look {
  readonly panel: string; readonly heading: string; readonly body: string; readonly muted: string; readonly accent: string;
  readonly primary: string; readonly secondary: string; readonly optionOn: string; readonly optionOff: string; readonly qty: string;
  readonly alert: string; readonly rule: string; readonly segOn: string; readonly segOff: string; readonly focus: string;
}

const LOOKS: Readonly<Record<BuilderTheme, Look>> = {
  public: {
    panel: 'rounded-2xl border border-line-light bg-white p-5 shadow-card dark:border-line-dark dark:bg-navy-900/60 dark:shadow-none',
    heading: 'text-navy-900 dark:text-white', body: 'text-slate-700 dark:text-slate-300', muted: 'text-slate-600 dark:text-slate-400', accent: 'text-brand-700 dark:text-glow-400',
    primary: 'zp-btn zp-btn-primary', secondary: 'zp-btn zp-btn-secondary',
    optionOn: 'border-brand bg-brand-50 dark:border-glow-400 dark:bg-glow-400/10', optionOff: 'border-line-light bg-white dark:border-line-dark dark:bg-navy-900/40',
    qty: 'h-11 w-16 rounded-lg border border-line-light bg-white text-center text-navy-900 dark:border-line-dark dark:bg-navy-900 dark:text-white',
    alert: 'rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900 dark:border-red-400/50 dark:bg-red-950/40 dark:text-red-200',
    rule: 'border-line-light dark:border-line-dark',
    segOn: 'bg-brand text-white dark:bg-glow-400 dark:text-navy-900', segOff: 'bg-white text-slate-700 hover:bg-slate-100 dark:bg-navy-900 dark:text-slate-300 dark:hover:bg-white/10',
    focus: 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand dark:focus-visible:outline-glow-400'
  },
  app: {
    panel: 'app-card', heading: 'text-ink', body: 'text-ink/80', muted: 'text-ink/70', accent: 'text-ink',
    primary: 'btn-primary', secondary: 'btn-outline',
    optionOn: 'border-primary bg-primary/10', optionOff: 'border-ink/15 bg-panel',
    qty: 'app-input h-11 w-16 text-center', alert: 'sys-alert sys-alert-danger', rule: 'border-ink/15',
    segOn: 'bg-primary text-on-primary', segOff: 'bg-panel text-ink hover:bg-ink/10',
    focus: 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'
  }
};

type QuoteState = 'idle' | 'loading' | 'ready' | 'error';

/** What the builder tells its page about the price it is showing, so the page can enable its own button and show its own summary. */
export interface BuilderQuote { readonly quote: QuoteDto | null; readonly state: QuoteState; readonly selection: PlanSelectionDto }

interface ModuleRow {
  readonly key: string;
  readonly name: string;
  readonly description: string;
  readonly priceText: string;
  readonly state: 'included' | 'selected' | 'open' | 'soon';
}

interface Stepper {
  readonly field: 'extraBranches' | 'extraStaffPacks' | 'messagePacks';
  readonly label: string;
  readonly hint: string;
  readonly priceText: string;
  readonly value: number;
  readonly max: number;
}

const APPLIES: Readonly<Record<QuoteAppliesAt, string>> = {
  now: 'This starts now, and the new period is charged to your saved payment method today.',
  renewal: 'This starts at the end of your current period. Nothing is charged today.',
  trial: 'Free while your trial lasts. Nothing is charged today.'
};

/**
 * "Build your own", and extras on a tier: choose a starting point (a ready-made tier, or nothing), tick the modules you want, add branches, staff packs and
 * message packs, and see the price the SERVER works out for exactly that (the breakdown is the server's answer, asked for a moment after the last change).
 *
 * The same builder is used on the public pricing page, at registration and on the Subscription screen; each page passes the call that prices a selection
 * (anonymous, or the company's own), so this component knows nothing about who is asking. It never works out a price itself (Hard stop 2).
 * Lives in core/ because the public site and the application may share core/ and nothing else.
 */
@Component({
  selector: 'zp-plan-builder',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-6" [attr.data-testid]="prefix() + '-builder'">
      <fieldset class="min-w-0">
        <legend class="text-sm font-semibold" [class]="look().heading">1. Start from</legend>
        <div class="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3" role="radiogroup" [attr.aria-label]="'Starting point'">
          @for (o of starts(); track o.code) {
            <label class="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-sm"
                   [class]="selection().planCode === o.code ? look().optionOn : look().optionOff" [attr.data-testid]="prefix() + '-start-' + o.code">
              <input type="radio" class="h-4 w-4 shrink-0" [name]="prefix() + '-start'" [value]="o.code" [checked]="selection().planCode === o.code" [disabled]="disabled()" (change)="start(o.code)" />
              <span class="min-w-0">
                <span class="block font-semibold" [class]="look().heading">{{ o.name }}</span>
                <span class="block text-xs" [class]="look().muted">{{ o.priceText }}</span>
              </span>
            </label>
          }
        </div>
      </fieldset>

      @if (showInterval()) {
        <div>
          <p class="text-sm font-semibold" [class]="look().heading" [attr.id]="prefix() + '-interval-label'">2. How often you pay</p>
          <div class="mt-2 inline-flex overflow-hidden rounded-lg border" [class]="look().rule" role="group" [attr.aria-labelledby]="prefix() + '-interval-label'">
            <button type="button" class="min-h-11 px-4 text-sm font-semibold" [class]="(selection().interval === 'Monthly' ? look().segOn : look().segOff) + ' ' + look().focus"
                    [attr.aria-pressed]="selection().interval === 'Monthly'" [disabled]="disabled()" [attr.data-testid]="prefix() + '-interval-monthly'" (click)="setInterval('Monthly')">Monthly</button>
            <button type="button" class="min-h-11 border-l px-4 text-sm font-semibold" [class]="(selection().interval === 'Yearly' ? look().segOn : look().segOff) + ' ' + look().rule + ' ' + look().focus"
                    [attr.aria-pressed]="selection().interval === 'Yearly'" [disabled]="disabled()" [attr.data-testid]="prefix() + '-interval-yearly'" (click)="setInterval('Yearly')">Yearly@if (freeText()) { <span> · {{ freeText() }}</span> }</button>
          </div>
        </div>
      }

      <fieldset class="min-w-0">
        <legend class="text-sm font-semibold" [class]="look().heading">{{ showInterval() ? '3' : '2' }}. Add branches, staff and messages</legend>
        <ul class="mt-2 grid gap-3 sm:grid-cols-3">
          @for (s of steppers(); track s.field) {
            <li class="rounded-xl border p-3" [class]="look().rule" [attr.data-testid]="prefix() + '-extra-' + s.field">
              <p class="text-sm font-medium" [class]="look().heading" [attr.id]="prefix() + '-' + s.field + '-label'">{{ s.label }}</p>
              <p class="text-xs" [class]="look().muted">{{ s.hint }} · {{ s.priceText }}</p>
              <div class="mt-2 flex items-center gap-2" role="group" [attr.aria-labelledby]="prefix() + '-' + s.field + '-label'">
                <button type="button" class="inline-grid h-11 w-11 place-items-center rounded-lg border text-lg font-semibold" [class]="look().rule + ' ' + look().heading + ' ' + look().focus"
                        [disabled]="disabled() || s.value <= 0" [attr.aria-label]="'One fewer: ' + s.label" [attr.data-testid]="prefix() + '-' + s.field + '-minus'" (click)="bump(s.field, -1)">&minus;</button>
                <input type="number" inputmode="numeric" min="0" [max]="s.max" step="1" [value]="s.value" [class]="look().qty + ' ' + look().focus" [disabled]="disabled()"
                       [attr.aria-labelledby]="prefix() + '-' + s.field + '-label'" [attr.data-testid]="prefix() + '-' + s.field + '-input'" (change)="typed(s.field, $event)" />
                <button type="button" class="inline-grid h-11 w-11 place-items-center rounded-lg border text-lg font-semibold" [class]="look().rule + ' ' + look().heading + ' ' + look().focus"
                        [disabled]="disabled() || s.value >= s.max" [attr.aria-label]="'One more: ' + s.label" [attr.data-testid]="prefix() + '-' + s.field + '-plus'" (click)="bump(s.field, 1)">+</button>
              </div>
            </li>
          }
        </ul>
      </fieldset>

      <fieldset class="min-w-0">
        <legend class="text-sm font-semibold" [class]="look().heading">{{ showInterval() ? '4' : '3' }}. Modules</legend>
        <p class="text-xs" [class]="look().muted">A module your starting point already has is ticked and cannot be added twice.</p>
        <ul class="mt-2 grid gap-2 sm:grid-cols-2" data-testid="builder-modules">
          @for (m of moduleRows(); track m.key) {
            <li>
              <label class="flex min-h-12 items-start gap-3 rounded-xl border px-3 py-2 text-sm" [class]="(m.state === 'selected' || m.state === 'included' ? look().optionOn : look().optionOff) + (m.state === 'open' || m.state === 'selected' ? ' cursor-pointer' : ' cursor-not-allowed')"
                     [attr.data-testid]="prefix() + '-module-' + m.key" [attr.data-state]="m.state">
                <input type="checkbox" class="mt-1 h-4 w-4 shrink-0" [checked]="m.state === 'included' || m.state === 'selected'" [disabled]="disabled() || m.state === 'included' || m.state === 'soon'"
                       [attr.aria-describedby]="prefix() + '-module-' + m.key + '-note'" (change)="toggleModule(m.key)" />
                <span class="min-w-0">
                  <span class="block font-medium" [class]="look().heading">{{ m.name }}</span>
                  @if (m.description) { <span class="block text-xs" [class]="look().muted">{{ m.description }}</span> }
                  <span class="block text-xs" [class]="look().muted" [attr.id]="prefix() + '-module-' + m.key + '-note'">{{ m.priceText }}</span>
                </span>
              </label>
            </li>
          }
        </ul>
      </fieldset>

      <section [class]="look().panel" aria-live="polite" [attr.aria-busy]="state() === 'loading'" [attr.data-testid]="prefix() + '-quote'" [attr.data-state]="state()">
        <h3 class="text-sm font-semibold" [class]="look().heading">Your price</h3>
        @if (quote(); as q) {
          <table class="mt-2 w-full text-sm" [class]="look().body" [attr.data-testid]="prefix() + '-lines'">
            <caption class="sr-only">What you pay for, line by line</caption>
            <tbody>
              @for (l of q.lines; track $index) {
                <tr class="border-b" [class]="look().rule">
                  <th scope="row" class="py-1.5 pr-2 text-left font-normal">{{ l.label }}@if (l.quantity > 1) { <span [class]="look().muted"> × {{ l.quantity }}</span> }</th>
                  <td class="py-1.5 text-right tabular-nums">{{ money(l.totalMinor, q.currencyCode) }}</td>
                </tr>
              }
            </tbody>
          </table>
          <p class="mt-3 flex flex-wrap items-baseline justify-between gap-x-3" [class]="look().heading">
            <span class="text-sm font-semibold">{{ q.interval === 'Yearly' ? 'Total a year' : 'Total a month' }}</span>
            <span class="font-display text-2xl font-bold tabular-nums" [attr.data-testid]="prefix() + '-total'" [class]="look().accent">{{ money(q.periodMinor, q.currencyCode) }}</span>
          </p>
          @if (q.interval === 'Yearly' && q.yearlySavingMinor > 0) {
            <p class="text-sm font-medium" [class]="look().accent" [attr.data-testid]="prefix() + '-saving'">{{ monthsFree(q.monthsFree) }}: you save {{ money(q.yearlySavingMinor, q.currencyCode) }} on a year of monthly payments.</p>
          } @else if (q.interval === 'Monthly' && q.monthsFree > 0) {
            <p class="text-sm" [class]="look().muted">Pay yearly and get {{ monthsFree(q.monthsFree).toLowerCase() }}.</p>
          }
          <p class="mt-2 text-xs" [class]="look().muted" [attr.data-testid]="prefix() + '-limits'">Includes {{ limitSentence(q) }}.</p>
          @if (q.appliesAt) { <p class="mt-2 text-sm" [class]="look().body" [attr.data-testid]="prefix() + '-applies'">{{ applies(q.appliesAt) }}</p> }
          @if (q.warnings && q.warnings.length) {
            <ul class="mt-2 space-y-1 text-sm" [class]="look().body" [attr.data-testid]="prefix() + '-warnings'">
              @for (w of q.warnings; track w) { <li>{{ w }}</li> }
            </ul>
          }
          @if (q.problems && q.problems.length) {
            <ul class="mt-2 space-y-1" [attr.data-testid]="prefix() + '-problems'" role="alert">
              @for (p of q.problems; track p) { <li [class]="look().alert">{{ p }}</li> }
            </ul>
          }
        } @else if (state() === 'loading' || state() === 'idle') {
          <p class="mt-2 text-sm" [class]="look().muted" role="status">Working out your price…</p>
        }
        @if (state() === 'error') {
          <div class="mt-2 space-y-2" role="alert" [attr.data-testid]="prefix() + '-error'">
            <p [class]="look().alert">{{ error() }}</p>
            <button type="button" [class]="look().secondary" [attr.data-testid]="prefix() + '-retry'" (click)="retry()">Try again</button>
          </div>
        } @else if (state() === 'loading' && quote()) {
          <p class="mt-2 text-xs" [class]="look().muted" role="status">Updating…</p>
        }
      </section>
    </div>
  `
})
export class PlanBuilderComponent {
  /** The live price list the builder offers: tiers to start from, the modules and what an extra costs. */
  readonly catalog = input.required<PricingCatalogDto>();
  /** The selection being built, two-way. */
  readonly selection = model.required<PlanSelectionDto>();
  /** Prices a selection with the server (the public quote for a visitor, the company's own quote when signed in). A new function prices again. */
  readonly quoteFn = input.required<(selection: PlanSelectionDto) => Observable<QuoteDto>>();
  readonly theme = input<BuilderTheme>('app');
  /** Whether the Monthly / Yearly switch is part of the builder (the public page has its own switch at the top). */
  readonly showInterval = input(true);
  readonly disabled = input(false);
  /** A name for the test ids when a page holds more than one builder. */
  readonly prefix = input('pb');
  /** Tell the page what is being shown, so it can enable its own button. */
  readonly quoted = output<BuilderQuote>();

  private readonly destroyRef = inject(DestroyRef);
  private readonly attempt = signal(0);

  protected readonly quote = signal<QuoteDto | null>(null);
  protected readonly state = signal<QuoteState>('idle');
  protected readonly error = signal('');
  protected readonly look = computed(() => LOOKS[this.theme()]);

  protected readonly freeText = computed(() => monthsFreeText(this.catalog().monthsFree));

  /** The ready-made tiers that can be picked (quote-only ones are "Talk to us"), then "start from nothing". */
  protected readonly starts = computed(() => {
    const c = this.catalog();
    const yearly = this.selection().interval === 'Yearly';
    const tiers = c.plans.filter((p) => !p.quoteOnly && p.monthlyMinor !== null).sort((a, b) => a.sortOrder - b.sortOrder).map((p) => ({
      code: p.code, name: p.name, priceText: `${formatMinor((yearly ? p.yearlyMinor : p.monthlyMinor) ?? 0, c.currencyCode)} a ${yearly ? 'year' : 'month'}`
    }));
    return [...tiers, { code: CUSTOM_PLAN_CODE, name: 'Start from nothing', priceText: `Build your own, from ${formatMinor(c.custom.baseMinor, c.currencyCode)} a month` }];
  });

  protected readonly steppers = computed<readonly Stepper[]>(() => {
    const c = this.catalog();
    const s = this.selection();
    // An extra with no price in this currency is not sold in it: its stepper stays at none and says so.
    const money = (minor: number | null) => (minor === null ? 'Not sold in this currency' : `${formatMinor(minor, c.currencyCode)} a month each`);
    const limit = (minor: number | null, max: number) => (minor === null ? 0 : max);
    const staff = c.extras.staffPack;
    const messages = c.extras.messagePack;
    const canMessage = planModules(c, s.planCode).includes(MESSAGING_MODULE) || s.modules.includes(MESSAGING_MODULE);
    return [
      { field: 'extraBranches', label: 'Extra branches', hint: 'One more place to trade from', priceText: money(c.extras.branch.unitMinor), value: s.extraBranches, max: limit(c.extras.branch.unitMinor, SELECTION_LIMITS.extraBranches) },
      { field: 'extraStaffPacks', label: 'Extra staff packs', hint: staff.size === null ? 'More staff' : `${staff.size} more staff each`, priceText: money(staff.unitMinor), value: s.extraStaffPacks, max: limit(staff.unitMinor, SELECTION_LIMITS.extraStaffPacks) },
      { field: 'messagePacks', label: 'Message packs', hint: !canMessage ? 'Needs the Messaging module: tick it below' : messages.size === null ? 'SMS and WhatsApp messages' : `${messages.size.toLocaleString('en-US')} SMS and WhatsApp messages each`, priceText: money(messages.unitMinor), value: s.messagePacks, max: canMessage ? limit(messages.unitMinor, SELECTION_LIMITS.messagePacks) : 0 }
    ];
  });

  protected readonly moduleRows = computed<readonly ModuleRow[]>(() => {
    const c = this.catalog();
    const s = this.selection();
    const held = new Set(planModules(c, s.planCode));
    const picked = new Set(s.modules);
    const rows: ModuleRow[] = c.modules.map((m) => {
      // A module nothing is built behind is "coming soon"; one with no price here is not sold on its own.
      const unpriced = m.available && m.monthlyMinor === null;
      const state: ModuleRow['state'] = held.has(m.key) ? 'included' : !m.available || unpriced ? 'soon' : picked.has(m.key) ? 'selected' : 'open';
      const priceText = state === 'included' ? 'Included in your starting point' : unpriced ? 'Not sold on its own' : state === 'soon' ? 'Coming soon' : `+${formatMinor(m.monthlyMinor ?? 0, c.currencyCode)} a month`;
      return { key: m.key, name: m.name, description: m.description, priceText, state };
    });
    // A module the starting point holds that the rate card does not list (the till itself) is still shown, ticked and locked.
    for (const key of held) if (!rows.some((r) => r.key === key)) rows.unshift({ key, name: MODULE_LABELS[key as FeatureCode] ?? key, description: '', priceText: 'Included in your starting point', state: 'included' });
    return rows;
  });

  constructor() {
    // The price is asked for a moment after the last change (typing a number or ticking several boxes asks once), and an answer to an older selection is dropped.
    toObservable(computed(() => ({ selection: tidySelection(this.selection(), this.catalog()), fn: this.quoteFn(), attempt: this.attempt() }))).pipe(
      debounceTime(400),
      distinctUntilChanged((a, b) => a.fn === b.fn && a.attempt === b.attempt && JSON.stringify(a.selection) === JSON.stringify(b.selection)),
      switchMap(({ selection, fn }) => fn(selection).pipe(
        map((quote): BuilderQuote => ({ quote, state: 'ready', selection })),
        catchError((e: unknown) => {
          this.error.set(toApiError(e).message);
          return of<BuilderQuote>({ quote: null, state: 'error', selection });
        }),
        startWith<BuilderQuote>({ quote: this.quote(), state: 'loading', selection })
      )),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((view) => {
      this.state.set(view.state);
      if (view.state !== 'loading') this.quote.set(view.quote);
      this.quoted.emit({ quote: view.state === 'loading' ? this.quote() : view.quote, state: view.state, selection: view.selection });
    });
  }

  protected money(minor: number, currency: string): string { return formatMinor(minor, currency); }
  protected monthsFree(n: number): string { return monthsFreeText(n); }
  protected applies(at: QuoteAppliesAt): string { return APPLIES[at]; }

  protected limitSentence(q: QuoteDto): string {
    const parts = limitsText(q.limits).map((t) => t.toLowerCase());
    if (q.limits.monthlyMessageAllowance > 0) parts.push(`${q.limits.monthlyMessageAllowance.toLocaleString('en-US')} paid messages a month`);
    return parts.join(', ');
  }

  protected retry(): void { this.attempt.update((n) => n + 1); }

  protected start(code: string): void {
    this.selection.update((s) => tidySelection({ ...s, planCode: code }, this.catalog()));
  }

  protected setInterval(interval: 'Monthly' | 'Yearly'): void {
    this.selection.update((s) => ({ ...s, interval }));
  }

  protected toggleModule(key: string): void {
    // Tidied after the change: taking Messaging off also takes off the message packs that needed it.
    this.selection.update((s) => tidySelection({ ...s, modules: s.modules.includes(key) ? s.modules.filter((k) => k !== key) : [...s.modules, key] }, this.catalog()));
  }

  protected bump(field: Stepper['field'], by: number): void {
    this.setQty(field, this.selection()[field] + by);
  }

  protected typed(field: Stepper['field'], event: Event): void {
    const input = event.target as HTMLInputElement;
    const value = Number(input.value);
    this.setQty(field, Number.isFinite(value) ? value : 0);
    input.value = String(this.selection()[field]); // a number outside the range or with a fraction is shown as what was kept
  }

  private setQty(field: Stepper['field'], value: number): void {
    const max = SELECTION_LIMITS[field];
    this.selection.update((s) => tidySelection({ ...s, [field]: Math.max(0, Math.min(max, Math.trunc(value))) }, this.catalog()));
  }
}
