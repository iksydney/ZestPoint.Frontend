import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { FEATURES, SCREEN_PERMISSIONS } from '../../core/models/rbac.model';
import { PagedResult } from '../../core/models/staff.model';
import { TenantTimePipe } from '../../core/pipes/tenant-time.pipe';
import { toApiError } from '../../core/services/api.util';
import { AuthService } from '../../core/services/auth.service';
import { BranchContextService } from '../../core/services/branch-context.service';
import {
  JournalEntryDto, LEDGER_ENTRY_KINDS, LedgerAccountDto, LedgerApi, LedgerEntryKind, LedgerEntryStatus, LedgerLockDto, PaidTips, PostedEntry
} from '../../core/services/ledger.services';
import { EntitledActionDirective } from '../../shared/directives/entitled-action.directive';
import { DialogComponent, ToastService } from '../../shared/ui/feedback';
import { StatusBadgeComponent } from '../../shared/ui/ui-kit.components';
import { PAYOUT_REPEATED } from '../pos-billing/tips.component';
import { EntryFormKind, LedgerEntryFormComponent } from './ledger-entry-form.component';
import { LedgerTipPayoutComponent } from './ledger-tip-payout.component';
import { centsOf, dayProblem, entryDays, formatCents } from './ledger-rules';

const PAGE_SIZE = 25;
const KIND_LABEL: Readonly<Record<string, string>> = Object.fromEntries(LEDGER_ENTRY_KINDS.map((k) => [k.value, k.label]));

const BUTTONS: readonly { readonly kind: EntryFormKind | 'tips'; readonly label: string }[] = [
  { kind: 'opening', label: 'Opening balances' }, { kind: 'deposit', label: 'Bank deposit' }, { kind: 'tips', label: 'Pay out tips' },
  { kind: 'tax', label: 'Pay tax' }, { kind: 'expense', label: 'Expense' }, { kind: 'journal', label: 'Journal' }
];

/**
 * Ledger Entries: what a person typed into the ledger (owner's decisions, FND-089). Six buttons open the forms (opening balances, bank deposit, pay out tips, pay tax, expense, and a
 * free journal), each with a reason that is kept with the entry; below them every entry typed by hand with who made it and why, a window for its lines, and Reverse. An entry is never
 * edited or deleted: a wrong one is reversed with another entry, once, with a reason. Everything the system posts itself (sales, payments, purchases, stock) is in the Ledger Journal.
 * The server decides every rule; the buttons are shown only to people who hold the right to post (the screen is for reading otherwise).
 */
@Component({
    selector: 'zp-ledger-entries',
    imports: [DatePipe, DecimalPipe, FormsModule, RouterLink, TenantTimePipe, EntitledActionDirective, DialogComponent, StatusBadgeComponent, LedgerEntryFormComponent, LedgerTipPayoutComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="mb-3">
      <h1 class="text-2xl font-bold">Ledger Entries</h1>
      <p class="mt-1 max-w-3xl text-sm text-ink/80" data-testid="entries-intro">What a person typed into the ledger, each with who made it and why. ZestPoint posts entries by itself from sales, payments, purchases and stock: those are in the Ledger Journal. An entry is never edited. A wrong one is reversed by another entry, once.</p>
    </div>

    <p class="mb-3 text-sm" role="status" data-testid="entries-lock" [attr.data-locked]="lock()?.lockedThroughDate ? 'yes' : 'no'">
      @if (lock(); as l) {
        @if (l.lockedThroughDate) { The books are closed through <strong>{{ l.lockedThroughDate }}</strong>@if (l.byName) { ({{ l.byName }}) }: an entry must be dated after that day. }
        @else { The books are open: an entry can be dated any day up to today. }
        <a class="underline" routerLink="/app/ledger/lock" data-testid="link-lock">Period Lock</a>
      } @else if (lockError()) { Whether the books are closed could not be read. } @else { Checking whether the books are closed... }
    </p>

    @if (readOnly()) { <p class="sys-alert sys-alert-warning mb-3" role="status" data-testid="entries-readonly">Read-only: your subscription limits this screen.</p> }
    @if (notice(); as n) { <p class="sys-alert sys-alert-success mb-3" role="status" data-testid="entries-notice">{{ n }}</p> }

    @if (canPost()) {
      <div class="mb-4 flex flex-wrap gap-2" data-testid="entry-new-buttons">
        @for (b of buttons(); track b.kind) {
          <button type="button" [class]="b.kind === 'opening' ? 'btn-primary' : 'btn-outline'" [attr.data-testid]="'entry-new-' + b.kind" zpAction="ledger.post" [disabled]="readOnly() || !lock() || (b.kind !== 'tips' && !accountsLoaded())" (click)="start(b.kind)">{{ b.label }}</button>
        }
      </div>
    } @else {
      <p class="sys-alert sys-alert-info mb-4" role="status" data-testid="entries-view-only">You can read the entries here. Typing one needs the right to post ledger entries, which the Accountant role has.</p>
    }

    <div class="mb-3 flex flex-wrap gap-2 text-sm">
      <a class="btn-outline" routerLink="/app/ledger/accounts" data-testid="link-accounts">Chart of Accounts</a>
      <a class="btn-outline" routerLink="/app/ledger/reports/journal" data-testid="link-journal">Ledger Journal</a>
      <a class="btn-outline" routerLink="/app/ledger/reports/balance-sheet" data-testid="link-balance">Balance Sheet</a>
    </div>

    <form class="app-card mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5" (submit)="$event.preventDefault(); apply()" data-testid="entries-filters" aria-label="Entry filters">
      <div><label class="app-label" for="ef-kind">Kind</label>
        <select id="ef-kind" class="app-input" data-testid="entries-filter-kind" [ngModel]="kind()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="kind.set($event)">
          <option value="">All kinds</option>@for (k of kinds; track k.value) { <option [value]="k.value">{{ k.label }}</option> }</select></div>
      <div><label class="app-label" for="ef-status">Status</label>
        <select id="ef-status" class="app-input" data-testid="entries-filter-status" [ngModel]="status()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="status.set($event)">
          <option value="">All</option><option value="live">Live</option><option value="reversed">Reversed</option><option value="reversal">Reversals</option></select></div>
      <div><label class="app-label" for="ef-from">From</label><input id="ef-from" type="date" class="app-input" data-testid="entries-filter-from" [ngModel]="from()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="from.set($event)" /></div>
      <div><label class="app-label" for="ef-to">To</label><input id="ef-to" type="date" class="app-input" data-testid="entries-filter-to" [ngModel]="to()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="to.set($event)" /></div>
      <div class="flex items-end gap-2">
        <button type="submit" class="btn-primary" data-testid="entries-apply" [disabled]="loading()">Apply</button>
        <button type="button" class="btn-ghost" data-testid="entries-reset" (click)="reset()">Reset</button>
      </div>
    </form>

    @if (error(); as e) {
      <div class="sys-alert sys-alert-danger mb-3 flex flex-wrap items-center justify-between gap-2" role="alert" data-testid="entries-error">
        <span>{{ e }}</span><button type="button" class="btn-outline px-2 py-1 text-sm" data-testid="entries-retry" (click)="load()">Try again</button></div>
    }

    <div class="app-card overflow-x-auto p-0" data-testid="entries-table" [attr.aria-busy]="loading()">
      <table class="app-table">
        <caption class="sr-only">Ledger entries typed by hand</caption>
        <thead><tr><th>Entry</th><th>Date</th><th>Kind</th><th>What</th><th class="text-right">Amount</th><th>Branch</th><th>By</th><th>Why</th><th>Status</th><th></th></tr></thead>
        <tbody>
          @for (e of rows(); track e.id) {
            <tr [attr.data-testid]="'entry-' + e.number" [attr.data-status]="e.status" [class.opacity-70]="e.status === 'reversed'">
              <td class="font-mono">#{{ e.number }}</td>
              <td class="whitespace-nowrap" [attr.data-date]="e.date">{{ e.date | date: 'mediumDate' }}</td>
              <td>{{ kindLabel(e.kind) }}</td>
              <td class="font-medium">{{ e.what }}@if (e.reference) { <span class="block text-xs font-normal text-ink/70">{{ e.reference }}</span> }</td>
              <td class="whitespace-nowrap text-right font-mono" [attr.data-testid]="'entry-amount-' + e.number">{{ e.amount | number: '1.2-2' }}</td>
              <td>{{ e.branchName ?? 'Whole company' }}</td>
              <td class="text-xs">{{ e.postedByName ?? '' }}<span class="block text-ink/70">{{ e.postedAtUtc | tenantTime }}</span></td>
              <td class="max-w-[16rem] text-sm" [title]="e.reason ?? ''">{{ e.reason }}</td>
              <td><zp-status-badge [tone]="e.status === 'live' ? 'success' : e.status === 'reversed' ? 'warning' : 'primary'"><span [attr.data-testid]="'entry-status-' + e.number">{{ statusText(e) }}</span></zp-status-badge></td>
              <td class="whitespace-nowrap text-right">
                <button type="button" class="btn-ghost px-2 py-1 text-sm" [attr.data-testid]="'entry-details-' + e.number" [attr.aria-label]="'Details of entry ' + e.number" (click)="detail.set(e)">Details</button>
                @if (canPost() && e.status === 'live') {
                  <button type="button" class="btn-ghost px-2 py-1 text-sm" [attr.data-testid]="'entry-reverse-' + e.number" [attr.aria-label]="'Reverse entry ' + e.number" zpAction="ledger.post" [disabled]="readOnly() || !lock()" (click)="openReverse(e)">Reverse</button>
                }
              </td>
            </tr>
          } @empty {
            <tr><td colspan="10" class="py-8 text-center text-ink/70" [attr.data-testid]="loading() ? 'entries-loading' : 'entries-empty'">{{ loading() ? 'Loading...' : emptyText() }}</td></tr>
          }
        </tbody>
      </table>
    </div>

    @if (result(); as r) {
      <nav class="mt-3 flex flex-wrap items-center justify-between gap-2" aria-label="Pages">
        <p class="text-sm text-ink/80" data-testid="entries-count">{{ r.total === 0 ? 'No entries' : 'Showing ' + first() + '-' + last() + ' of ' + r.total }}</p>
        <div class="flex items-center gap-2 text-sm">
          <button type="button" class="btn-outline px-3 py-1" data-testid="entries-prev" [disabled]="r.page <= 1 || loading()" (click)="goTo(r.page - 1)">Previous</button>
          <span>Page {{ r.page }} of {{ pages() }}</span>
          <button type="button" class="btn-outline px-3 py-1" data-testid="entries-next" [disabled]="r.page >= pages() || loading()" (click)="goTo(r.page + 1)">Next</button>
        </div>
      </nav>
    }

    <zp-ledger-entry-form [kind]="form()" [accounts]="accounts()" [lock]="lock()" (closed)="form.set(null)" (posted)="onPosted($event)" />
    <zp-ledger-tip-payout [open]="tipsOpen()" [today]="today()" (closed)="tipsOpen.set(false)" (paid)="onTipsPaid($event)" />

    <zp-dialog [open]="detail() !== null" [title]="detail() ? 'Entry ' + detail()!.number : 'Entry'" [wide]="true" (closed)="detail.set(null)">
      @if (detail(); as d) {
        <div class="space-y-3" data-testid="entry-detail">
          <dl class="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[9rem_1fr]">
            <dt class="text-ink/70">What</dt><dd class="font-medium" data-testid="detail-what">{{ d.what }}</dd>
            <dt class="text-ink/70">Kind</dt><dd>{{ kindLabel(d.kind) }}</dd>
            <dt class="text-ink/70">Dated</dt><dd data-testid="detail-date">{{ d.date }}</dd>
            <dt class="text-ink/70">Branch</dt><dd>{{ d.branchName ?? 'Whole company' }}</dd>
            @if (d.reference) { <dt class="text-ink/70">Reference</dt><dd>{{ d.reference }}</dd> }
            <dt class="text-ink/70">Why</dt><dd data-testid="detail-reason">{{ d.reason }}</dd>
            <dt class="text-ink/70">Posted by</dt><dd>{{ d.postedByName }}, {{ d.postedAtUtc | tenantTime }}</dd>
            <dt class="text-ink/70">Status</dt><dd data-testid="detail-status">{{ statusText(d) }}</dd>
          </dl>
          <div class="overflow-x-auto rounded-lg border border-ink/15">
            <table class="app-table" data-testid="entry-lines">
              <caption class="sr-only">Lines of entry {{ d.number }}</caption>
              <thead><tr><th>Account</th><th class="text-right">Debit</th><th class="text-right">Credit</th></tr></thead>
              <tbody>
                @for (l of d.lines; track $index) {
                  <tr [attr.data-testid]="'line-' + l.code">
                    <td><a class="underline" [routerLink]="'/app/ledger/reports/account-statement'" [queryParams]="{ accountId: l.accountId }" (click)="detail.set(null)"><span class="font-mono">{{ l.code }}</span> {{ l.name }}</a></td>
                    <td class="text-right font-mono">{{ l.debit > 0 ? (l.debit | number: '1.2-2') : '' }}</td>
                    <td class="text-right font-mono">{{ l.credit > 0 ? (l.credit | number: '1.2-2') : '' }}</td>
                  </tr>
                }
                <tr class="font-bold"><td>Total</td><td class="text-right font-mono">{{ d.amount | number: '1.2-2' }}</td><td class="text-right font-mono">{{ d.amount | number: '1.2-2' }}</td></tr>
              </tbody>
            </table>
          </div>
          <div class="flex flex-wrap justify-end gap-2">
            @if (canPost() && d.status === 'live') { <button type="button" class="btn-outline" data-testid="detail-reverse" zpAction="ledger.post" [disabled]="readOnly() || !lock()" (click)="reverseFromDetail(d)">Reverse this entry</button> }
            <button type="button" class="btn-ghost" data-testid="detail-close" (click)="detail.set(null)">Close</button>
          </div>
        </div>
      }
    </zp-dialog>

    <zp-dialog [open]="reversing() !== null" [title]="reversing() ? 'Reverse entry ' + reversing()!.number : 'Reverse an entry'" (closed)="closeReverse()">
      @if (reversing(); as r) {
        <form class="space-y-3" (submit)="$event.preventDefault(); reverse()" novalidate data-testid="reverse-form">
          <p class="text-sm text-ink/80" data-testid="reverse-intro">Entry {{ r.number }}, {{ r.what }}, {{ r.amount | number: '1.2-2' }}. This posts a new entry that does the opposite of it, once. The original stays exactly as it is, marked reversed, and both stay in the list.</p>
          <div>
            <label class="app-label" for="rv-date">Date of the reversal</label>
            <input id="rv-date" type="date" class="app-input" data-testid="reverse-date" [min]="limits().min ?? ''" [max]="limits().today ?? ''" [attr.aria-invalid]="reverseDateError() ? 'true' : null"
                   [ngModel]="reverseDate()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="reverseDate.set($event); reverseProblem.set(null)" />
            @if (reverseDateError(); as m) { <p class="app-error" role="alert" data-testid="error-reverse-date">{{ m }}</p> }
          </div>
          <div>
            <label class="app-label" for="rv-reason">Why is it reversed?</label>
            <input id="rv-reason" class="app-input" maxlength="500" autocomplete="off" data-testid="reverse-reason" [attr.aria-invalid]="reverseReasonError() ? 'true' : null"
                   [ngModel]="reverseReason()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="reverseReason.set($event); reverseProblem.set(null)" />
            @if (reverseReasonError(); as m) { <p class="app-error" role="alert" data-testid="error-reverse-reason">{{ m }}</p> }
          </div>
          @if (reverseProblem(); as p) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="reverse-problem">{{ p }}</p> }
          <div class="flex justify-end gap-2">
            <button type="button" class="btn-ghost" data-testid="reverse-cancel" (click)="closeReverse()">Cancel</button>
            <button type="submit" class="btn-primary" data-testid="reverse-submit" [disabled]="!canReverse()">{{ reverseBusy() ? 'Reversing...' : 'Reverse the entry' }}</button>
          </div>
        </form>
      }
    </zp-dialog>
  `
})
export class LedgerEntriesComponent implements OnInit {
  private readonly api = inject(LedgerApi);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly branches = inject(BranchContextService);

  protected readonly kinds = LEDGER_ENTRY_KINDS;
  protected readonly lock = signal<LedgerLockDto | null>(null);
  protected readonly lockError = signal(false);
  protected readonly accounts = signal<readonly LedgerAccountDto[]>([]);
  protected readonly accountsLoaded = signal(false);
  protected readonly result = signal<PagedResult<JournalEntryDto> | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);

  protected readonly kind = signal<LedgerEntryKind | ''>('');
  protected readonly status = signal<LedgerEntryStatus | ''>('');
  protected readonly from = signal('');
  protected readonly to = signal('');
  private readonly page = signal(1);
  /** The filters as they were applied: what a page turn and a reload ask for (a half-typed filter is not sent). */
  private readonly applied = signal({ kind: '' as LedgerEntryKind | '', status: '' as LedgerEntryStatus | '', from: '', to: '' });
  private seq = 0;

  protected readonly form = signal<EntryFormKind | null>(null);
  protected readonly tipsOpen = signal(false);
  protected readonly detail = signal<JournalEntryDto | null>(null);
  protected readonly reversing = signal<JournalEntryDto | null>(null);
  protected readonly reverseReason = signal('');
  protected readonly reverseDate = signal('');
  protected readonly reverseBusy = signal(false);
  protected readonly reverseProblem = signal<string | null>(null);
  private reverseId = '';

  protected readonly readOnly = computed(() => this.auth.accessModeFor(FEATURES.FINANCIAL_REPORTING) === 'readonly');
  protected readonly canPost = computed(() => this.auth.hasPermission(SCREEN_PERMISSIONS.LEDGER_POST));
  /** The shortcut to the Tips register's own payout needs the tips right as well (the server asks for both). */
  protected readonly canTips = computed(() => this.canPost() && this.auth.hasPermission(SCREEN_PERMISSIONS.POS_TIPS_MANAGE));
  protected readonly buttons = computed(() => BUTTONS.filter((b) => b.kind !== 'tips' || this.canTips()));

  protected readonly rows = computed(() => this.result()?.items ?? []);
  protected readonly pages = computed(() => { const r = this.result(); return r ? Math.max(1, Math.ceil(r.total / r.pageSize)) : 1; });
  protected readonly first = computed(() => { const r = this.result(); return r ? (r.page - 1) * r.pageSize + 1 : 0; });
  protected readonly last = computed(() => { const r = this.result(); return r ? Math.min(r.total, (r.page - 1) * r.pageSize + r.items.length) : 0; });
  protected readonly limits = computed(() => entryDays(this.lock()?.latestAllowed ?? null, this.lock()?.lockedThroughDate ?? null));
  protected readonly today = computed(() => this.limits().today);
  protected readonly emptyText = computed(() => { const a = this.applied(); return a.kind || a.status || a.from || a.to ? 'No entry matches these filters.' : 'Nothing has been typed into the ledger yet.'; });

  protected readonly reverseReasonError = computed(() => {
    const t = this.reverseReason().trim();
    return t.length > 0 && t.length < 5 ? 'Say why, in at least 5 characters.' : null;
  });
  protected readonly reverseDateError = computed(() => (this.reverseDate() === '' ? null : dayProblem(this.reverseDate(), this.limits(), this.lock()?.lockedThroughDate ?? null)));
  protected readonly canReverse = computed(() => !this.reverseBusy() && this.reverseReason().trim().length >= 5 && this.reverseDate() !== '' && !this.reverseDateError());

  ngOnInit(): void {
    void this.branches.load();
    void this.loadLock();
    if (this.canPost()) void this.loadAccounts();
    void this.load();
  }

  protected kindLabel = (k: string): string => KIND_LABEL[k] ?? k;

  protected statusText(e: JournalEntryDto): string {
    if (e.status === 'reversed') return e.reversedByNumber ? `Reversed by entry ${e.reversedByNumber}` : 'Reversed';
    if (e.status === 'reversal') return e.reversesNumber ? `Reverses entry ${e.reversesNumber}` : 'Reversal';
    return 'Live';
  }

  private async loadLock(): Promise<void> {
    try { this.lock.set(await firstValueFrom(this.api.lock())); this.lockError.set(false); }
    catch { this.lockError.set(true); }
  }

  private async loadAccounts(): Promise<void> {
    try { this.accounts.set(await firstValueFrom(this.api.accounts(false))); this.accountsLoaded.set(true); }
    catch (err) { this.toast.error(`The accounts could not be read, so no entry can be typed yet. ${toApiError(err).message}`); }
  }

  protected async load(): Promise<void> {
    const mine = ++this.seq;
    this.loading.set(true);
    this.error.set(null);
    try {
      const a = this.applied();
      const r = await firstValueFrom(this.api.entries({ kind: a.kind || undefined, status: a.status || undefined, from: a.from || undefined, to: a.to || undefined, page: this.page(), pageSize: PAGE_SIZE }));
      if (mine === this.seq) this.result.set(r);
    } catch (err) {
      if (mine !== this.seq) return;
      this.result.set(null);
      this.error.set(toApiError(err).message);
    } finally {
      if (mine === this.seq) this.loading.set(false);
    }
  }

  protected apply(): void {
    this.applied.set({ kind: this.kind(), status: this.status(), from: this.from(), to: this.to() });
    this.page.set(1);
    void this.load();
  }

  protected reset(): void {
    this.kind.set('');
    this.status.set('');
    this.from.set('');
    this.to.set('');
    this.apply();
  }

  protected goTo(page: number): void {
    this.page.set(Math.max(1, page));
    void this.load();
  }

  protected start(kind: EntryFormKind | 'tips'): void {
    this.notice.set(null);
    if (kind === 'tips') this.tipsOpen.set(true);
    else this.form.set(kind);
  }

  protected async onPosted(p: PostedEntry): Promise<void> {
    this.form.set(null);
    // A replay says so in the server's own words; a new entry is named by its number.
    this.notice.set(p.message ?? `Entry ${p.entry.number} posted.`);
    this.page.set(1);
    await Promise.all([this.load(), this.loadLock()]);
  }

  protected onTipsPaid(done: PaidTips): void {
    const r = done.payout;
    this.tipsOpen.set(false);
    // A repeat of a payout the server already has says so in its own words ("That payout was already recorded."), and then what was recorded.
    const again = done.message && PAYOUT_REPEATED.test(done.message) ? `${done.message} ` : '';
    this.notice.set(`${again}Payout ${r.number} of ${formatCents(centsOf(r.amount))} to ${r.staffName ?? 'the staff member'} is recorded in the Tips register. ZestPoint posts it to the ledger by itself: look for it in the Ledger Journal in a few minutes.`);
  }

  // ---- Reversal ----

  protected reverseFromDetail(e: JournalEntryDto): void {
    this.detail.set(null);
    this.openReverse(e);
  }

  protected openReverse(e: JournalEntryDto): void {
    this.notice.set(null);
    this.reverseId = crypto.randomUUID();
    this.reverseReason.set('');
    this.reverseDate.set(this.limits().today ?? '');
    this.reverseProblem.set(null);
    this.reverseBusy.set(false);
    this.reversing.set(e);
  }

  protected closeReverse(): void {
    this.reversing.set(null);
  }

  protected async reverse(): Promise<void> {
    const e = this.reversing();
    if (!e || !this.canReverse()) return;
    this.reverseBusy.set(true);
    this.reverseProblem.set(null);
    try {
      const done = await firstValueFrom(this.api.reverse(e.id, { id: this.reverseId, date: this.reverseDate() || null, reason: this.reverseReason().trim() }));
      this.reversing.set(null);
      this.notice.set(done.message ?? `Entry ${e.number} reversed by entry ${done.entry.number}.`);
      await this.load();
    } catch (err) {
      const f = toApiError(err);
      if (f.status === 0) {
        // The answer may have been lost after the server posted the reversal: the same id goes again, so a repeat is recorded once.
        this.reverseProblem.set(`${f.message} Trying again is safe: the reversal is recorded once.`);
      } else {
        this.reverseProblem.set(Object.values(f.fieldErrors)[0]?.[0] ?? f.message);
        // Somebody else may have reversed it meanwhile, or changed the lock: what is shown is read again.
        if (f.status === 409) await this.load();
      }
    } finally {
      this.reverseBusy.set(false);
    }
  }
}
