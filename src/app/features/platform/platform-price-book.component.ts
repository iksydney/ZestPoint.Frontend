import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { PriceBookDto, PricePair } from '../../core/models/pricing.model';
import { PLATFORM_PERMISSIONS } from '../../core/models/support.model';
import { majorText, monthsFreeText, parseMajor } from '../../core/pricing/pricing.logic';
import { toApiError } from '../../core/services/api.util';
import { PlatformPricingApi } from '../../core/services/pricing.services';
import { PlatformAuthService } from '../../core/services/subscription.services';
import { ToastService } from '../../shared/ui/feedback';
import { StatusBadgeComponent } from '../../shared/ui/ui-kit.components';

/** One editable figure: where it is in the book and what it is called to a person using a screen reader. */
interface Cell { readonly key: string; readonly currency: string; readonly label: string }

const SETTINGS = [
  { key: 'set:yearly', label: 'Months charged for a year', hint: '10 means two months free. Between 1 and 12.' },
  { key: 'set:staff', label: 'Staff in one staff pack', hint: 'How many staff one extra staff pack adds.' },
  { key: 'set:msg', label: 'Messages in one message pack', hint: 'How many paid SMS and WhatsApp messages one pack adds a month.' }
] as const;

/**
 * The price book: every price ZestPoint sells at, by currency. Tier prices, the base of "build your own", each module, an extra branch, a staff pack and a message pack,
 * and the yearly deal. Prices are typed in whole currency units (10000 or 10000.50) and sent as minor units. A running subscription keeps the price it agreed: a new
 * price applies to the next selection a company makes. The server needs the billing right, a written reason for every save, and records who changed what.
 */
@Component({
  selector: 'zp-platform-price-book',
  imports: [FormsModule, StatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!canManage()) {
      <p class="sys-alert sys-alert-warning" role="status" data-testid="pb-no-right">The prices can be seen and changed only by an operator who holds the billing right. Ask an administrator if you need to see them.</p>
    } @else if (loadError()) {
      <div class="space-y-2" role="alert"><p class="sys-alert sys-alert-danger" data-testid="pb-load-error">{{ loadError() }}</p><button type="button" class="btn-outline" data-testid="pb-reload" (click)="load()">Try again</button></div>
    } @else if (book(); as b) {
      <p class="mb-3 text-sm text-ink/80" data-testid="pb-help">These are the prices ZestPoint sells at. A company already subscribed keeps the price it agreed; a new price applies to the next plan a company picks. Type prices in whole units, for example 10000 or 10000.50. Leave a price empty when it is not sold in that currency.</p>

      <section class="mb-5" aria-labelledby="pb-tiers"><h2 id="pb-tiers" class="mb-2 text-lg font-semibold">Plans (price a month)</h2>
        <div class="app-card overflow-x-auto p-0"><table class="app-table" data-testid="pb-plans"><thead><tr><th>Plan</th>@for (c of b.currencies; track c) { <th class="text-right">{{ c }}</th> }</tr></thead>
          <tbody>@for (p of b.plans; track p.planId) {
            <tr [attr.data-testid]="'pb-plan-' + p.code"><td class="font-medium">{{ p.name }}<span class="block text-xs font-normal text-ink/60">{{ p.code }}</span>@if (p.isQuoteOnly) { <zp-status-badge tone="primary">Quote only</zp-status-badge> }@if (!p.isPublic) { <zp-status-badge tone="warning">Hidden</zp-status-badge> }</td>
              @for (cell of planCells(p.code, p.name); track cell.key) { <td class="text-right">
                @if (p.isQuoteOnly) { <span class="text-sm text-ink/70">Priced with each company</span> } @else { <input class="app-input w-32 text-right" inputmode="decimal" autocomplete="off" placeholder="Not sold" [attr.aria-label]="cell.label" [attr.aria-invalid]="!!bad()[cell.key]" [attr.data-testid]="'pb-input-' + cell.key"
                  [ngModel]="val(cell.key)" [ngModelOptions]="{ standalone: true }" [disabled]="!canManage()" (ngModelChange)="set(cell.key, $event)" /> }</td> }
            </tr> }</tbody></table></div></section>

      <section class="mb-5" aria-labelledby="pb-custom"><h2 id="pb-custom" class="mb-2 text-lg font-semibold">Build your own (price a month)</h2>
        <div class="app-card overflow-x-auto p-0"><table class="app-table" data-testid="pb-rate-card"><thead><tr><th>What</th>@for (c of b.currencies; track c) { <th class="text-right">{{ c }}</th> }</tr></thead>
          <tbody>
            <tr data-testid="pb-row-custom"><td class="font-medium">The base: the till, one branch and three staff</td>@for (cell of cells('custom', 'The base of build your own'); track cell.key) { <td class="text-right"><input class="app-input w-32 text-right" inputmode="decimal" autocomplete="off" placeholder="Not sold" [attr.aria-label]="cell.label" [attr.aria-invalid]="!!bad()[cell.key]" [attr.data-testid]="'pb-input-' + cell.key" [ngModel]="val(cell.key)" [ngModelOptions]="{ standalone: true }" [disabled]="!canManage()" (ngModelChange)="set(cell.key, $event)" /></td> }</tr>
            @for (m of b.modules; track m.key) {
              <tr [attr.data-testid]="'pb-row-module-' + m.key"><td class="font-medium">{{ m.name }}@if (!m.available) { <span class="block text-xs font-normal text-ink/70">Coming soon: nothing is built behind it, so it is never sold.</span> }</td>
                @for (cell of cells('module:' + m.key, m.name); track cell.key) { <td class="text-right">@if (m.available) { <input class="app-input w-32 text-right" inputmode="decimal" autocomplete="off" placeholder="Not sold" [attr.aria-label]="cell.label" [attr.aria-invalid]="!!bad()[cell.key]" [attr.data-testid]="'pb-input-' + cell.key" [ngModel]="val(cell.key)" [ngModelOptions]="{ standalone: true }" [disabled]="!canManage()" (ngModelChange)="set(cell.key, $event)" /> } @else { <span class="text-sm text-ink/70">Not sold</span> }</td> }</tr>
            }
            <tr data-testid="pb-row-branch"><td class="font-medium">Extra branch (each)</td>@for (cell of cells('branch', 'Extra branch'); track cell.key) { <td class="text-right"><input class="app-input w-32 text-right" inputmode="decimal" autocomplete="off" placeholder="Not sold" [attr.aria-label]="cell.label" [attr.aria-invalid]="!!bad()[cell.key]" [attr.data-testid]="'pb-input-' + cell.key" [ngModel]="val(cell.key)" [ngModelOptions]="{ standalone: true }" [disabled]="!canManage()" (ngModelChange)="set(cell.key, $event)" /></td> }</tr>
            <tr data-testid="pb-row-staffpack"><td class="font-medium">Extra staff pack (each)</td>@for (cell of cells('staffpack', 'Extra staff pack'); track cell.key) { <td class="text-right"><input class="app-input w-32 text-right" inputmode="decimal" autocomplete="off" placeholder="Not sold" [attr.aria-label]="cell.label" [attr.aria-invalid]="!!bad()[cell.key]" [attr.data-testid]="'pb-input-' + cell.key" [ngModel]="val(cell.key)" [ngModelOptions]="{ standalone: true }" [disabled]="!canManage()" (ngModelChange)="set(cell.key, $event)" /></td> }</tr>
            <tr data-testid="pb-row-msgpack"><td class="font-medium">Message pack (each)</td>@for (cell of cells('msgpack', 'Message pack'); track cell.key) { <td class="text-right"><input class="app-input w-32 text-right" inputmode="decimal" autocomplete="off" placeholder="Not sold" [attr.aria-label]="cell.label" [attr.aria-invalid]="!!bad()[cell.key]" [attr.data-testid]="'pb-input-' + cell.key" [ngModel]="val(cell.key)" [ngModelOptions]="{ standalone: true }" [disabled]="!canManage()" (ngModelChange)="set(cell.key, $event)" /></td> }</tr>
          </tbody></table></div></section>

      <section class="mb-5" aria-labelledby="pb-settings"><h2 id="pb-settings" class="mb-2 text-lg font-semibold">The yearly deal and the pack sizes</h2>
        <div class="app-card grid gap-3 sm:grid-cols-3" data-testid="pb-settings">
          @for (s of settings; track s.key) {
            <div><label class="app-label" [for]="'pb-' + s.key">{{ s.label }}</label>
              <input [id]="'pb-' + s.key" class="app-input" inputmode="numeric" autocomplete="off" [attr.aria-invalid]="!!bad()[s.key]" [attr.aria-describedby]="'pb-' + s.key + '-hint'" [attr.data-testid]="'pb-input-' + s.key"
                [ngModel]="val(s.key)" [ngModelOptions]="{ standalone: true }" [disabled]="!canManage()" (ngModelChange)="set(s.key, $event)" />
              <p class="app-hint" [id]="'pb-' + s.key + '-hint'">{{ s.hint }}@if (s.key === 'set:yearly' && yearlyFree()) { <strong data-testid="pb-free-months"> {{ yearlyFree() }}.</strong> }</p></div>
          }
        </div></section>

      @if (canManage()) {
        <section class="app-card" aria-label="Save the prices">
          <label class="app-label" for="pb-reason">Reason for the change (kept in the audit trail)</label>
          <input id="pb-reason" class="app-input" data-testid="pb-reason" autocomplete="off" [ngModel]="reason()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="reason.set($event)" />
          @if (problems().length) { <ul class="mt-2 space-y-0.5 text-sm text-danger" role="alert" data-testid="pb-problems">@for (p of problems(); track p) { <li>{{ p }}</li> }</ul> }
          @if (saveError()) { <p class="sys-alert sys-alert-danger mt-2" role="alert" data-testid="pb-error">{{ saveError() }}</p> }
          <div class="mt-3 flex flex-wrap items-center justify-end gap-2">
            <button type="button" class="btn-ghost" data-testid="pb-revert" [disabled]="busy() || !dirty()" (click)="revert()">Undo my changes</button>
            <button type="button" class="btn-primary" data-testid="pb-save" [disabled]="busy() || !dirty() || reason().trim().length < 3 || problems().length > 0" (click)="save()">Save prices</button>
          </div>
        </section>
      }
    } @else { <p class="text-ink/70" role="status" data-testid="pb-loading">Loading the prices…</p> }
  `
})
export class PlatformPriceBookComponent implements OnInit {
  private readonly api = inject(PlatformPricingApi);
  private readonly toast = inject(ToastService);
  private readonly platform = inject(PlatformAuthService);

  protected readonly settings = SETTINGS;
  protected readonly canManage = computed(() => this.platform.can(PLATFORM_PERMISSIONS.BILLING_MANAGE));
  protected readonly book = signal<PriceBookDto | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly saveError = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly reason = signal('');
  /** What is typed, by the key of each figure. Compared with what the server holds to see whether anything changed. */
  private readonly typed = signal<Readonly<Record<string, string>>>({});
  private readonly original = signal<Readonly<Record<string, string>>>({});

  protected readonly dirty = computed(() => {
    const now = this.typed();
    const was = this.original();
    return Object.keys(now).some((k) => now[k] !== was[k]);
  });

  /** The first problem with each figure typed, by key (the "invalid" mark on the box), and the list in words beside the save button. */
  protected readonly bad = computed<Readonly<Record<string, string>>>(() => {
    const out: Record<string, string> = {};
    for (const [key, text] of Object.entries(this.typed())) {
      const note = this.check(key, text);
      if (note) out[key] = note;
    }
    return out;
  });
  protected readonly problems = computed(() => [...new Set(Object.values(this.bad()))]);

  protected readonly yearlyFree = computed(() => {
    const n = Number(this.typed()['set:yearly']);
    return Number.isInteger(n) && n >= 1 && n <= 12 ? monthsFreeText(12 - n) : '';
  });

  ngOnInit(): void { void this.load(); }

  protected async load(): Promise<void> {
    if (!this.canManage()) return; // the server refuses the price book to an operator without the billing right, so it is not asked for
    this.loadError.set(null);
    try { this.adopt(await firstValueFrom(this.api.priceBook())); } catch (err) { this.loadError.set(toApiError(err).message); }
  }

  protected val(key: string): string { return this.typed()[key] ?? ''; }
  protected set(key: string, text: string): void { this.typed.update((t) => ({ ...t, [key]: text })); this.saveError.set(null); }

  protected cells(prefix: string, name: string): readonly Cell[] {
    return (this.book()?.currencies ?? []).map((c) => ({ key: `${prefix}:${c}`, currency: c, label: `${name}, ${c} a month` }));
  }

  protected planCells(code: string, name: string): readonly Cell[] { return this.cells(`plan:${code}`, name); }

  protected revert(): void {
    this.typed.set({ ...this.original() });
    this.saveError.set(null);
  }

  protected async save(): Promise<void> {
    const b = this.book();
    if (!b || this.busy() || this.problems().length > 0) return;
    this.busy.set(true);
    this.saveError.set(null);
    try {
      const body = this.build(b);
      this.adopt(await firstValueFrom(this.api.savePriceBook(body)));
      this.reason.set('');
      this.toast.success('Prices saved. Companies already subscribed keep their agreed price.');
    } catch (err) {
      this.saveError.set(toApiError(err).message);
    } finally { this.busy.set(false); }
  }

  // ---- the book as text, and back ----

  private adopt(b: PriceBookDto): void {
    const t: Record<string, string> = {
      'set:yearly': String(b.settings.yearlyMonthsCharged), 'set:staff': String(b.settings.staffPackSize), 'set:msg': String(b.settings.messagePackSize)
    };
    // A price that is null or missing means "not sold in that currency": it shows as an empty box and goes back empty (it is never turned into a price of 0).
    const money = (prefix: string, pair: PricePair | undefined) => { for (const c of b.currencies) { const minor = pair?.[c]; t[`${prefix}:${c}`] = minor === null || minor === undefined ? '' : majorText(minor); } };
    for (const p of b.plans) money(`plan:${p.code}`, p.prices);
    money('custom', b.custom.base);
    for (const m of b.modules) money(`module:${m.key}`, m.prices);
    money('branch', b.extraBranch);
    money('staffpack', b.staffPack);
    money('msgpack', b.messagePack);
    this.book.set(b);
    this.typed.set(t);
    this.original.set({ ...t });
  }

  private check(key: string, text: string): string {
    if (key.startsWith('set:')) {
      const n = Number(text);
      const name = SETTINGS.find((s) => s.key === key)?.label ?? key;
      if (!/^\d{1,6}$/.test(text.trim()) || n < 1) return `${name}: type a whole number of at least 1.`;
      if (key === 'set:yearly' && n > 12) return `${name}: a year has 12 months, so type 12 or less.`;
      return '';
    }
    if (text.trim() === '') return ''; // left empty means not sold in that currency
    return parseMajor(text) === null ? 'Type each price as a number such as 10000 or 10000.50, or leave it empty if it is not sold in that currency.' : '';
  }

  /** The book to send: the figures typed, as minor units, over a copy of the book the server sent. Rows that are not edited (a quote-only plan, a module not built) go back as they came. */
  private build(b: PriceBookDto): PriceBookDto {
    const t = this.typed();
    const pair = (prefix: string, was: PricePair | undefined): PricePair => {
      const out: PricePair = { ...(was ?? {}) };
      for (const c of b.currencies) { const text = (t[`${prefix}:${c}`] ?? '').trim(); out[c] = text === '' ? null : parseMajor(text); }
      return out;
    };
    return {
      ...b,
      settings: { yearlyMonthsCharged: Number(t['set:yearly']), staffPackSize: Number(t['set:staff']), messagePackSize: Number(t['set:msg']) },
      plans: b.plans.map((p) => (p.isQuoteOnly ? p : { ...p, prices: pair(`plan:${p.code}`, p.prices) })),
      custom: { base: pair('custom', b.custom.base) },
      modules: b.modules.map((m) => (m.available ? { ...m, prices: pair(`module:${m.key}`, m.prices) } : m)),
      extraBranch: pair('branch', b.extraBranch),
      staffPack: pair('staffpack', b.staffPack),
      messagePack: pair('msgpack', b.messagePack),
      reason: this.reason().trim()
    };
  }
}
