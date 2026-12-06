import { HttpClient } from '@angular/common/http';
import { ApiEnvelope } from '../../core/models/api.model';
import { unwrap } from '../../core/services/api.util';
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, TemplateRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ReportCell, ReportColumn, ReportDto, ReportQuery, ReportRow } from '../../core/models/nav-ops.model';
import { SCREEN_PERMISSIONS } from '../../core/models/rbac.model';
import { InventoryItemDto, SupplierDto } from '../../core/models/ops.model';
import { ReportDefinition } from '../../core/navigation/report-definitions';
import { TenantTimePipe } from '../../core/pipes/tenant-time.pipe';
import { toApiError } from '../../core/services/api.util';
import { AuthService } from '../../core/services/auth.service';
import { BranchContextService } from '../../core/services/branch-context.service';
import { ReportApi, StockGroupApi } from '../../core/services/nav-ops.services';
import { InventoryApi } from '../../core/services/ops.services';
import { LedgerAccountDto, LedgerApi } from '../../core/services/ledger.services';
import { ToastService } from '../../shared/ui/feedback';
import { SearchSelectComponent, SelectOption } from '../../shared/ui/search-select.component';
import { StatusBadgeComponent } from '../../shared/ui/ui-kit.components';
import { badgeTone, downloadBlob, formatCell, formatDateOnly, isNumeric } from './report-format';

const PAGE_SIZES = [25, 50, 100, 200] as const;
/** How many items the item box lists at once: the first of them when nothing is typed, the best matches when something is. */
const ITEM_MATCHES = 50;
/** How long the box waits after the last key before it asks the server, so a word is asked once and not letter by letter. */
const ITEM_SEARCH_WAIT_MS = 250;

/**
 * The shared report screen: filters (only the ones that report supports), summary figures, a server-sorted and server-paged table,
 * the calculation notes, CSV export and print. The server does all the calculating, scoping and permission checks; this only presents.
 * Filters live in the URL, so a refresh, the back button and drill-downs keep them.
 */
@Component({
    selector: 'zp-report-view',
    imports: [NgTemplateOutlet, RouterLink, TenantTimePipe, StatusBadgeComponent, SearchSelectComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="mb-3 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold" data-testid="report-title">{{ title() }}</h1>
        @if (description()) { <p class="mt-1 max-w-3xl text-sm text-ink/80">{{ description() }}</p> }
      </div>
      <div class="no-print flex flex-wrap gap-2">
        <button type="button" class="btn-outline" data-testid="report-refresh" [disabled]="loading()" (click)="load()">Refresh</button>
        @if (canExport()) { <button type="button" class="btn-outline" data-testid="report-export" [disabled]="exporting() || !report()" (click)="exportCsv()">{{ exporting() ? 'Preparing...' : 'Export CSV' }}</button> }
        <button type="button" class="btn-outline" data-testid="report-print" [disabled]="!report()" (click)="print()">Print</button>
      </div>
    </div>

    <form class="no-print app-card mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" (submit)="$event.preventDefault(); apply()" data-testid="report-filters" aria-label="Report filters">
      @if (definition().period === 'range') {
        <div><label class="app-label" for="rf-from">From</label><input id="rf-from" type="date" class="app-input" data-testid="filter-from" [value]="draft().from ?? ''" (input)="set('from', $any($event.target).value)" /></div>
        <div><label class="app-label" for="rf-to">To</label><input id="rf-to" type="date" class="app-input" data-testid="filter-to" [value]="draft().to ?? ''" (input)="set('to', $any($event.target).value)" /></div>
      } @else if (definition().period === 'asof') {
        <div><label class="app-label" for="rf-asof">As at</label><input id="rf-asof" type="date" class="app-input" data-testid="filter-asof" [value]="draft().asOf ?? ''" (input)="set('asOf', $any($event.target).value)" /></div>
      }
      @if (definition().branch && branches.branches().length > 0) {
        <div><label class="app-label" for="rf-branch">Branch</label>
          <zp-search-select inputId="rf-branch" testId="filter-branch" noun="branch" placeholder="Search branches" [emptyLabel]="branches.branches().length > 1 ? 'All my branches' : branches.branches()[0].name"
                            [options]="branchOptions()" [value]="draft().branchId ?? null" (valueChange)="set('branchId', $event)" /></div>
      }
      @if (definition().group && groups().length > 0) {
        <div><label class="app-label" for="rf-group">Stock group</label>
          <zp-search-select inputId="rf-group" testId="filter-group" emptyLabel="All groups" noun="group" placeholder="Search groups"
                            [options]="groups()" [value]="draft().groupId ?? null" (valueChange)="set('groupId', $event)" /></div>
      }
      @if (definition().supplier) {
        <div><label class="app-label" for="rf-sup">Supplier</label>
          <zp-search-select inputId="rf-sup" testId="filter-supplier" [emptyLabel]="definition().supplierRequired ? 'Choose a supplier...' : 'All suppliers'" noun="supplier" placeholder="Search suppliers"
                            [options]="supplierOptions()" [value]="draft().supplierId ?? null" (valueChange)="set('supplierId', $event)" /></div>
      }
      @if (definition().account; as acct) {
        <div data-testid="filter-account-field"><label class="app-label" for="rf-account">Account</label>
          <zp-search-select inputId="rf-account" testId="filter-account" [emptyLabel]="acct.required ? 'Choose an account...' : 'All accounts'" noun="account" placeholder="Search accounts by code or name"
                            [options]="accountOptions()" [value]="draft().accountId ?? null" (valueChange)="set('accountId', $event)" /></div>
      }
      @if (definition().staff; as staffLabel) {
        <div><label class="app-label" for="rf-staff">{{ staffLabel }}</label>
          <zp-search-select inputId="rf-staff" testId="filter-staff" emptyLabel="Everyone" noun="person" placeholder="Search people"
                            [options]="staffOptions()" [value]="draft().staffId ?? null" (valueChange)="set('staffId', $event)" /></div>
      }
      @if (definition().item && itemsExist()) {
        <zp-search-select label="Item" [remote]="true" [busy]="itemSearching()" [options]="itemOptions()" [value]="draft().itemId ?? null" [valueLabel]="itemName()" [moreText]="itemSearching() ? null : itemMore()"
                          placeholder="Search items by name, code or barcode" noun="item" testId="filter-item" (queryChange)="findItems($event)" (valueChange)="chooseItem($event)" />
      }
      @if (definition().view; as v) {
        <div><label class="app-label" for="rf-view">{{ v.label }}</label>
          <select id="rf-view" class="app-input" data-testid="filter-view" (change)="set('type', $any($event.target).value)">
            @for (o of v.options; track o.value) { <option [value]="o.value" [selected]="(draft().type ?? v.default) === o.value">{{ o.label }}</option> }</select></div>
      }
      @if (definition().status; as st) {
        <div><label class="app-label" for="rf-status">{{ st.label }}</label>
          <select id="rf-status" class="app-input" data-testid="filter-status" (change)="set('status', $any($event.target).value)">
            @for (o of st.options; track o.value) { <option [value]="o.value" [selected]="(draft().status ?? st.default ?? st.options[0].value) === o.value">{{ o.label }}</option> }</select></div>
      }
      @if (definition().method; as md) {
        <div><label class="app-label" for="rf-method">{{ md.label }}</label>
          <select id="rf-method" class="app-input" data-testid="filter-method" (change)="set('method', $any($event.target).value)">
            @for (o of md.options; track o.value) { <option [value]="o.value" [selected]="(draft().method ?? '') === o.value">{{ o.label }}</option> }</select></div>
      }
      @if (definition().flag; as fl) {
        <div><label class="app-label" for="rf-flag">{{ fl.label }}</label>
          <select id="rf-flag" class="app-input" data-testid="filter-flag" (change)="set('flag', $any($event.target).value)">
            @for (o of fl.options; track o.value) { <option [value]="o.value" [selected]="(draft().flag ?? '') === o.value">{{ o.label }}</option> }</select></div>
      }
      @if (definition().amount) {
        <div><label class="app-label" for="rf-min">Amount from</label><input id="rf-min" type="number" min="0" step="0.01" class="app-input" data-testid="filter-min-amount" [value]="draft().minAmount ?? ''" (input)="set('minAmount', $any($event.target).value)" /></div>
        <div><label class="app-label" for="rf-max">Amount to</label><input id="rf-max" type="number" min="0" step="0.01" class="app-input" data-testid="filter-max-amount" [value]="draft().maxAmount ?? ''" (input)="set('maxAmount', $any($event.target).value)" /></div>
      }
      @if (definition().warningDays; as w) {
        <div><label class="app-label" for="rf-warn">{{ w.label }}</label><input id="rf-warn" type="number" min="1" max="730" class="app-input" data-testid="filter-warning" [value]="draft().warningDays ?? ''" [placeholder]="'' + w.default" (input)="set('warningDays', $any($event.target).value)" /></div>
      }
      @if (definition().buckets) {
        <div><label class="app-label" for="rf-buckets">Age buckets (days)</label><input id="rf-buckets" class="app-input" data-testid="filter-buckets" placeholder="30,60,90,180" [value]="draft().buckets ?? ''" (input)="set('buckets', $any($event.target).value)" /></div>
      }
      @if (definition().search) {
        <div class="sm:col-span-2"><label class="app-label" for="rf-search">Search</label><input id="rf-search" type="search" class="app-input" data-testid="filter-search" [placeholder]="definition().search!" [value]="draft().search ?? ''" (input)="set('search', $any($event.target).value)" /></div>
      }
      @if (definition().compare) {
        <label class="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" data-testid="filter-compare" [checked]="!!draft().compare" (change)="set('compare', $any($event.target).checked)" /> Compare with the previous period</label>
      }
      <div class="flex items-end gap-2 sm:col-span-2 lg:col-span-1">
        <button type="submit" class="btn-primary" data-testid="filter-apply" [disabled]="loading()">Apply</button>
        <button type="button" class="btn-ghost" data-testid="filter-reset" (click)="reset()">Reset</button>
      </div>
    </form>

    @if (needsInput()) {
      <p class="sys-alert sys-alert-info" role="status" data-testid="report-needs-input">{{ needsInput() }}</p>
    } @else if (error()) {
      <div class="sys-alert sys-alert-danger flex flex-wrap items-center justify-between gap-2" role="alert" data-testid="report-error">
        <span>{{ error() }}</span><button type="button" class="btn-outline px-2 py-1 text-sm" (click)="load()">Try again</button></div>
    } @else if (loading() && !report()) {
      <p class="py-10 text-center text-ink/70" role="status" data-testid="report-loading">Loading report...</p>
    }

    @if (visibleReport(); as r) {
      @if (r.integrationStatus === 'not_configured') {
        <p class="sys-alert sys-alert-warning mb-3" role="status" data-testid="report-integration">No integration is configured, so online figures are blank. Nothing is estimated or assumed.</p>
      }
      @if (r.truncated) { <p class="sys-alert sys-alert-warning mb-3" role="status">The result was cut at its limit. Narrow the filters to see everything.</p> }

      <div class="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink/70" data-testid="report-applied">
        <span>Generated {{ r.generatedAtUtc | tenantTime }} ({{ r.timeZoneId }})</span>
        @if (r.from) { <span>Period {{ date(r.from) }} to {{ date(r.to!) }}</span> }
        <span>Currency {{ r.currencyCode }}</span>
        @if (definition().branch && branches.branches().length > 0) { <span class="app-badge app-badge-primary" data-testid="report-scope">{{ branchScope(r) }}</span> }
        @for (f of filterChips(r); track f.key) { <span class="app-badge app-badge-primary">{{ f.key }}: {{ f.value }}</span> }
      </div>

      @if (r.summary.length > 0) {
        <div class="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="report-summary">
          @for (m of r.summary; track m.label) {
            <div class="app-card"><p class="text-xs font-medium uppercase tracking-wide text-ink/70">{{ m.label }}</p>
              <p class="mt-1 text-xl font-bold">{{ metric(m, r) }}</p>@if (m.hint) { <p class="mt-1 text-xs text-ink/70">{{ m.hint }}</p> }</div>
          }
        </div>
      }

      <div class="no-print mb-2 flex flex-wrap items-center justify-between gap-2">
        <p class="text-sm text-ink/80" data-testid="report-count">{{ r.total === 0 ? 'No rows' : 'Showing ' + first() + '-' + last() + ' of ' + r.total }}</p>
        <details class="relative text-sm"><summary class="btn-ghost cursor-pointer px-2 py-1">Columns</summary>
          <div class="absolute right-0 z-10 mt-1 max-h-72 w-56 overflow-auto rounded-lg border border-ink/20 bg-panel p-2 shadow-lg">
            @for (c of allColumns(); track c.key) { <label class="flex items-center gap-2 py-1"><input type="checkbox" [checked]="isShown(c.key)" (change)="toggleColumn(c.key)" /> {{ c.label }}</label> }
          </div></details>
      </div>

      <div class="app-card overflow-x-auto p-0" data-testid="report-table">
        <table class="app-table">
          <caption class="sr-only">{{ title() }}</caption>
          <thead><tr>
            @if (definition().selectable) { <th class="no-print w-8"><input type="checkbox" aria-label="Select all rows" [checked]="allSelected()" (change)="toggleAll()" /></th> }
            @for (c of columns(); track c.key) {
              <th [class.text-right]="numeric(c)" [attr.aria-sort]="sortAria(c)">
                @if (c.sortable) { <button type="button" class="inline-flex items-center gap-1 font-semibold hover:underline" (click)="sortBy(c.key)">{{ c.label }}{{ c.unit ? ' (' + c.unit + ')' : '' }} <span aria-hidden="true">{{ arrow(c.key) }}</span></button> }
                @else { {{ c.label }}{{ c.unit ? ' (' + c.unit + ')' : '' }} }
              </th>
            }
            @if (hasItemLink()) { <th class="no-print"></th> }
            @if (rowActions()) { <th class="no-print"></th> }
          </tr></thead>
          <tbody>
            @for (row of r.rows; track $index) {
              <tr>
                @if (definition().selectable) { <td class="no-print"><input type="checkbox" [attr.aria-label]="'Select row ' + ($index + 1)" [checked]="isSelected(row)" (change)="toggleRow(row)" /></td> }
                @for (c of columns(); track c.key) {
                  <td [class.text-right]="numeric(c)" [class.whitespace-nowrap]="numeric(c)" [class.italic]="notRecorded(row[c.key], c)" [attr.data-state]="notRecorded(row[c.key], c) ? 'not-recorded' : null">
                    @switch (c.type) {
                      @case ('datetime') { {{ str(row[c.key]) | tenantTime }} }
                      @case ('badge') { @if (row[c.key]) { <zp-status-badge [tone]="tone(str(row[c.key]) ?? '')">{{ row[c.key] }}</zp-status-badge> } }
                      @default { {{ cell(row[c.key], c, r.currencyCode) }} }
                    }
                  </td>
                }
                @if (hasItemLink()) { <td class="no-print whitespace-nowrap text-right">@if (row[definition().itemIdColumn!]; as id) { <a class="btn-ghost px-2 py-1 text-sm" [routerLink]="'/app/inventory/reports/items-history'" [queryParams]="historyParams(id)">History</a> }</td> }
                @if (rowActions(); as tpl) { <td class="no-print whitespace-nowrap text-right"><ng-container [ngTemplateOutlet]="tpl" [ngTemplateOutletContext]="{ $implicit: row }" /></td> }
              </tr>
            } @empty {
              <tr><td [attr.colspan]="columns().length + 3" class="py-8 text-center text-ink/70" data-testid="report-empty">Nothing matches these filters.</td></tr>
            }
            @if (r.totals; as t) {
              <tr class="font-bold" data-testid="report-totals">
                @if (definition().selectable) { <td></td> }
                @for (c of columns(); track c.key) { <td [class.text-right]="numeric(c)">{{ cell(t[c.key], c, r.currencyCode) }}</td> }
                @if (hasItemLink()) { <td></td> }
                @if (rowActions()) { <td></td> }
              </tr>
            }
          </tbody>
        </table>
      </div>

      <nav class="no-print mt-3 flex flex-wrap items-center justify-between gap-2" aria-label="Pages">
        <label class="flex items-center gap-2 text-sm">Rows per page
          <select class="app-input w-auto py-1" data-testid="page-size" (change)="setPageSize(+$any($event.target).value)">@for (n of pageSizes; track n) { <option [value]="n" [selected]="r.pageSize === n">{{ n }}</option> }</select></label>
        <div class="flex items-center gap-2 text-sm">
          <button type="button" class="btn-outline px-3 py-1" data-testid="page-prev" [disabled]="r.page <= 1 || loading()" (click)="goTo(r.page - 1)">Previous</button>
          <span>Page {{ r.page }} of {{ pages() }}</span>
          <button type="button" class="btn-outline px-3 py-1" data-testid="page-next" [disabled]="r.page >= pages() || loading()" (click)="goTo(r.page + 1)">Next</button>
        </div>
      </nav>

      @if (r.notes.length > 0) {
        <section class="mt-6 rounded-xl border border-ink/10 bg-panel p-4" aria-label="How this report is calculated" data-testid="report-notes">
          <h2 class="mb-2 text-sm font-semibold">How to read this report</h2>
          <ul class="list-disc space-y-1 pl-5 text-sm text-ink/85">@for (n of r.notes; track $index) { <li>{{ n }}</li> }</ul>
        </section>
      }
    }
  `
})
export class ReportViewComponent implements OnInit {
  readonly definition = input.required<ReportDefinition>();
  readonly title = input.required<string>();
  readonly description = input('');
  /** Filters fixed by the host screen (not shown, always sent). */
  readonly fixed = input<ReportQuery>({});
  /** Keep the filters in the address bar (the route screens do; an embedded report does not). */
  readonly syncUrl = input(true);
  /** A template rendered in a last column of every row (the host supplies the buttons; the row is its context). */
  readonly rowActions = input<TemplateRef<{ $implicit: ReportRow }> | null>(null);
  readonly selection = output<readonly ReportRow[]>();
  readonly loaded = output<ReportDto>();

  protected readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  protected readonly branches = inject(BranchContextService);
  private readonly api = inject(ReportApi);
  private readonly groupApi = inject(StockGroupApi);
  private readonly inventory = inject(InventoryApi);
  private readonly ledger = inject(LedgerApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);
  private readonly destroyed = inject(DestroyRef);

  protected readonly pageSizes = PAGE_SIZES;
  protected readonly draft = signal<ReportQuery>({});
  private readonly applied = signal<ReportQuery>({});
  protected readonly report = signal<ReportDto | null>(null);
  protected readonly loading = signal(false);
  protected readonly exporting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly groups = signal<readonly SelectOption[]>([]);
  protected readonly suppliers = signal<readonly SupplierDto[]>([]);
  protected readonly accounts = signal<readonly LedgerAccountDto[]>([]);
  protected readonly staff = signal<readonly { id: string; name: string }[]>([]);
  /** The items the box lists now: the first ones, or the ones that fit what was typed (the server does the finding, so a large catalogue is fully reachable). */
  protected readonly itemOptions = signal<readonly SelectOption[]>([]);
  /** The company has stock items at all (the box is not drawn for a company with none). */
  protected readonly itemsExist = signal(false);
  protected readonly itemSearching = signal(false);
  protected readonly itemMore = signal<string | null>(null);
  /** The name of the item chosen, kept apart from the list because a later search may no longer hold it (and an item named in the address is not in the first list). */
  private readonly chosenItem = signal<{ id: string; name: string } | null>(null);
  protected readonly itemName = computed(() => { const id = this.draft().itemId; return id && this.chosenItem()?.id === id ? this.chosenItem()!.name : null; });
  private itemQuery = '';
  private itemSeq = 0;
  private itemTimer: ReturnType<typeof setTimeout> | null = null;
  protected readonly branchOptions = computed<readonly SelectOption[]>(() => (this.branches.branches().length > 1 ? this.branches.branches().map((b) => ({ value: b.id, label: b.name })) : []));
  protected readonly supplierOptions = computed<readonly SelectOption[]>(() => this.suppliers().map((x) => ({ value: x.id, label: x.name })));
  /**
   * Every account, a switched-off one too (its history is still worth reading), named by code and name so either can be typed. An account that another screen keeps says so, but is not greyed:
   * its statement is read, not typed into, and is the way to see what that screen has posted to it (FND-243).
   */
  protected readonly accountOptions = computed<readonly SelectOption[]>(() => this.accounts().map((a) => ({ value: a.id, label: `${a.code} ${a.name}${a.isActive ? '' : ' (switched off)'}`, description: a.keptBy ? `${a.type}, kept by ${a.keptBy}` : a.type })));
  protected readonly staffOptions = computed<readonly SelectOption[]>(() => this.staff().map((p) => ({ value: p.id, label: p.name })));
  protected readonly hidden = signal<ReadonlySet<string>>(new Set());
  private readonly selected = signal<ReadonlyMap<string, ReportRow>>(new Map());
  private seq = 0;

  protected readonly canExport = computed(() => this.auth.hasPermission(SCREEN_PERMISSIONS.REPORTS_EXPORT));
  /** The report to show: none while an input is still missing or the last run failed. */
  protected readonly visibleReport = computed(() => (this.needsInput() || this.error() ? null : this.report()));
  protected readonly allColumns = computed<readonly ReportColumn[]>(() => (this.report()?.columns ?? []).filter((c) => c.type !== 'id'));
  /** Columns the person asked to see although the definition leaves them out for the status on show. */
  private readonly shownAnyway = signal<ReadonlySet<string>>(new Set());
  /** The columns the definition leaves out for the status on show (what is asked for when nothing was chosen counts as the status on show). */
  private readonly leftOut = computed<ReadonlySet<string>>(() => {
    const rule = this.definition().hideWhen;
    const status = this.applied().status ?? this.definition().status?.default;
    return rule && status === rule.status ? new Set(rule.columns) : new Set<string>();
  });
  protected readonly columns = computed(() => this.allColumns().filter((c) => this.isShown(c.key)));
  protected readonly pages = computed(() => { const r = this.report(); return r ? Math.max(1, Math.ceil(r.total / r.pageSize)) : 1; });
  protected readonly hasItemLink = computed(() => !!this.definition().itemIdColumn && this.auth.hasPermission(SCREEN_PERMISSIONS.INVENTORY_REPORT_HISTORY));
  protected readonly allSelected = computed(() => { const r = this.report(); return !!r && r.rows.length > 0 && r.rows.every((x) => this.selected().has(this.rowKey(x))); });

  /** What the person must still choose before this report can run. */
  protected readonly needsInput = computed(() => {
    const d = this.definition();
    const q = { ...this.applied(), ...this.fixed() };
    if (d.itemRequired && !q.itemId) return 'Choose an item to see its history.';
    if (d.supplierRequired && !q.supplierId) return 'Choose a supplier to see their statement.';
    if (d.account?.required && !q.accountId) return 'Choose an account to see its statement.';
    return null;
  });

  constructor() {
    // Run whenever the applied filters change (including from the address bar).
    effect(() => {
      const q = this.applied();
      const need = untracked(() => this.needsInput());
      if (!need) untracked(() => void this.load(q));
    });
  }

  ngOnInit(): void {
    void this.branches.load();
    const fromUrl = this.queryFromUrl();
    this.draft.set(fromUrl);
    this.applied.set(fromUrl);
    void this.loadLookups();
    void this.nameTheItemInTheAddress();
    this.destroyed.onDestroy(() => { if (this.itemTimer) clearTimeout(this.itemTimer); });
    if (this.syncUrl()) {
      const sub = this.route.queryParamMap.subscribe(() => {
        const next = this.queryFromUrl();
        if (JSON.stringify(next) !== JSON.stringify(this.applied())) { this.draft.set(next); this.applied.set(next); void this.nameTheItemInTheAddress(); }
      });
      this.destroyed.onDestroy(() => sub.unsubscribe());
    }
  }

  // ---- filter handling -----------------------------------------------------------------------

  protected set(key: keyof ReportQuery, raw: unknown): void {
    const value = raw === '' || raw === null || raw === undefined || raw === false ? undefined : key === 'warningDays' ? Number(raw) || undefined : raw;
    this.draft.update((d) => ({ ...d, [key]: value as never, page: undefined }));
  }

  protected apply(): void {
    const q = { ...this.draft(), page: 1 };
    this.applied.set(q);
    this.pushUrl(q);
  }

  protected reset(): void {
    this.draft.set({});
    this.applied.set({});
    this.pushUrl({});
  }

  protected sortBy(key: string): void {
    const cur = this.applied();
    const q = { ...cur, sort: key, desc: cur.sort === key ? !cur.desc : false, page: 1 };
    this.draft.update((d) => ({ ...d, sort: q.sort, desc: q.desc }));
    this.applied.set(q);
    this.pushUrl(q);
  }

  protected goTo(page: number): void {
    const q = { ...this.applied(), page };
    this.applied.set(q);
    this.pushUrl(q);
  }

  protected setPageSize(size: number): void {
    const q = { ...this.applied(), pageSize: size, page: 1 };
    this.applied.set(q);
    this.pushUrl(q);
  }

  protected arrow(key: string): string {
    const q = this.applied();
    return q.sort === key ? (q.desc ? '▼' : '▲') : '';
  }

  protected sortAria(c: ReportColumn): string | null {
    const q = this.applied();
    return q.sort === c.key ? (q.desc ? 'descending' : 'ascending') : c.sortable ? 'none' : null;
  }

  // ---- data ----------------------------------------------------------------------------------

  /** Re-runs the report (a host calls this after an action changed the data). */
  async load(query?: ReportQuery): Promise<void> {
    const q = this.effectiveQuery(query ?? this.applied());
    const mine = ++this.seq;
    this.loading.set(true);
    this.error.set(null);
    try {
      const result = await firstValueFrom(this.api.run(this.definition().path, q));
      if (mine !== this.seq) return;
      this.report.set(result);
      this.loaded.emit(result);
      // Fill empty date boxes with the period the server actually used, so what is shown is what was run.
      this.draft.update((d) => ({ ...d, from: d.from ?? result.from ?? undefined, to: d.to ?? result.to ?? undefined }));
    } catch (err) {
      if (mine !== this.seq) return;
      this.report.set(null);
      this.error.set(toApiError(err).message);
    } finally {
      if (mine === this.seq) this.loading.set(false);
    }
  }

  protected async exportCsv(): Promise<void> {
    this.exporting.set(true);
    try {
      const blob = await firstValueFrom(this.api.exportCsv(this.definition().path, this.effectiveQuery(this.applied())));
      downloadBlob(blob, `${this.report()?.key ?? 'report'}.csv`);
      this.toast.success('Export ready. It was recorded in the activity log.');
    } catch (err) {
      this.toast.error(toApiError(err).status === 403 ? 'You can view this report but you are not allowed to export it.' : 'The export failed. Try again.');
    } finally { this.exporting.set(false); }
  }

  protected print(): void {
    window.print();
  }

  private effectiveQuery(q: ReportQuery): ReportQuery {
    const d = this.definition();
    const merged: ReportQuery = { ...q, ...this.fixed() };
    if (!merged.type && d.view?.default) merged.type = d.view.default;
    if (!merged.status && d.status?.default) merged.status = d.status.default;
    if (!merged.sort && d.sort) { merged.sort = d.sort; merged.desc = d.desc; }
    if (!merged.page) merged.page = 1;
    if (!merged.pageSize) merged.pageSize = 50;
    return merged;
  }

  private async loadLookups(): Promise<void> {
    const d = this.definition();
    const tasks: Promise<void>[] = [];
    if (d.group) tasks.push(firstValueFrom(this.groupApi.list(true)).then((l) => this.groups.set(l.map((g) => ({ value: g.id, label: g.name + (g.isActive ? '' : ' (inactive)') })))).catch(() => undefined));
    if (d.staff) tasks.push(firstValueFrom(this.http.get<ApiEnvelope<{ id: string; name: string }[]>>('/api/v1/me/colleagues').pipe(unwrap())).then((l) => this.staff.set(l)).catch(() => undefined));
    if (d.supplier) tasks.push(firstValueFrom(this.inventory.suppliers()).then((l) => this.suppliers.set(l)).catch(() => undefined));
    if (d.account) tasks.push(firstValueFrom(this.ledger.accounts(true)).then((l) => this.accounts.set(l)).catch(() => this.toast.error('The accounts could not be read, so none can be chosen yet. Refresh the report to try again.')));
    if (d.item) tasks.push(this.findItems(''));
    await Promise.all(tasks);
  }

  // ---- the item box --------------------------------------------------------------------------

  /** Asks the server which items fit what was typed (nothing typed: the first ones), a moment after the last key; an answer to an older word is thrown away. */
  protected findItems(typed: string): Promise<void> {
    const text = typed.trim();
    if (this.itemTimer) clearTimeout(this.itemTimer);
    if (text === this.itemQuery && this.itemsExist() && !this.itemSearching()) return Promise.resolve();   // the list on show already answers it
    const mine = ++this.itemSeq;
    this.itemSearching.set(true);
    return new Promise((done) => {
      this.itemTimer = setTimeout(async () => {
        try {
          const page = await firstValueFrom(this.inventory.items({ search: text || undefined, pageSize: ITEM_MATCHES }));
          if (mine !== this.itemSeq) return;
          this.itemOptions.set(page.items.map((i: InventoryItemDto) => ({ value: i.id, label: i.name, description: i.sku ?? undefined })));
          this.itemQuery = text;
          if (!text && page.total > 0) this.itemsExist.set(true);
          this.itemMore.set(page.total > page.items.length ? `Showing the first ${page.items.length} of ${page.total}${text ? ' that fit' : ' items'}. Type more of the name, code or barcode to narrow it.` : null);
        } catch {
          if (mine !== this.itemSeq) return;
          this.itemOptions.set([]);
          this.itemMore.set('The items could not be searched. Type again to try once more.');
          if (!this.itemsExist()) this.toast.error('The items could not be read, so they cannot be chosen yet. Refresh the report to try again.');
        } finally {
          if (mine === this.itemSeq) this.itemSearching.set(false);
          done();
        }
      }, text === '' ? 0 : ITEM_SEARCH_WAIT_MS);
    });
  }

  protected chooseItem(id: string): void {
    const found = this.itemOptions().find((o) => o.value === id);
    if (found) this.chosenItem.set({ id, name: found.label });
    this.set('itemId', id);
  }

  /** An item named in the address (a drill-down from a report row, a reload) is not among the first ones listed: its name is read so the box can say it. */
  private async nameTheItemInTheAddress(): Promise<void> {
    const id = this.draft().itemId;
    if (!id || this.chosenItem()?.id === id) return;
    try {
      const item = await firstValueFrom(this.inventory.item(id));
      if (this.draft().itemId === id) this.chosenItem.set({ id, name: item.name });
    } catch { /* the item is gone or may not be read: the report says what it found, and the box stays empty */ }
  }

  // ---- selection (re-order) ------------------------------------------------------------------

  private rowKey = (r: ReportRow): string => `${r['itemId']}|${r['branchId']}|${r['name'] ?? ''}`;
  protected isSelected = (r: ReportRow): boolean => this.selected().has(this.rowKey(r));

  protected toggleRow(r: ReportRow): void {
    this.selected.update((m) => { const n = new Map(m); const k = this.rowKey(r); n.has(k) ? n.delete(k) : n.set(k, r); return n; });
    this.selection.emit([...this.selected().values()]);
  }

  protected toggleAll(): void {
    const rows = this.report()?.rows ?? [];
    const all = this.allSelected();
    this.selected.update((m) => { const n = new Map(m); for (const r of rows) all ? n.delete(this.rowKey(r)) : n.set(this.rowKey(r), r); return n; });
    this.selection.emit([...this.selected().values()]);
  }

  // ---- display helpers -----------------------------------------------------------------------

  protected numeric = (c: ReportColumn): boolean => isNumeric(c.type);
  protected str = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
  protected tone = badgeTone;
  protected date = formatDateOnly;
  /** A cell of a column the report calls "not recorded" (a figure that was never kept for an old bill) says so in words; any other empty cell stays empty. */
  protected notRecorded = (value: ReportCell | undefined, c: ReportColumn): boolean => (value === null || value === undefined || value === '') && !!this.definition().notRecorded?.includes(c.key);
  protected cell = (value: ReportCell, c: ReportColumn, currency: string): string => (this.notRecorded(value, c) ? 'not recorded' : formatCell(value, c, currency, this.definition().percentDecimals));
  protected first = (): number => { const r = this.report(); return r ? (r.page - 1) * r.pageSize + 1 : 0; };
  protected last = (): number => { const r = this.report(); return r ? Math.min(r.total, (r.page - 1) * r.pageSize + r.rows.length) : 0; };

  protected metric(m: { value: string | number | boolean | null; type: string }, r: ReportDto): string {
    return formatCell(m.value, { key: '', label: '', type: m.type as ReportColumn['type'], unit: null, sortable: false }, r.currencyCode) || '-';
  }

  protected filterChips(r: ReportDto): { key: string; value: string }[] {
    return Object.entries(r.filters).filter(([k]) => k !== 'view' && k !== 'branch').map(([key, value]) => ({ key, value }));
  }

  /** Which branches the figures cover, in words: one branch by name, or all of the ones this person may see. */
  protected branchScope(r: ReportDto): string {
    const list = this.branches.branches();
    const one = r.filters['branch'];
    if (one) return list.find((b) => b.id === one)?.name ?? 'One branch';
    return list.length > 1 ? 'All my branches' : list[0]?.name ?? 'All branches';
  }

  protected isShown(key: string): boolean {
    return !this.hidden().has(key) && (!this.leftOut().has(key) || this.shownAnyway().has(key));
  }

  protected toggleColumn(key: string): void {
    const flip = (s: ReadonlySet<string>): ReadonlySet<string> => { const n = new Set(s); n.has(key) ? n.delete(key) : n.add(key); return n; };
    if (this.leftOut().has(key)) this.shownAnyway.update(flip); else this.hidden.update(flip);
  }

  protected historyParams(id: string | number | boolean): Record<string, string> {
    const a = this.applied();
    return { itemId: String(id), ...(a.branchId ? { branchId: a.branchId } : {}) };
  }

  // ---- url -----------------------------------------------------------------------------------

  private pushUrl(q: ReportQuery): void {
    if (!this.syncUrl()) return;
    const params: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== '') params[k] = v as string | number | boolean;
    void this.router.navigate([], { relativeTo: this.route, queryParams: params, replaceUrl: true });
  }

  private queryFromUrl(): ReportQuery {
    if (!this.syncUrl()) return {};
    const m = this.route.snapshot.queryParamMap;
    const q: Record<string, unknown> = {};
    for (const key of ['from', 'to', 'asOf', 'branchId', 'groupId', 'itemId', 'staffId', 'supplierId', 'accountId', 'search', 'status', 'type', 'buckets', 'sort', 'method', 'flag', 'minAmount', 'maxAmount']) { const v = m.get(key); if (v) q[key] = v; }
    for (const key of ['warningDays', 'page', 'pageSize']) { const v = m.get(key); if (v && !Number.isNaN(Number(v))) q[key] = Number(v); }
    for (const key of ['compare', 'desc']) if (m.get(key) === 'true') q[key] = true;
    return q as ReportQuery;
  }
}
