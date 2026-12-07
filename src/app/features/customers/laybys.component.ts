import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { CompanySettingsDto, OrderRefundDto, PaymentMethod, RefundSlipDto, VoidAuthorizer } from '../../core/models/ops.model';
import { FEATURES, SCREEN_PERMISSIONS } from '../../core/models/rbac.model';
import { percentOf2, round2, sum2 } from '../../core/offline/order-calc';
import { money } from '../../core/receipt/receipt-render';
import { toApiError } from '../../core/services/api.util';
import { AuthService } from '../../core/services/auth.service';
import { BranchContextService } from '../../core/services/branch-context.service';
import { LaybyDto, LaybyStatus, LaybysApi } from '../../core/services/customer.services';
import { OperationSettingsApi, OrdersApi } from '../../core/services/ops.services';
import { DialogComponent, ToastService } from '../../shared/ui/feedback';
import { SlipShareComponent, SlipViewComponent } from '../../shared/ui/refund-slip.components';
import { StatusBadgeComponent } from '../../shared/ui/ui-kit.components';
import { VoidAuthoriserComponent } from '../pos-billing/void-authoriser.component';

/**
 * Laybys at this branch: goods customers have reserved and are paying off. A layby is started on a bill at the till (the bill needs a
 * customer). Here its payments are taken, and it can be cancelled with a supervisor's or administrator's typed authorisation: the
 * customer gets back what they paid less the company's fee, and the goods are free to sell again.
 */
@Component({
    selector: 'zp-laybys',
    imports: [CurrencyPipe, DatePipe, FormsModule, RouterLink, DialogComponent, StatusBadgeComponent, VoidAuthoriserComponent, SlipViewComponent, SlipShareComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-2xl font-bold">Laybys</h1>
      <p class="text-sm text-ink/70">To start one: at the till, put a customer on the bill and press <strong>Layby</strong>.</p>
    </div>
    <div class="mb-3 flex flex-wrap items-center gap-3">
      <label class="text-sm" for="lb-status">Show</label>
      <select id="lb-status" class="app-input max-w-[12rem]" data-testid="lb-status" [ngModel]="status()" (ngModelChange)="status.set($event); load()">
        <option value="Active">Active</option><option value="Overdue">Overdue only</option><option value="Completed">Completed</option><option value="Cancelled">Cancelled</option><option value="">All</option>
      </select>
      <input class="app-input max-w-sm" placeholder="Customer, phone or layby number" aria-label="Search laybys" data-testid="lb-search" [ngModel]="search()" (ngModelChange)="search.set($event)" (keydown.enter)="load()" />
      <button type="button" class="btn-outline" (click)="load()">Search</button>
    </div>
    @if (!branchId()) { <p class="sys-alert sys-alert-warning mb-3" role="status">Choose a branch at the top of the page.</p> }
    @if (readOnly()) { <p class="sys-alert sys-alert-warning mb-3" role="status">Read-only: your subscription limits this screen.</p> }
    @if (error()) { <p class="sys-alert sys-alert-danger mb-3" role="alert" data-testid="lb-error">{{ error() }}</p> }
    @if (notice()) { <p class="sys-alert sys-alert-success mb-3" role="status" data-testid="lb-notice">{{ notice() }}</p> }

    <div class="app-card overflow-x-auto p-0" data-testid="lb-table">
      <table class="app-table">
        <caption class="sr-only">Laybys</caption>
        <thead><tr><th>No.</th><th>Customer</th><th>Goods</th><th>Due</th><th class="text-right">Total</th><th class="text-right">Paid</th><th class="text-right">Still owed</th><th>State</th><th></th></tr></thead>
        <tbody>
          @for (r of rows(); track r.id) {
            <tr [attr.data-testid]="'lb-' + r.customerName">
              <td class="font-mono text-xs">{{ r.number }}</td>
              <td class="font-medium">{{ r.customerName }} <span class="block font-mono text-xs font-normal text-ink/70">{{ r.customerPhone }}</span></td>
              <td>{{ r.items }}</td>
              <td>{{ r.dueDate | date: 'mediumDate' }}</td>
              <td class="text-right font-mono">{{ r.total | currency: currency() : 'symbol-narrow' : '1.2-2' }}</td>
              <td class="text-right font-mono" [attr.data-testid]="'lb-paid-' + r.customerName">{{ r.paid | currency: currency() : 'symbol-narrow' : '1.2-2' }}</td>
              <td class="text-right font-mono" [attr.data-testid]="'lb-balance-' + r.customerName">{{ r.balance | currency: currency() : 'symbol-narrow' : '1.2-2' }}</td>
              <td>
                @if (r.status === 'Active') { <zp-status-badge [tone]="r.overdue ? 'danger' : 'primary'">{{ r.overdue ? 'Overdue' : 'Active' }}</zp-status-badge> }
                @else if (r.status === 'Completed') { <zp-status-badge tone="success">Paid and collected</zp-status-badge> }
                @else { <zp-status-badge tone="danger">Cancelled</zp-status-badge> <span class="block text-xs text-ink/70">{{ r.cancelReason }}; {{ r.refundedOnCancel | currency: currency() : 'symbol-narrow' : '1.2-2' }} given back, authorised by {{ r.cancelAuthorisedByName }}</span> }
              </td>
              <td class="whitespace-nowrap text-right">
                @if (r.status === 'Active' && !readOnly()) {
                  <button type="button" class="btn-outline px-2 py-1 text-sm" [attr.data-testid]="'lb-pay-' + r.customerName" (click)="openPay(r)">Take payment</button>
                  <button type="button" class="btn-ghost px-2 py-1 text-sm text-danger" [attr.data-testid]="'lb-cancel-' + r.customerName" (click)="openCancel(r)">Cancel</button>
                }
                <!-- The slips of a cancel that gave money back, to print or share again: for the people who hold the refund right (the same right that switches a slip's link off). The server decides who may read them. -->
                @if (r.status === 'Cancelled' && holder() && (r.refundedOnCancel ?? 0) > 0) {
                  <button type="button" class="btn-outline px-2 py-1 text-sm" [attr.data-testid]="'lb-view-slips-' + r.customerName" (click)="openSlips(r)">Refund slips</button>
                }
              </td>
            </tr>
          } @empty { <tr><td colspan="9" class="py-8 text-center text-ink/70">{{ loading() ? 'Loading...' : 'Nothing here.' }}</td></tr> }
        </tbody>
      </table>
    </div>
    <p class="mt-2 text-xs text-ink/70">Goods on an active layby stay in the stock count but cannot be sold to someone else. They leave the shelf when the last payment is taken.</p>

    <zp-dialog [open]="dialog() === 'pay'" [title]="'Payment on layby #' + (current()?.number ?? '')" (closed)="dialog.set(null)">
      @if (current(); as c) {
        <form class="space-y-3" (submit)="$event.preventDefault(); pay()">
          <p>{{ c.customerName }}: <strong data-testid="lb-due">{{ c.balance | currency: currency() : 'symbol-narrow' : '1.2-2' }}</strong> still owed.
            @if (c.paid === 0) { <span class="block text-sm text-ink/70">The first payment must be at least {{ c.minimumDeposit | currency: currency() : 'symbol-narrow' : '1.2-2' }}.</span> }</p>
          <div class="grid gap-3 sm:grid-cols-2">
            <div><label class="app-label" for="lb-amount">Amount</label><input id="lb-amount" type="number" min="0" step="0.01" class="app-input" data-testid="lb-amount" [ngModel]="amount()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="amount.set(+$event)" /></div>
            <div><label class="app-label" for="lb-method">Paid by</label>
              <select id="lb-method" class="app-input" data-testid="lb-method" [ngModel]="method()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="method.set($event)">
                @for (m of methods(); track m) { <option [ngValue]="m">{{ m }}</option> }</select></div>
          </div>
          @if (amount() >= c.balance && c.balance > 0) { <p class="text-sm text-ink/80">This pays it off: the goods leave the shelf and the customer collects them.</p> }
          @if (dialogError()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="lb-pay-error">{{ dialogError() }}</p> }
          <div class="flex justify-end gap-2"><button type="button" class="btn-ghost" (click)="dialog.set(null)">Close</button><button type="submit" class="btn-primary touch-target" data-testid="lb-pay-confirm" [disabled]="busy() || !(amount() > 0)">Take payment</button></div>
        </form>
      }
    </zp-dialog>

    <zp-dialog [open]="dialog() === 'cancel'" [title]="'Cancel layby #' + (current()?.number ?? '')" (closed)="dialog.set(null)">
      @if (current(); as c) {
        <div class="space-y-3">
          <p class="text-sm">{{ c.customerName }} has paid {{ c.paid | currency: currency() : 'symbol-narrow' : '1.2-2' }}.
            @if (feePercent() > 0) { The company keeps {{ feePercent() }}% of that ({{ feeOf(c) | currency: currency() : 'symbol-narrow' : '1.2-2' }}) and gives back <strong data-testid="lb-refund">{{ refundOf(c) | currency: currency() : 'symbol-narrow' : '1.2-2' }}</strong>. }
            @else { All of it is given back. }
            Each payment is refunded the way it was made. The goods become available to sell again.</p>
          <div><label class="app-label" for="lb-reason">Why is it cancelled?</label><input id="lb-reason" class="app-input" maxlength="150" data-testid="lb-reason" [ngModel]="reason()" (ngModelChange)="reason.set($event)" /></div>
          @if (dialog() === 'cancel') { <zp-void-authoriser [clearSecret]="attempts()" (changed)="authorizer.set($event)" /> }
          @if (dialogError()) {
            <p class="sys-alert sys-alert-danger" role="alert" data-testid="lb-cancel-error">{{ dialogError() }}
              @if (shiftNeeded()) { <a class="ml-1 font-semibold underline" routerLink="/app/pos/day-management" data-testid="lb-cancel-link">Open Start / End of Day</a> }</p>
          }
          <div class="flex justify-end gap-2"><button type="button" class="btn-ghost" (click)="dialog.set(null)">Keep the layby</button><button type="button" class="btn-primary" data-testid="lb-cancel-confirm" [disabled]="busy() || reason().trim().length < 3 || !authorizer()" (click)="cancel()">Cancel layby</button></div>
        </div>
      }
    </zp-dialog>

    <zp-dialog [open]="slipsFor() !== null" [title]="'Refund slips: layby #' + (cancelledNumber() ?? '')" [wide]="true" (closed)="closeSlips()">
      <div class="space-y-4" data-testid="lb-slips">
        @if (slipsLoading()) {
          <p class="text-ink/70" role="status" data-testid="lb-slips-loading">Reading the layby's bill...</p>
        } @else if (slipsReadProblem()) {
          <p class="sys-alert sys-alert-danger" role="alert" data-testid="lb-slips-read-problem">{{ slipsReadProblem() }}</p>
          <div class="flex justify-end"><button type="button" class="btn-outline touch-target" data-testid="lb-slips-retry" (click)="readSlips()">Try again</button></div>
        } @else if (slips().length === 0 && noSlip().length === 0) {
          <p class="text-sm" data-testid="lb-slips-none">No money went back when this layby was cancelled, so there is no slip.</p>
        } @else {
        <p class="text-sm" data-testid="lb-slips-intro">{{ slipsIntro() }} Print or share each one for {{ cancelledCustomer() }}: the slip is the customer's paper for the money given back.</p>
        @if (slipNotice()) { <p class="sys-alert sys-alert-success" role="status" data-testid="lb-slip-notice">{{ slipNotice() }}</p> }
        @if (slipProblem()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="lb-slip-problem">{{ slipProblem() }}</p> }
        <!-- A payment refunded before refund slips existed has none yet: the server makes it once, when asked, and keeps it (as in the refund window). -->
        @for (r of noSlip(); track r.id) {
          <div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ink/15 p-3" [attr.data-testid]="'lb-no-slip-' + r.id">
            <p class="text-sm">Refund of <strong>{{ r.amount | currency: currency() : 'symbol-narrow' : '1.2-2' }}</strong>, {{ r.madeAtUtc | date: 'medium' }}: made before refund slips existed, so it has no slip yet.</p>
            <button type="button" class="btn-outline touch-target" [attr.data-testid]="'lb-make-slip-' + r.id" [disabled]="slipBusy() !== null" (click)="makeSlip(r)">{{ slipBusy() === r.id ? 'Making the slip...' : 'Make its slip' }}</button>
          </div>
        }
        <ul class="space-y-4">
          @for (s of slips(); track s.id) {
            <li class="rounded-lg border border-ink/15 p-3" [attr.data-testid]="'lb-slip-' + s.number">
              <p class="mb-2 text-sm">Slip {{ s.number }}: <strong>{{ s.amount | currency: s.currencyCode : 'symbol-narrow' : '1.2-2' }}</strong> given back, {{ s.howItWentBack }}</p>
              <div class="grid gap-3 md:grid-cols-[20rem_minmax(0,1fr)]">
                <div class="rounded-lg shadow"><zp-slip-view [slip]="s" [showReason]="true" /></div>
                <zp-slip-share [slip]="s" [canSwitchOff]="holder()" (switchOff)="switchOff(s)" />
              </div>
            </li>
          }
        </ul>
        }
        <div class="flex justify-end"><button type="button" class="btn-primary touch-target" data-testid="lb-slips-close" (click)="closeSlips()">Done</button></div>
      </div>
    </zp-dialog>
  `
})
export class LaybysComponent {
  private readonly api = inject(LaybysApi);
  private readonly ordersApi = inject(OrdersApi);
  private readonly settingsApi = inject(OperationSettingsApi);
  private readonly auth = inject(AuthService);
  private readonly branches = inject(BranchContextService);
  private readonly toast = inject(ToastService);

  protected readonly branchId = this.branches.activeId;
  protected readonly rows = signal<readonly LaybyDto[]>([]);
  protected readonly status = signal<LaybyStatus | 'Overdue' | ''>('Active');
  protected readonly search = signal('');
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly dialog = signal<'pay' | 'cancel' | null>(null);
  protected readonly dialogError = signal<string | null>(null);
  /** The server refused to give cash back because the company asks for a shift running and the person has none: the way to start one is shown beside its sentence. */
  protected readonly shiftNeeded = computed(() => /^Start your shift/.test(this.dialogError() ?? ''));
  protected readonly current = signal<LaybyDto | null>(null);
  protected readonly amount = signal(0);
  protected readonly method = signal<PaymentMethod>('Cash');
  protected readonly reason = signal('');
  protected readonly authorizer = signal<VoidAuthorizer | null>(null);
  protected readonly attempts = signal(0);
  private readonly settings = signal<CompanySettingsDto | null>(null);
  /**
   * The slips window: the slips of one cancelled layby, one for each payment that went back, and the layby they are for (null while the window is shut). They come from the answer to the cancellation
   * (shown at once, the only answer that carries them on the layby) or, when the window is opened again from the row's Refund slips button, from the layby's bill (`GET orders/{id}`: its `refundSlips`).
   */
  protected readonly slips = signal<readonly RefundSlipDto[]>([]);
  protected readonly slipsFor = signal<LaybyDto | null>(null);
  protected readonly cancelledNumber = computed(() => this.slipsFor()?.number ?? null);
  protected readonly cancelledCustomer = computed(() => this.slipsFor()?.customerName ?? 'the customer');
  protected readonly slipNotice = signal<string | null>(null);
  protected readonly slipProblem = signal<string | null>(null);
  /** What the window says about how many payments went back: those with a slip and those whose slip is still to be made (a refund from before slips existed). */
  protected readonly slipsIntro = computed(() => {
    const waiting = this.noSlip().length;
    const total = this.slips().length + waiting;
    const base = total === 1 ? 'One payment went back, so there is one slip.' : `${total} payments went back, so there are ${total} slips, one for each.`;
    return waiting > 0 ? `${base} ${waiting === 1 ? 'One of them was' : `${waiting} of them were`} refunded before refund slips existed, and its slip is made when you ask for it.` : base;
  });
  /** The bill is being read to open the window again. */
  protected readonly slipsLoading = signal(false);
  /** The bill could not be read: the server's sentence, with Try again in the window. */
  protected readonly slipsReadProblem = signal<string | null>(null);
  /** The refunds the bill lists as having no slip yet (made before slips existed): each can ask for its slip. */
  protected readonly noSlip = signal<readonly OrderRefundDto[]>([]);
  /** The refund whose slip is being asked for. */
  protected readonly slipBusy = signal<string | null>(null);
  /** A holder of the refund right may switch a slip's web link off (the server decides again). */
  protected readonly holder = computed(() => this.auth.hasPermission(SCREEN_PERMISSIONS.POS_REFUND_PROCESS));

  protected readonly readOnly = computed(() => this.auth.accessModeFor(FEATURES.CORE_POS) === 'readonly');
  protected readonly currency = computed(() => this.settings()?.currencyCode ?? 'USD');
  protected readonly feePercent = computed(() => this.settings()?.laybyCancelFeePercent ?? 0);
  protected readonly methods = computed<PaymentMethod[]>(() => {
    const s = this.settings();
    const all: PaymentMethod[] = [];
    if (!s || s.allowCashPayments) all.push('Cash');
    if (s?.allowCardPayments) all.push('Card');
    if (s?.allowTransferPayments) all.push('Transfer');
    return all;
  });

  constructor() {
    void this.branches.load();
    void firstValueFrom(this.settingsApi.get()).then((s) => this.settings.set(s)).catch(() => undefined);
    effect(() => { this.branchId(); untracked(() => void this.load()); }, { allowSignalWrites: true });
  }

  /** What is kept on cancelling: the company's percentage of what was paid, to the cent (the server works out the same figure). */
  protected feeOf(c: LaybyDto): number { return percentOf2(c.paid, this.feePercent()); }

  /** What goes back to the customer on cancelling: what they paid less the fee. */
  protected refundOf(c: LaybyDto): number { return sum2(c.paid, -this.feeOf(c)); }

  protected async load(): Promise<void> {
    const branchId = this.branchId();
    if (!branchId) { this.rows.set([]); return; }
    this.loading.set(true);
    this.error.set(null);
    const wanted = this.status();
    try {
      this.rows.set((await firstValueFrom(this.api.list({ branchId, status: wanted === 'Overdue' ? '' : wanted, overdueOnly: wanted === 'Overdue', search: this.search().trim(), pageSize: 200 }))).items);
    } catch (err) { this.error.set(toApiError(err).message); }
    finally { this.loading.set(false); }
  }

  protected openPay(r: LaybyDto): void {
    this.current.set(r);
    this.amount.set(r.paid === 0 ? Math.min(r.minimumDeposit, r.balance) : r.balance);
    this.method.set(this.methods()[0] ?? 'Cash');
    this.dialogError.set(null);
    this.notice.set(null);
    this.dialog.set('pay');
  }

  protected async pay(): Promise<void> {
    const c = this.current();
    if (!c) return;
    this.busy.set(true);
    this.dialogError.set(null);
    const amount = round2(this.amount());
    try {
      const bill = await firstValueFrom(this.ordersApi.pay(c.orderId, {
        method: this.method(), amount, tip: 0, cashTendered: this.method() === 'Cash' ? amount : null, token: null, idempotencyKey: `pay-${crypto.randomUUID()}`, rowVersion: null
      }));
      this.dialog.set(null);
      this.notice.set(bill.status === 'Paid' ? `Layby #${c.number} is paid in full. ${c.customerName} can collect: ${c.items}.` : `Payment taken on layby #${c.number}.`);
      await this.load();
    } catch (err) {
      const e = toApiError(err);
      this.dialogError.set(Object.values(e.fieldErrors ?? {})[0]?.[0] ?? e.message);
    } finally { this.busy.set(false); }
  }

  protected openCancel(r: LaybyDto): void {
    this.current.set(r);
    this.reason.set('');
    this.authorizer.set(null);
    this.dialogError.set(null);
    this.notice.set(null);
    this.dialog.set('cancel');
  }

  protected async cancel(): Promise<void> {
    const c = this.current();
    const authorizer = this.authorizer();
    if (!c || !authorizer) return;
    this.busy.set(true);
    this.dialogError.set(null);
    try {
      const done = await firstValueFrom(this.api.cancel(c.id, this.reason().trim(), authorizer));
      this.dialog.set(null);
      const given = done.refundSlips ?? [];
      this.notice.set((done.refundedOnCancel ?? 0) > 0
        ? `Layby #${c.number} cancelled. Give ${c.customerName} back ${done.refundedOnCancel}.${given.length > 0 ? ` ${given.length === 1 ? 'Its refund slip is' : `Its ${given.length} refund slips are`} ready to print or share.` : ''}`
        : `Layby #${c.number} cancelled. Nothing is refunded.`);
      this.slipNotice.set(null);
      this.slipProblem.set(null);
      this.slipsReadProblem.set(null);
      this.noSlip.set([]);
      this.slips.set(given);    // the slips of what went back are shown at once, to print or share
      this.slipsFor.set(given.length > 0 ? done : null);
      await this.load();
    } catch (err) {
      this.attempts.update((n) => n + 1); // the secret is typed again after a refusal
      this.dialogError.set(toApiError(err).message);
    } finally { this.busy.set(false); }
  }

  protected closeSlips(): void {
    this.slips.set([]);
    this.noSlip.set([]);
    this.slipsFor.set(null);
    this.slipsReadProblem.set(null);
    this.slipsLoading.set(false);
  }

  /** The slips of a cancelled layby again, from the row's Refund slips button: the layby's bill lists the slips of the payments that went back. */
  protected async openSlips(r: LaybyDto): Promise<void> {
    this.notice.set(null);
    this.slipNotice.set(null);
    this.slipProblem.set(null);
    this.slips.set([]);
    this.noSlip.set([]);
    this.slipsFor.set(r);
    await this.readSlips();
  }

  /** Reads the bill of the layby the window is for (again, after a failure). A window shut or moved to another layby meanwhile drops the answer. */
  protected async readSlips(): Promise<void> {
    const layby = this.slipsFor();
    if (!layby) return;
    this.slipsLoading.set(true);
    this.slipsReadProblem.set(null);
    try {
      const bill = await firstValueFrom(this.ordersApi.get(layby.orderId));
      if (this.slipsFor()?.id !== layby.id) return;
      this.slips.set(bill.refundSlips ?? []);
      this.noSlip.set((bill.refunds ?? []).filter((x) => !x.hasSlip));
    } catch (err) {
      if (this.slipsFor()?.id === layby.id) this.slipsReadProblem.set(toApiError(err).message);
    } finally {
      if (this.slipsFor()?.id === layby.id) this.slipsLoading.set(false);
    }
  }

  /** Asks for the slip of a refund made before slips existed: the server makes it once and keeps it, and it is listed with the others. Its sentence is shown if it refuses. */
  protected async makeSlip(r: OrderRefundDto): Promise<void> {
    const layby = this.slipsFor();
    if (!layby || this.slipBusy() !== null) return;
    this.slipNotice.set(null);
    this.slipProblem.set(null);
    this.slipBusy.set(r.id);
    try {
      const slip = await firstValueFrom(this.ordersApi.refundSlip(layby.orderId, r.id));
      if (this.slipsFor()?.id !== layby.id) return;
      this.noSlip.update((list) => list.filter((x) => x.id !== r.id));
      this.slips.update((list) => [...list.filter((x) => x.id !== slip.id), slip].sort((a, b) => a.number - b.number));
      this.slipNotice.set(`The slip of the refund of ${money(r.amount, slip.currencyCode)} is made: slip ${slip.number}.`);
    } catch (err) { this.slipProblem.set(toApiError(err).message); }
    finally { this.slipBusy.set(null); }
  }

  /** A holder of the refund right switches a slip's web link off for good. The server answers with the slip as it now is, and its sentence is shown if it refuses. */
  protected async switchOff(s: RefundSlipDto): Promise<void> {
    const layby = this.slipsFor();
    if (!layby) return;
    this.slipNotice.set(null);
    this.slipProblem.set(null);
    try {
      const now = await firstValueFrom(this.ordersApi.switchOffSlipLink(layby.orderId, s.refundId));
      this.slips.update((list) => list.map((x) => (x.id === now.id ? now : x)));
      this.slipNotice.set(`The link to slip ${now.number} is switched off. The slip can still be printed from here.`);
    } catch (err) { this.slipProblem.set(toApiError(err).message); }
  }
}
