import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import type { PlatformAuditFiltersDto, PlatformAuditPageDto, PlatformAuditQuery, PlatformAuditRowDto } from '../../../core/models/platform-security.model';
import { PlatformTenantListItemDto } from '../../../core/models/subscription.model';
import { toApiError } from '../../../core/services/api.util';
import { PlatformAuditApi } from '../../../core/services/platform-security.services';
import { PlatformApi } from '../../../core/services/subscription.services';
import { ToastService } from '../../../shared/ui/feedback';

const DAY = 86_400_000;
/** The longest range the server shows in one view. */
const MAX_DAYS = 90;

/** A date box's value (`yyyy-MM-dd`) for a moment, on the operator's own clock. */
const dateBox = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * What the server is sent for a date box. The server reads a bare date as a UTC day, but the box holds a day on the operator's own clock, so the day is sent as the two moments it begins and ends
 * at on that clock (an instant, which the server accepts as it is). Otherwise an operator behind UTC, late in their day, would not see the newest rows by default. The end never lies more than
 * the server's 90 days after the start (a day that is 23 or 25 hours long where the clocks change would otherwise tip a full 90 days over).
 */
const dayStart = (box: string): Date => { const [y, m, d] = box.split('-').map(Number); return new Date(y, m - 1, d); };
const dayEnd = (box: string): Date => { const [y, m, d] = box.split('-').map(Number); return new Date(new Date(y, m - 1, d + 1).getTime() - 1); };
const instantsOf = (from: string, to: string): { from: string; to: string } => {
  const start = dayStart(from), end = dayEnd(to);
  const last = Math.min(end.getTime(), start.getTime() + MAX_DAYS * DAY - 1);
  return { from: start.toISOString(), to: new Date(last).toISOString() };
};

/**
 * What the operators did (/platform/audit; operator security programme, work package 9, design B12): sign-ins and security changes, operator administration, billing and plans, support and people, the status
 * page. For the right `platform.audit.view` (Administrators and support leads). The range of dates is asked for first (the last 7 days to begin with, at most 90 in one view), the filters narrow it, and the
 * rows come 50 a page with a count of all of them. A row says WHAT happened in a line and keeps the raw details one click away; the server has already hidden every value that looks like a password, a token,
 * a code or a secret. The CSV export (the same filters) asks for a recent proof, and the server writes that it was made.
 */
@Component({
  selector: 'zp-platform-audit',
  imports: [DatePipe, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div><h1 class="text-2xl font-bold" data-testid="audit-title">Audit trail</h1>
        <p class="text-sm text-ink/70" data-testid="audit-help">What operators did on the platform: who, what, when and from which address. Nothing here can be changed or deleted.</p></div>
      <button type="button" class="btn-outline" data-testid="audit-export" [disabled]="busy() || !rangeOk()" (click)="exportCsv()">Download as CSV</button>
    </div>

    <form class="app-card mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Filter the audit trail" data-testid="audit-filters" (submit)="$event.preventDefault(); apply()">
      <div><label class="app-label" for="au-from">From (date)</label><input id="au-from" type="date" class="app-input" data-testid="audit-from" [ngModel]="from()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="rangeChanged('from', $event)" /></div>
      <div><label class="app-label" for="au-to">To (date)</label><input id="au-to" type="date" class="app-input" data-testid="audit-to" [ngModel]="to()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="rangeChanged('to', $event)" /></div>
      <div><label class="app-label" for="au-op">Who</label>
        <select id="au-op" class="app-input" data-testid="audit-operator" [ngModel]="operator()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="operator.set($event)">
          <option value="">Anyone</option>
          @for (o of filters()?.operators ?? []; track o.id) { <option [value]="o.id">{{ o.label }}</option> }
          @if (filters()?.hasUnknown) { <option value="unknown">Nobody signed in (unknown account, or the server itself)</option> }
        </select></div>
      <div><label class="app-label" for="au-group">Kind of action</label>
        <select id="au-group" class="app-input" data-testid="audit-group" [ngModel]="group()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="groupChanged($event)">
          <option value="">Every kind</option>
          @for (g of filters()?.groups ?? []; track g.id) { <option [value]="g.id">{{ g.label }}</option> }
        </select></div>
      <div><label class="app-label" for="au-action">Action</label>
        <select id="au-action" class="app-input" data-testid="audit-action" [ngModel]="action()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="action.set($event)">
          <option value="">Any action</option>
          @for (a of actionChoices(); track a.action) { <option [value]="a.action">{{ a.label }}{{ a.isFailure ? ' (a failure)' : '' }}</option> }
        </select></div>
      <div class="relative"><label class="app-label" for="au-company">Company</label>
        @if (company(); as c) {
          <div class="flex items-center gap-2"><span class="app-badge app-badge-primary" data-testid="audit-company-chip">{{ c.name }}</span><button type="button" class="btn-ghost text-sm" data-testid="audit-company-clear" (click)="company.set(null)">Clear</button></div>
        } @else {
          <input id="au-company" class="app-input" autocomplete="off" placeholder="Type a company name" data-testid="audit-company-search" [ngModel]="companyText()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="searchCompany($event)" />
          @if (companyResults().length > 0) {
            <ul class="absolute z-10 mt-1 max-h-48 w-full overflow-auto rounded border border-ink/15 bg-panel shadow" data-testid="audit-company-results">
              @for (t of companyResults(); track t.id) { <li><button type="button" class="block w-full px-3 py-2 text-left text-sm hover:bg-primary/10" [attr.data-testid]="'audit-company-' + t.slug" (click)="pickCompany(t)">{{ t.name }}</button></li> }
            </ul>
          }
        }</div>
      <div><label class="app-label" for="au-text">Words in the action, name, address or details</label><input id="au-text" class="app-input" data-testid="audit-text" [ngModel]="text()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="text.set($event)" /></div>
      <div class="flex items-end"><label class="flex items-center gap-2 pb-2"><input type="checkbox" data-testid="audit-failures" [checked]="failures()" (change)="failures.set($any($event.target).checked)" /> Only what went wrong</label></div>
      <div class="flex items-end gap-2 sm:col-span-2 lg:col-span-4">
        <button type="submit" class="btn-primary" data-testid="audit-apply" [disabled]="busy() || !rangeOk()">Show</button>
        <button type="button" class="btn-ghost" data-testid="audit-reset" (click)="reset()">Back to the last 7 days</button>
        @if (rangeProblem()) { <span class="text-sm text-danger" role="alert" data-testid="audit-range-problem">{{ rangeProblem() }}</span> }
      </div>
    </form>

    @if (error()) { <p class="sys-alert sys-alert-danger my-3" role="alert" data-testid="audit-error">{{ error() }}</p> }

    <div class="app-card mt-3 overflow-x-auto p-0">
      <table class="app-table" data-testid="audit-table" [attr.aria-busy]="loading()">
        <thead><tr><th>When</th><th>Who</th><th>What happened</th><th>Address</th><th></th></tr></thead>
        <tbody>
          @for (r of rows(); track r.id) {
            <tr [attr.data-testid]="'audit-row'" [attr.data-action]="r.action">
              <td class="whitespace-nowrap" [attr.title]="'UTC: ' + r.occurredAtUtc">{{ r.occurredAtUtc | date: 'medium' }}</td>
              <td>{{ r.actorLabel }}</td>
              <td><span class="font-medium">{{ r.label }}</span> <span class="text-xs text-ink/60">{{ r.groupLabel }}</span><br /><span class="text-ink/80">{{ r.what }}</span>
                @if (open().has(r.id)) { <pre class="mt-2 max-w-xl overflow-x-auto whitespace-pre-wrap rounded bg-ink/5 p-2 text-xs" data-testid="audit-details">{{ r.details }}</pre> }</td>
              <td class="whitespace-nowrap">{{ r.ipAddress ?? '' }}</td>
              <td><button type="button" class="btn-ghost text-sm" data-testid="audit-details-toggle" [attr.aria-expanded]="open().has(r.id)" (click)="toggle(r)">{{ open().has(r.id) ? 'Hide details' : 'Show details' }}</button></td>
            </tr>
          } @empty { <tr><td colspan="5" class="py-8 text-center text-ink/70" data-testid="audit-empty">{{ loading() ? 'Loading...' : 'Nothing was recorded for these filters.' }}</td></tr> }
        </tbody>
      </table>
    </div>

    <div class="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
      <p data-testid="audit-total">{{ page() ? page()!.total + ' in all for these filters' : '' }}{{ page() && rows().length > 0 ? ', showing ' + (shownFrom() + 1) + ' to ' + (shownFrom() + rows().length) : '' }}.</p>
      <div class="flex gap-2">
        <button type="button" class="btn-outline" data-testid="audit-prev" [disabled]="busy() || cursors().length === 0" (click)="previous()">Newer</button>
        <button type="button" class="btn-outline" data-testid="audit-next" [disabled]="busy() || !page()?.nextCursor" (click)="next()">Older</button>
      </div>
    </div>
  `
})
export class PlatformAuditComponent implements OnInit {
  private readonly api = inject(PlatformAuditApi);
  private readonly tenantsApi = inject(PlatformApi);
  private readonly toast = inject(ToastService);

  protected readonly from = signal(dateBox(new Date(Date.now() - 6 * DAY)));
  protected readonly to = signal(dateBox(new Date()));
  protected readonly operator = signal('');
  protected readonly group = signal('');
  protected readonly action = signal('');
  protected readonly company = signal<{ id: string; name: string } | null>(null);
  protected readonly companyText = signal('');
  protected readonly companyResults = signal<readonly PlatformTenantListItemDto[]>([]);
  protected readonly text = signal('');
  protected readonly failures = signal(false);

  protected readonly filters = signal<PlatformAuditFiltersDto | null>(null);
  protected readonly page = signal<PlatformAuditPageDto | null>(null);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly open = signal<ReadonlySet<string>>(new Set());

  /** The cursors of the pages before this one, newest first: how "Newer" goes back (the server pages forward only). */
  protected readonly cursors = signal<readonly (string | null)[]>([]);
  private currentCursor: string | null = null;
  /** The filters of the page on show: paging and the export use these, not what is typed in the boxes since. */
  private applied: PlatformAuditQuery = {};
  protected readonly shownFrom = signal(0);

  protected readonly rows = computed<readonly PlatformAuditRowDto[]>(() => this.page()?.items ?? []);

  protected readonly rangeProblem = computed<string | null>(() => {
    const f = Date.parse(this.from()), t = Date.parse(this.to());
    if (Number.isNaN(f) || Number.isNaN(t)) return 'Choose both dates.';
    if (t < f) return 'The last date is before the first.';
    if ((t - f) / DAY + 1 > MAX_DAYS) return `A view shows at most ${MAX_DAYS} days. Choose a shorter range.`;
    return null;
  });
  protected readonly rangeOk = computed(() => this.rangeProblem() === null);

  /** The actions to choose from: those of the chosen kind, or all of them. */
  protected readonly actionChoices = computed(() => {
    const all = this.filters()?.actions ?? [];
    return this.group() ? all.filter((a) => a.group === this.group()) : all;
  });

  ngOnInit(): void { void this.apply(); }

  protected rangeChanged(which: 'from' | 'to', value: string): void {
    (which === 'from' ? this.from : this.to).set(value || '');
    if (this.rangeOk()) void this.loadFilters();   // the operators offered are those with a row in the range
  }

  protected groupChanged(value: string): void {
    this.group.set(value);
    if (this.action() && !this.actionChoices().some((a) => a.action === this.action())) this.action.set('');
  }

  private async loadFilters(): Promise<void> {
    const range = instantsOf(this.from(), this.to());
    try { this.filters.set(await firstValueFrom(this.api.filters(range.from, range.to))); } catch { /* the boxes stay as they were; the table says what is wrong when it is asked for */ }
  }

  private query(cursor: string | null): PlatformAuditQuery {
    return {
      ...instantsOf(this.from(), this.to()), operator: this.operator() || undefined, group: this.group() || undefined, action: this.action() || undefined,
      company: this.company()?.id, text: this.text().trim() || undefined, failures: this.failures() || undefined, cursor: cursor ?? undefined
    };
  }

  /** Shows the first page for what is in the boxes now. */
  protected async apply(): Promise<void> {
    if (!this.rangeOk()) return;
    this.applied = this.query(null);
    this.cursors.set([]);
    this.currentCursor = null;
    this.shownFrom.set(0);
    await Promise.all([this.fetch(), this.filters() ? Promise.resolve() : this.loadFilters()]);
  }

  private async fetch(): Promise<void> {
    this.loading.set(true);
    this.busy.set(true);
    this.error.set(null);
    this.open.set(new Set());
    try {
      this.page.set(await firstValueFrom(this.api.list({ ...this.applied, cursor: this.currentCursor ?? undefined })));
    } catch (err) {
      this.page.set(null);
      this.error.set(toApiError(err).message);
    } finally { this.loading.set(false); this.busy.set(false); }
  }

  protected async next(): Promise<void> {
    const cursor = this.page()?.nextCursor;
    if (!cursor) return;
    const after = this.shownFrom() + this.rows().length;
    this.cursors.update((c) => [this.currentCursor, ...c]);
    this.currentCursor = cursor;
    await this.fetch();
    this.shownFrom.set(after);   // the line "showing x to y" follows the rows, so it moves when the next page has arrived
  }

  protected async previous(): Promise<void> {
    const [back, ...rest] = this.cursors();
    if (back === undefined) return;
    this.cursors.set(rest);
    this.currentCursor = back;
    await this.fetch();
    this.shownFrom.update((n) => Math.max(0, n - this.rows().length));
  }

  protected reset(): void {
    this.from.set(dateBox(new Date(Date.now() - 6 * DAY)));
    this.to.set(dateBox(new Date()));
    this.operator.set(''); this.group.set(''); this.action.set(''); this.company.set(null); this.companyText.set(''); this.companyResults.set([]); this.text.set(''); this.failures.set(false);
    this.filters.set(null);
    void this.apply();
  }

  protected toggle(r: PlatformAuditRowDto): void {
    this.open.update((s) => { const n = new Set(s); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; });
  }

  // ---- Company filter ---------------------------------------------------------------------------------------------------------------------

  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  protected searchCompany(value: string): void {
    this.companyText.set(value);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    if (value.trim().length < 2) { this.companyResults.set([]); return; }
    this.searchTimer = setTimeout(async () => {
      try { this.companyResults.set((await firstValueFrom(this.tenantsApi.tenants({ search: value.trim(), pageSize: 8 }))).items); } catch { this.companyResults.set([]); }
    }, 250);
  }

  protected pickCompany(t: PlatformTenantListItemDto): void {
    this.company.set({ id: t.id, name: t.name });
    this.companyResults.set([]);
    this.companyText.set('');
  }

  // ---- Export ---------------------------------------------------------------------------------------------------------------------------------

  /** The file for the filters of the page on show. The console asks for a recent proof in the middle of this if the server wants one. */
  protected async exportCsv(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const file = await firstValueFrom(this.api.exportCsv(this.applied));
      const url = URL.createObjectURL(file.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.toast.success('The file was saved.');
    } catch (err) {
      this.error.set(await exportProblem(err));
    } finally { this.busy.set(false); }
  }
}

/** What went wrong with an export, in the server's own words: a refusal of a file call arrives as a Blob, so its text is read. */
async function exportProblem(err: unknown): Promise<string> {
  const body = (err as { error?: unknown } | null)?.error;
  if (typeof Blob !== 'undefined' && body instanceof Blob) {
    try {
      const message = (JSON.parse(await body.text()) as { message?: string }).message;
      if (message) return message;
    } catch { /* fall through */ }
  }
  return toApiError(err).message;
}
