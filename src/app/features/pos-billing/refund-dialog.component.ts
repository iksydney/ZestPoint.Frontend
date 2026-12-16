import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, Injector, LOCALE_ID, afterNextRender, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { OrderDto, OrderRefundDto, PaymentDto, RefundSlipDto, VoidAuthorizer } from '../../core/models/ops.model';
import { round2, sum2 } from '../../core/offline/order-calc';
import { SCREEN_PERMISSIONS } from '../../core/models/rbac.model';
import { toApiError } from '../../core/services/api.util';
import { AuthService } from '../../core/services/auth.service';
import { OperationSettingsApi, OrdersApi } from '../../core/services/ops.services';
import { ShiftStore } from '../../core/services/shift-store.service';
import { SyncAgentService } from '../../core/services/sync-agent.service';
import { DialogComponent } from '../../shared/ui/feedback';
import { SlipShareComponent, SlipViewComponent } from '../../shared/ui/refund-slip.components';
import { VoidAuthoriserComponent } from './void-authoriser.component';

/** The sentence the server answers (409) when the company wants a shift running before cash is given back and the person has none. */
const SHIFT_NEEDED = /^Start your shift/;

/**
 * Refunds some or all of one payment of a paid bill: how much, why, who approves it, and where the money goes back to. The same words and rules as the phone's
 * Refund sheet (`refund_sheet.dart`), by the same route (`POST orders/{id}/payments/{paymentId}/refunds/authorised`):
 *  - whoever takes payment may start a refund; a person who holds the refund right (`pos.refund.process`: the General Manager, the Company Administrator, the owner) needs
 *    nobody else, anyone else has a holder type their own staff code and PIN (or e-mail and password) for this refund, the sheet the voids use. The server decides who may;
 *  - the amount is never more than what was paid on that payment less what was refunded (checked here for the person's sake and again by the server, whose sentence is
 *    shown when it refuses, for instance when someone else refunded in the meantime);
 *  - the reason is required; one idempotency key is kept for a try until the server has answered, so a repeat after a lost signal is recorded once;
 *  - it needs the server, so nothing is queued: offline it says so and does nothing;
 *  - the refund is answered with its slip (credit note), shown at once with Print and Share, and the bill's earlier slips are listed to be opened again; a holder of the refund right may switch a
 *    slip's web link off. A company that asks for a shift before cash goes back has the person told so, with the way to start one (and the server's sentence when it refuses).
 * One dialog with two views (the bill's payments, then one payment's form) so that no dialog sits on another. Nothing typed is kept after it closes.
 */
@Component({
    selector: 'zp-refund-dialog',
    imports: [CurrencyPipe, DatePipe, FormsModule, RouterLink, DialogComponent, VoidAuthoriserComponent, SlipViewComponent, SlipShareComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <zp-dialog [open]="orderId() !== null" [title]="title()" [phoneFull]="true" (closed)="closed.emit()">
      <div class="space-y-3" data-testid="refund-dialog">
        @if (!online()) {
          <p class="sys-alert sys-alert-warning" role="status" data-testid="refund-offline">A refund needs a connection: the server records it and checks who approves it. Try again when this device is back online.</p>
        }
        @if (loading()) {
          <p class="text-ink/70" role="status" data-testid="refund-loading">Loading the bill...</p>
        } @else if (loadError(); as why) {
          <p class="sys-alert sys-alert-danger" role="alert" data-testid="refund-load-error">{{ why }}</p>
        } @else if (order(); as o) {
          @if (!mayRefund()) {
            <p class="sys-alert sys-alert-info" role="status" data-testid="refund-no-right">You do not have the right to take or refund payments. Ask a manager.</p>
          } @else if (selected(); as p) {
            <form class="space-y-3" (submit)="$event.preventDefault(); submit()" data-testid="refund-form" novalidate>
              <p data-testid="refund-intro">{{ methodName(p) }} payment of {{ p.amount | currency: o.currencyCode : 'symbol-narrow' : '1.2-2' }}@if (p.refunded > 0) {, {{ p.refunded | currency: o.currencyCode : 'symbol-narrow' : '1.2-2' }} already refunded}.
                <span data-testid="refund-where">{{ where(p) }}</span></p>
              @if (shiftRequired()) {
                <p class="sys-alert sys-alert-warning" role="status" data-testid="refund-shift-required">Your company does not let cash go back without a shift running, so that the cash is counted in your drawer. Start your shift first, then refund.
                  <a class="font-semibold underline" routerLink="/app/pos/day-management" data-testid="refund-shift-link">Open Start / End of Day</a></p>
              } @else if (shiftWarning()) {
                <p class="sys-alert sys-alert-warning" role="status" data-testid="refund-shift-warning">You have no shift running, so this refund is not counted in any drawer. Start your shift first (Sell, Start / End of Day) to have it counted.</p>
              }
              <div>
                <label class="app-label" [attr.for]="uid + '-amount'">Amount to refund</label>
                <input [id]="uid + '-amount'" type="number" step="0.01" min="0" inputmode="decimal" class="app-input" data-testid="refund-amount" [attr.aria-describedby]="uid + '-left'" [readOnly]="giftSale()"
                       [ngModel]="amount()" (ngModelChange)="amountChanged($event)" [ngModelOptions]="{ standalone: true }" />
                @if (giftSale()) {
                  <p class="mt-1 text-xs text-ink/70" [id]="uid + '-left'" data-testid="refund-left">The whole payment goes back at once: {{ left(p) | currency: o.currencyCode : 'symbol-narrow' : '1.2-2' }}. The gift card is cancelled with it.</p>
                } @else {
                  <p class="mt-1 text-xs text-ink/70" [id]="uid + '-left'" data-testid="refund-left">Up to {{ left(p) | currency: o.currencyCode : 'symbol-narrow' : '1.2-2' }}</p>
                }
                @if (amountProblem(p, o.currencyCode); as m) { <p class="app-error" role="alert" data-testid="refund-amount-error">{{ m }}</p> }
              </div>
              <div>
                <label class="app-label" [attr.for]="uid + '-reason'">Why is it refunded?</label>
                <input [id]="uid + '-reason'" type="text" maxlength="300" autocomplete="off" class="app-input" data-testid="refund-reason"
                       [ngModel]="reason()" (ngModelChange)="reasonChanged($event)" [ngModelOptions]="{ standalone: true }" />
                @if (reasonProblem()) { <p class="app-error" role="alert" data-testid="refund-reason-error">Give the reason for the refund (at least 3 letters).</p> }
              </div>
              @if (p.method === 'GiftCard') {
                <label class="flex items-start gap-2 text-sm">
                  <input type="checkbox" class="mt-1 h-4 w-4" data-testid="refund-cash-out" [ngModel]="cashOut()" (ngModelChange)="cashOut.set($event)" [ngModelOptions]="{ standalone: true }" />
                  <span>Pay it out in cash instead of back onto the card</span>
                </label>
              }
              @if (pointsNote(o, p); as note) { <p class="text-sm text-ink/80" data-testid="refund-points-note">{{ note }}</p> }
              @if (holder()) {
                <p class="text-sm text-ink/80" data-testid="refund-holder-note">You may refund, so nobody else has to approve it. It is recorded with your name.</p>
              } @else {
                <div data-testid="refund-authoriser">
                  <p class="mb-2 text-sm text-ink/80">Refunding money needs a manager or an administrator who may refund. They type their own details for this refund; it is recorded with their name.</p>
                  <zp-void-authoriser role="manager" [clearSecret]="attempts()" (changed)="authorizer.set($event)" />
                </div>
              }
              @if (o.taxTotal > 0) { <p class="text-sm text-ink/80" data-testid="refund-tax-note">A refund gives back its share of the bill's tax, rate by rate, in the same proportions as the bill. ZestPoint works the share out when it records the refund, and shows it here afterwards.</p> }
              <p class="text-sm text-ink/80" data-testid="refund-stock-note">A refund gives money back only. It does not put the goods back in stock: if they come back, add them back on Stock Qty Adjustments.</p>
              @if (problem()) {
                <p class="sys-alert sys-alert-danger" role="alert" data-testid="refund-problem">{{ problem() }}
                  @if (shiftNeeded()) { <a class="ml-1 font-semibold underline" routerLink="/app/pos/day-management" data-testid="refund-problem-link">Open Start / End of Day</a> }</p>
              }
              <div class="flex justify-end gap-2">
                <button type="button" class="btn-ghost touch-target" data-testid="refund-back" [disabled]="busy()" (click)="back()">Back</button>
                <button type="submit" class="btn-primary touch-target" data-testid="refund-submit" [disabled]="!canSubmit(p)">{{ busy() ? 'Refunding...' : 'Refund' }}</button>
              </div>
            </form>
          } @else {
            <div class="space-y-3">
              <p class="text-sm" [id]="uid + '-summary'" tabindex="-1" data-testid="refund-summary">Paid <strong>{{ o.amountPaid | currency: o.currencyCode : 'symbol-narrow' : '1.2-2' }}</strong>@if (o.refundedTotal > 0) {. Refunded so far <strong>{{ o.refundedTotal | currency: o.currencyCode : 'symbol-narrow' : '1.2-2' }}</strong>}.@if (o.status === 'Refunded') { This bill is fully refunded.}</p>
              @if ((o.refundedTax ?? 0) > 0) {
                <p class="text-sm" data-testid="refund-tax-summary">Of what has been refunded, <strong>{{ o.refundedTax | currency: o.currencyCode : 'symbol-narrow' : '1.2-2' }}</strong> is tax:
                  @for (t of o.refundTaxes ?? []; track $index; let last = $last) { <span [attr.data-testid]="'refund-tax-' + t.name">{{ t.name }}@if (t.percent > 0) { {{ t.percent }}%} {{ t.tax | currency: o.currencyCode : 'symbol-narrow' : '1.2-2' }}</span>{{ last ? '.' : ', ' }} }</p>
              }
              @if (done()) { <p class="sys-alert sys-alert-success" role="status" data-testid="refund-done">{{ done() }}</p> }
              @if (slips().length || noSlip().length) {
                <section class="space-y-2" aria-label="Refund slips" data-testid="refund-slips">
                  <h3 class="text-sm font-semibold">Refund slips</h3>
                  @if (slipNotice()) { <p class="sys-alert sys-alert-success" role="status" data-testid="refund-slip-notice">{{ slipNotice() }}</p> }
                  @if (slipProblem()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="refund-slip-problem">{{ slipProblem() }}</p> }
                  <ul class="space-y-2">
                    @for (r of noSlip(); track r.id) {
                      <li class="rounded-lg border border-ink/15 p-3" [attr.data-testid]="'refund-no-slip-' + r.id">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                          <p class="text-sm">Refund of <strong>{{ r.amount | currency: o.currencyCode : 'symbol-narrow' : '1.2-2' }}</strong>, {{ r.madeAtUtc | date: 'medium' }}: made before refund slips existed, so it has no slip yet.</p>
                          <button type="button" class="btn-outline touch-target" [attr.data-testid]="'refund-make-slip-' + r.id" [disabled]="slipBusy() !== null || !online()" (click)="makeSlip(r)">{{ slipBusy() === r.id ? 'Making the slip...' : 'Make its slip' }}</button>
                        </div>
                      </li>
                    }
                    @for (s of slips(); track s.id) {
                      <li class="rounded-lg border border-ink/15 p-3" [attr.data-testid]="'refund-slip-' + s.number">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                          <p class="text-sm">Slip {{ s.number }}: <strong>{{ s.amount | currency: s.currencyCode : 'symbol-narrow' : '1.2-2' }}</strong> refunded, {{ s.issuedAtUtc | date: 'medium' }}</p>
                          <button type="button" class="btn-outline touch-target" [attr.data-testid]="'refund-slip-toggle-' + s.number" [attr.aria-expanded]="openSlipId() === s.id" (click)="toggleSlip(s)">{{ openSlipId() === s.id ? 'Hide slip' : 'Show slip' }}</button>
                        </div>
                        @if (openSlipId() === s.id) {
                          <div class="mt-3 space-y-3">
                            <div class="rounded-lg shadow"><zp-slip-view [slip]="s" [showReason]="true" /></div>
                            <zp-slip-share [slip]="s" [canSwitchOff]="holder()" (switchOff)="switchOff(s)" />
                          </div>
                        }
                      </li>
                    }
                  </ul>
                </section>
              }
              @if (giftSale()) {
                <p class="sys-alert sys-alert-info" role="status" data-testid="refund-gift-sale">This bill sold a gift card. Money taken for it goes back a whole payment at a time, and the card is cancelled with it, so its code never works again. That can be done only while nothing has been spent from the card and it has not been replaced by a new one. If some of it was spent, or the card was lost, a manager cancels it and issues a new card for what is left (Gift Cards).</p>
              }
              @if (rows().length === 0) {
                <p class="text-ink/70" data-testid="refund-no-payments">No payment has been taken on this bill, so there is nothing to refund.</p>
              } @else {
                <ul class="space-y-2" data-testid="refund-payments">
                  @for (r of rows(); track r.payment.id; let i = $index) {
                    <li class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ink/15 p-3" [attr.data-testid]="'refund-payment-' + i" [attr.data-method]="r.payment.method" [attr.data-left]="r.left">
                      <div class="min-w-0">
                        <p class="font-medium">{{ methodName(r.payment) }}</p>
                        <p class="text-sm text-ink/80">{{ r.payment.amount | currency: o.currencyCode : 'symbol-narrow' : '1.2-2' }}@if (r.payment.refunded > 0) {, <span [attr.data-testid]="'refund-refunded-' + i">{{ r.payment.refunded | currency: o.currencyCode : 'symbol-narrow' : '1.2-2' }} refunded</span>@if ((r.payment.refundedTax ?? 0) > 0) { <span class="text-ink/80" [attr.data-testid]="'refund-refunded-tax-' + i">(of which {{ r.payment.refundedTax | currency: o.currencyCode : 'symbol-narrow' : '1.2-2' }} tax)</span>}}</p>
                      </div>
                      @if (r.left > 0) {
                        <button type="button" class="btn-outline touch-target" [attr.data-testid]="'refund-open-' + i" [disabled]="!online() || o.status === 'Voided'" (click)="start(r.payment)">Refund</button>
                      } @else {
                        <span class="text-sm text-ink/80" [attr.data-testid]="'refund-full-' + i">Fully refunded</span>
                      }
                    </li>
                  }
                </ul>
              }
              <div class="flex justify-end"><button type="button" class="btn-ghost touch-target" data-testid="refund-close" (click)="closed.emit()">Close</button></div>
            </div>
          }
        }
      </div>
    </zp-dialog>
  `
})
export class RefundDialogComponent {
  private static next = 0;
  protected readonly uid = `zp-refund-${RefundDialogComponent.next++}`;

  private readonly auth = inject(AuthService);
  private readonly orders = inject(OrdersApi);
  private readonly settings = inject(OperationSettingsApi);
  private readonly shifts = inject(ShiftStore);
  private readonly sync = inject(SyncAgentService);
  private readonly injector = inject(Injector);
  private readonly currency = new CurrencyPipe(inject(LOCALE_ID));

  /** The bill to refund on; null while the dialog is shut. */
  readonly orderId = input<string | null>(null);
  readonly closed = output<void>();
  /** The bill as the server now holds it, after a refund was recorded. */
  readonly refunded = output<OrderDto>();

  protected readonly order = signal<OrderDto | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadError = signal<string | null>(null);
  private readonly selectedId = signal<string | null>(null);
  protected readonly amount = signal<number | null>(null);
  protected readonly reason = signal('');
  protected readonly cashOut = signal(false);
  protected readonly authorizer = signal<VoidAuthorizer | null>(null);
  /** Raised after a refusal so the typed PIN or password is wiped and typed again, never left sitting in the box. */
  protected readonly attempts = signal(0);
  protected readonly busy = signal(false);
  protected readonly problem = signal<string | null>(null);
  protected readonly done = signal<string | null>(null);
  private readonly amountTouched = signal(false);
  private readonly reasonTouched = signal(false);
  /** Whether the person's shift could be read (the cash goes back out of their drawer: see `shiftWarning`). */
  private readonly shiftKnown = signal(false);
  /** One key for one try: kept while the answer may have been lost, renewed once the server has read the request and answered. */
  private key = '';
  /** The company asks for a shift before cash goes back (read when a cash form opens; unknown reads as no). */
  private readonly shiftRule = signal(false);
  /** The slip on show (the one the refund just made, or one the person opened). */
  protected readonly openSlipId = signal<string | null>(null);
  protected readonly slipNotice = signal<string | null>(null);
  protected readonly slipProblem = signal<string | null>(null);

  protected readonly online = this.sync.online;
  protected readonly mayRefund = computed(() => this.auth.hasPermission(SCREEN_PERMISSIONS.POS_PAYMENT_PROCESS));
  protected readonly holder = computed(() => this.auth.hasPermission(SCREEN_PERMISSIONS.POS_REFUND_PROCESS));
  /** The bill sold a gift card: a payment on it goes back whole, with the card cancelled (the server refuses a part, a card already spent from, or one replaced). */
  protected readonly giftSale = computed(() => (this.order()?.giftCardAmount ?? 0) > 0);

  protected readonly title = computed(() => {
    const o = this.order();
    const name = o?.label ?? o?.tableLabel;
    return o ? `Refund on bill ${o.number}${name ? ` (${name})` : ''}` : 'Refund';
  });

  /** The money taken on the bill: a payment that failed or is still pending holds none. */
  protected readonly rows = computed(() => (this.order()?.payments ?? [])
    .filter((p) => p.status === 'Succeeded' || p.status === 'Reversed')
    .map((p) => ({ payment: p, left: sum2(p.amount, -p.refunded) })));

  protected readonly selected = computed(() => {
    const id = this.selectedId();
    return id ? this.rows().find((r) => r.payment.id === id)?.payment ?? null : null;
  });

  /** The cash goes out of a drawer and the person has no shift running. */
  private readonly noShift = computed(() => {
    const p = this.selected();
    return !!p && this.leavesDrawer(p) && this.shiftKnown() && this.shifts.current()?.status !== 'Open';
  });
  protected readonly shiftWarning = computed(() => this.noShift() && !this.shiftRule());
  /** The company asks for a shift before cash goes back: the server will refuse, so the person is told before they try. */
  protected readonly shiftRequired = computed(() => this.noShift() && this.shiftRule());
  /** The server refused the refund because there is no shift (its sentence is shown, and the way to start one beside it). */
  protected readonly shiftNeeded = computed(() => SHIFT_NEEDED.test(this.problem() ?? ''));

  /** The refunds the server lists as having no slip yet: made before slips existed (FND-279). Each can ask for its slip, which the server then makes once and keeps. */
  protected readonly noSlip = computed<readonly OrderRefundDto[]>(() => (this.order()?.refunds ?? []).filter((r) => !r.hasSlip));
  /** The refund whose slip is being asked for. */
  protected readonly slipBusy = signal<string | null>(null);

  /** The bill's slips, newest first: every one the server listed, and the one it answered the refund with. */
  protected readonly slips = computed<readonly RefundSlipDto[]>(() => {
    const o = this.order();
    if (!o) return [];
    const list = [...(o.refundSlips ?? [])];
    if (o.refundSlip && !list.some((s) => s.id === o.refundSlip!.id)) list.push(o.refundSlip);
    return list.sort((a, b) => b.number - a.number);
  });

  constructor() {
    effect(() => {
      const id = this.orderId();
      untracked(() => {
        this.reset();
        if (id) void this.load(id);
      });
    });
  }

  protected methodName(p: PaymentDto): string {
    const name = p.method === 'GiftCard' ? 'Gift card' : p.method;
    return p.isDemo ? `${name} (demonstration)` : name;
  }

  /** Where the money goes back to, in the words of the phone's sheet where the phone has them. */
  protected where(p: PaymentDto): string {
    switch (p.method) {
      case 'Cash': return 'The cash goes back from your drawer.';
      case 'Points': return 'The points go back to the customer.';
      case 'GiftCard': return this.cashOut() ? 'The money is paid out in cash, not put back on the card.' : 'The money goes back onto the gift card.';
      default:
        if (p.isDemo) return 'This was a demonstration payment: no money moved, and none will go back.';
        if (p.provider === 'manual') return `ZestPoint only records the refund and moves no money. Give the money back ${p.method === 'Card' ? 'on your card machine' : p.method === 'Transfer' ? 'by bank transfer' : 'yourself'}.`;
        return 'The money goes back through the payment provider.';
    }
  }

  /** The points a customer earned on the bill go back in proportion to the money refunded (a payment made with points gives those points back instead). */
  protected pointsNote(o: OrderDto, p: PaymentDto): string | null {
    return o.customer && (o.pointsEarned ?? 0) > 0 && p.method !== 'Points'
      ? `The points ${o.customer.name} earned on this bill are taken back in proportion to the money refunded.` : null;
  }

  protected left(p: PaymentDto): number {
    return sum2(p.amount, -p.refunded);
  }

  private leavesDrawer(p: PaymentDto): boolean {
    return p.method === 'Cash' || (p.method === 'GiftCard' && this.cashOut());
  }

  protected amountProblem(p: PaymentDto, currency: string): string | null {
    if (!this.amountTouched()) return null;
    const a = this.amount();
    if (a === null || !(a > 0)) return 'Enter the amount to refund as a number, like 500.';
    if (round2(a) > this.left(p)) return `At most ${this.money(this.left(p), currency)} can still be refunded on this payment.`;
    return null;
  }

  protected reasonProblem(): boolean {
    return this.reasonTouched() && this.reason().trim().length < 3;
  }

  protected canSubmit(p: PaymentDto): boolean {
    const a = this.amount();
    return this.online() && !this.busy() && a !== null && a > 0 && round2(a) <= this.left(p)
      && this.reason().trim().length >= 3 && (this.holder() || this.authorizer() !== null);
  }

  protected amountChanged(value: number | null): void {
    this.amount.set(value);
    this.amountTouched.set(true);
    this.problem.set(null);
  }

  protected reasonChanged(value: string): void {
    this.reason.set(value);
    this.reasonTouched.set(true);
    this.problem.set(null);
  }

  protected start(p: PaymentDto): void {
    this.selectedId.set(p.id);
    this.amount.set(this.left(p));
    this.reason.set('');
    this.cashOut.set(false);
    this.authorizer.set(null);
    this.amountTouched.set(false);
    this.reasonTouched.set(false);
    this.problem.set(null);
    this.done.set(null);
    this.key = this.newKey();
    afterNextRender(() => document.getElementById(`${this.uid}-reason`)?.focus(), { injector: this.injector });
    if (p.method === 'Cash' || p.method === 'GiftCard') void this.checkShift();
  }

  protected toggleSlip(s: RefundSlipDto): void {
    this.slipNotice.set(null);
    this.slipProblem.set(null);
    this.openSlipId.update((cur) => (cur === s.id ? null : s.id));
  }

  /** Asks for the slip of a refund made before slips existed. The server makes it once and keeps it; it is then listed with the others and shown at once. Its own sentence is shown if it refuses (403: a colleague may not hold the bill's slips). */
  protected async makeSlip(r: OrderRefundDto): Promise<void> {
    const o = this.order();
    if (!o || this.slipBusy() !== null) return;
    this.slipNotice.set(null);
    this.slipProblem.set(null);
    this.slipBusy.set(r.id);
    try {
      const slip = await firstValueFrom(this.orders.refundSlip(o.id, r.id));
      this.order.update((cur) => (cur && cur.id === o.id ? {
        ...cur,
        refunds: (cur.refunds ?? []).map((x) => (x.id === r.id ? { ...x, hasSlip: true } : x)),
        refundSlips: [...(cur.refundSlips ?? []).filter((x) => x.id !== slip.id), slip]
      } : cur));
      this.openSlipId.set(slip.id);
      this.slipNotice.set(`The slip of the refund of ${this.money(r.amount, slip.currencyCode)} is made: slip ${slip.number}.`);
    } catch (err) { this.slipProblem.set(toApiError(err).message); }
    finally { this.slipBusy.set(null); }
  }

  /** A holder of the refund right switches a slip's web link off for good. The server answers with the slip as it now is, and its sentence is shown if it refuses. */
  protected async switchOff(s: RefundSlipDto): Promise<void> {
    const o = this.order();
    if (!o) return;
    this.slipNotice.set(null);
    this.slipProblem.set(null);
    try {
      const now = await firstValueFrom(this.orders.switchOffSlipLink(o.id, s.refundId));
      this.order.update((cur) => (cur ? {
        ...cur,
        refundSlips: (cur.refundSlips ?? []).map((x) => (x.id === now.id ? now : x)),
        refundSlip: cur.refundSlip?.id === now.id ? now : cur.refundSlip
      } : cur));
      this.slipNotice.set(`The link to slip ${now.number} is switched off. The slip can still be printed from here.`);
    } catch (err) { this.slipProblem.set(toApiError(err).message); }
  }

  protected back(): void {
    this.selectedId.set(null);
    this.problem.set(null);
    afterNextRender(() => document.getElementById(`${this.uid}-summary`)?.focus(), { injector: this.injector });
  }

  protected async submit(): Promise<void> {
    const p = this.selected();
    const o = this.order();
    if (!p || !o || !this.canSubmit(p)) return;
    this.busy.set(true);
    this.problem.set(null);
    const sent = round2(this.amount()!);
    try {
      const next = await firstValueFrom(this.orders.refund(o.id, p.id, {
        amount: sent, reason: this.reason().trim(), idempotencyKey: this.key,
        ...(p.method === 'GiftCard' && this.cashOut() ? { payOutInCash: true } : {}),
        ...(this.holder() ? {} : { authorizer: this.authorizer() })
      }));
      // The share of the tax this refund gave back is what the bill's refunded tax grew by.
      const taxShare = sum2(next.refundedTax ?? 0, -(o.refundedTax ?? 0));
      this.order.set(next);
      this.selectedId.set(null);
      this.done.set(`Refund of ${this.money(sent, next.currencyCode)} recorded.${taxShare > 0 ? ` ${this.money(taxShare, next.currencyCode)} of it was tax.` : ''}${next.giftCard?.status === 'Cancelled' ? ' The gift card was cancelled: its code no longer works.' : ''}`);
      this.openSlipId.set(next.refundSlip?.id ?? null);   // the slip of this refund is shown at once, to print or share
      this.slipNotice.set(null);
      this.slipProblem.set(null);
      this.authorizer.set(null);
      this.attempts.update((n) => n + 1);
      this.refunded.emit(next);
      afterNextRender(() => document.getElementById(`${this.uid}-summary`)?.focus(), { injector: this.injector });
    } catch (err) {
      const e = toApiError(err);
      if (e.status === 0) {
        // The answer may have been lost after the server did it: the same key goes again, so a repeat is recorded once.
        this.problem.set(`${e.message} Trying again is safe: the refund is recorded once.`);
      } else {
        this.problem.set(e.message);
        this.key = this.newKey();   // the server read it and said no: the next try is a new refund
        void this.reread(o.id);     // somebody else may have refunded in the meantime: the figures shown are read again
      }
      this.attempts.update((n) => n + 1);
    } finally {
      this.busy.set(false);
    }
  }

  /** An amount written the way the page writes every other one. */
  private money(amount: number, code: string): string {
    return this.currency.transform(amount, code, 'symbol-narrow', '1.2-2') ?? String(amount);
  }

  private newKey(): string {
    return `refund-${crypto.randomUUID()}`;
  }

  private reset(): void {
    this.order.set(null);
    this.loading.set(false);
    this.loadError.set(null);
    this.selectedId.set(null);
    this.amount.set(null);
    this.reason.set('');
    this.cashOut.set(false);
    this.authorizer.set(null);
    this.busy.set(false);
    this.problem.set(null);
    this.done.set(null);
    this.amountTouched.set(false);
    this.reasonTouched.set(false);
    this.shiftKnown.set(false);
    this.shiftRule.set(false);
    this.openSlipId.set(null);
    this.slipNotice.set(null);
    this.slipProblem.set(null);
    this.slipBusy.set(null);
  }

  private async load(id: string): Promise<void> {
    this.loading.set(true);
    try {
      const o = await firstValueFrom(this.orders.get(id));
      if (this.orderId() !== id) return;
      this.order.set(o);
    } catch (err) {
      if (this.orderId() !== id) return;
      this.loadError.set(toApiError(err).message);
    } finally {
      if (this.orderId() === id) this.loading.set(false);
    }
  }

  /** Reads the bill again without a loading state or an error: what is on screen stays if the read fails. */
  private async reread(id: string): Promise<void> {
    try {
      const o = await firstValueFrom(this.orders.get(id));
      if (this.orderId() === id) this.order.set(o);
    } catch { /* what is on screen stays; the sentence above says what the server refused */ }
  }

  private async checkShift(): Promise<void> {
    try {
      await this.shifts.load();
      this.shiftKnown.set(!this.shifts.waitingToSync());
    } catch { this.shiftKnown.set(false); }   // a person who may not read shifts is simply not told
    try { this.shiftRule.set((await firstValueFrom(this.settings.get())).requireOpenShiftToRefundCash === true); }
    catch { this.shiftRule.set(false); }       // without the setting the warning is the plainer one; the server still refuses when the company asks for a shift
  }
}
