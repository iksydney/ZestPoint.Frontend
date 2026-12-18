import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { VoidAuthorizer } from '../../core/models/ops.model';
import { WaitingBookingDto, WaitingBookingStatus } from '../../core/models/purchasing.model';
import { toApiError } from '../../core/services/api.util';
import { AuthService } from '../../core/services/auth.service';
import { BranchContextService } from '../../core/services/branch-context.service';
import { ReceivingApi } from '../../core/services/purchasing.services';
import { DialogComponent, ToastService } from '../../shared/ui/feedback';
import { VoidAuthoriserComponent } from '../pos-billing/void-authoriser.component';

const STATUS_LABEL: Record<WaitingBookingStatus, string> = {
  Waiting: 'Waiting for a second person', Confirmed: 'Confirmed and booked', Refused: 'Turned down', Cancelled: 'Taken back', Expired: 'Let go: nobody confirmed it'
};

/**
 * Goods booked without a purchase order that are worth more than the company's second-person limit. Nothing is booked and no stock has moved: the request waits, as typed, for a person other than the one who made it to
 * confirm it (which books it exactly as typed), turn it down (with a reason), or, for its maker, take it back. The maker can never confirm, the owner included: another person types their own staff code and PIN, or e-mail
 * and password, at the maker's screen (they are sent with the confirmation and kept nowhere). A booking nobody decides in 7 days is let go. The server decides every one of these again.
 */
@Component({
  selector: 'zp-waiting-bookings',
  imports: [DatePipe, DecimalPipe, FormsModule, RouterLink, DialogComponent, VoidAuthoriserComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="app-card overflow-hidden p-0" aria-label="Goods without an order, waiting to be confirmed" data-testid="waiting-bookings">
      <div class="flex flex-wrap items-center justify-between gap-2 bg-ink/5 px-4 py-2">
        <h2 class="font-syne text-lg font-semibold">Goods without an order, waiting to be confirmed</h2>
        <label class="flex items-center gap-2 text-sm">Show
          <select class="app-input w-auto py-1" data-testid="waiting-filter" [ngModel]="status()" (ngModelChange)="status.set($event); load()">
            <option value="Waiting">Waiting</option><option value="Confirmed">Confirmed</option><option value="Refused">Turned down</option><option value="Cancelled">Taken back</option><option value="Expired">Let go</option>
          </select></label>
      </div>
      <p class="px-4 pt-2 text-xs text-ink/70" data-testid="waiting-help">Goods booked without an order that are worth more than the company's limit are not booked until a second person confirms them. Nothing moves in stock until then. The person who made the booking cannot confirm it. One that nobody decides in 7 days is let go.</p>
      @if (error()) { <p class="sys-alert sys-alert-danger m-3" role="alert" data-testid="waiting-error">{{ error() }}</p> }
      <div class="overflow-x-auto">
        <table class="app-table min-w-[44rem]" data-testid="waiting-list">
          <caption class="sr-only">Goods without an order</caption>
          <thead><tr><th>Booking</th><th>Supplier</th><th class="text-right">Lines</th><th class="text-right">Value</th><th>Made by</th><th>Status</th><th></th></tr></thead>
          <tbody>
            @for (b of rows(); track b.id) {
              <tr [attr.data-testid]="'waiting-' + b.number" [attr.data-status]="b.status" [class]="b.id === highlight() ? 'bg-primary/5' : ''">
                <td class="font-data font-semibold">#{{ b.number }}</td>
                <td>{{ b.supplierName ?? 'No supplier' }}</td>
                <td class="text-right">{{ b.lineCount }}</td>
                <td class="text-right font-data">{{ b.value | number: '1.2-2' }}</td>
                <td>{{ b.madeByName }}<span class="block text-xs text-ink/60">{{ b.madeAtUtc | date: 'medium' }}</span></td>
                <td><span class="font-medium" [attr.data-testid]="'waiting-status-' + b.number">{{ label(b.status) }}</span>
                  @if (b.status === 'Waiting' && b.expiresAtUtc) { <span class="block text-xs text-ink/60" [attr.data-testid]="'waiting-until-' + b.number">until {{ b.expiresAtUtc | date: 'medium' }}</span> }
                  @if (b.decidedByName) { <span class="block text-xs text-ink/60">{{ b.decidedByName }}@if (b.decidedAtUtc) { , {{ b.decidedAtUtc | date: 'medium' }} }</span> }
                  @if (b.decisionNote) { <span class="block text-xs text-ink/60" [attr.data-testid]="'waiting-note-' + b.number">{{ b.decisionNote }}</span> }
                  @if (b.goodsReceiptId) { <a class="block text-xs underline" [routerLink]="['/app/purchasing/receipts', b.goodsReceiptId]" [attr.data-testid]="'waiting-receipt-' + b.number">Open the goods received note</a> }</td>
                <td class="whitespace-nowrap text-right">
                  <button type="button" class="btn-ghost px-2 py-1 text-sm" [attr.data-testid]="'waiting-lines-' + b.number" (click)="toggle(b)">{{ openId() === b.id ? 'Hide lines' : 'Lines' }}</button>
                  @if (b.status === 'Waiting') {
                    @if (b.madeByMembershipId === me()) {
                      <button type="button" class="btn-outline px-2 py-1 text-sm" [attr.data-testid]="'waiting-other-' + b.number" (click)="startConfirm(b)">Another person confirms</button>
                      <button type="button" class="btn-ghost px-2 py-1 text-sm" [attr.data-testid]="'waiting-cancel-' + b.number" [disabled]="busy()" (click)="takeBack(b)">Take it back</button>
                    } @else {
                      <button type="button" class="btn-primary px-2 py-1 text-sm" [attr.data-testid]="'waiting-confirm-' + b.number" (click)="startConfirm(b)">Confirm</button>
                      <button type="button" class="btn-ghost px-2 py-1 text-sm" [attr.data-testid]="'waiting-refuse-' + b.number" (click)="startRefuse(b)">Turn down</button>
                    }
                  }
                </td>
              </tr>
              @if (openId() === b.id) {
                <tr [attr.data-testid]="'waiting-detail-' + b.number"><td colspan="7" class="bg-ink/5 px-4 py-2 text-sm">
                  @for (l of lines(); track l.inventoryItemId) { <p>{{ l.acceptedQuantity | number: '1.0-4' }} x {{ l.itemName }} at {{ l.unitCost | number: '1.2-2' }}</p> } @empty { <p class="text-ink/70">Loading the lines...</p> }
                </td></tr>
              }
            } @empty { <tr><td colspan="7" class="py-8 text-center text-ink/70" data-testid="waiting-empty">{{ loading() ? 'Loading...' : 'Nothing here.' }}</td></tr> }
          </tbody>
        </table>
      </div>
    </section>

    <zp-dialog [open]="!!confirming()" [title]="'Confirm booking #' + (confirming()?.number ?? '')" (closed)="closeDialogs()">
      @if (confirming(); as b) {
        <p class="mb-2 text-sm">{{ b.supplierName ?? 'No supplier' }}: {{ b.lineCount }} line(s) worth {{ b.value | number: '1.2-2' }}, made by {{ b.madeByName }}. Confirming books the goods into stock exactly as they were typed.</p>
        @if (b.madeByMembershipId === me()) {
          <p class="mb-2 text-sm text-ink/80" data-testid="waiting-maker-note">You made this booking, so you cannot confirm it. Somebody else types their own details here.</p>
        } @else {
          <label class="mb-2 flex items-start gap-2 text-sm"><input type="checkbox" class="mt-1" data-testid="waiting-someone-else" [checked]="someoneElse()" (change)="someoneElse.set(!someoneElse())" /> <span>Somebody else is confirming it: they type their own details below.</span></label>
        }
        @if (needsOther()) { <div class="mb-2"><zp-void-authoriser role="manager" [clearSecret]="attempts()" (changed)="authorizer.set($event)" /></div> }
        <label class="app-label" for="wb-note">Note (optional)</label><input id="wb-note" class="app-input" maxlength="500" data-testid="waiting-note" [ngModel]="note()" (ngModelChange)="note.set($event)" />
        @if (dialogError()) { <p class="app-error mt-2" role="alert" data-testid="waiting-dialog-error">{{ dialogError() }}</p> }
        <div class="mt-3 flex justify-end gap-2"><button type="button" class="btn-ghost" (click)="closeDialogs()">Cancel</button>
          <button type="button" class="btn-primary" data-testid="waiting-confirm-go" [disabled]="busy() || (needsOther() && !authorizer())" (click)="confirmIt()">Confirm and book</button></div>
      }
    </zp-dialog>

    <zp-dialog [open]="!!refusing()" [title]="'Turn down booking #' + (refusing()?.number ?? '')" (closed)="closeDialogs()">
      @if (refusing(); as b) {
        <p class="mb-2 text-sm">Nothing is booked and no stock moves. {{ b.madeByName }} is told why.</p>
        <label class="app-label" for="wb-reason">Why? (3 to 500 characters)</label><input id="wb-reason" class="app-input" maxlength="500" data-testid="waiting-reason" [ngModel]="reason()" (ngModelChange)="reason.set($event)" />
        @if (dialogError()) { <p class="app-error mt-2" role="alert" data-testid="waiting-dialog-error">{{ dialogError() }}</p> }
        <div class="mt-3 flex justify-end gap-2"><button type="button" class="btn-ghost" (click)="closeDialogs()">Cancel</button>
          <button type="button" class="btn-primary" data-testid="waiting-refuse-go" [disabled]="busy() || reason().trim().length < 3" (click)="refuseIt()">Turn it down</button></div>
      }
    </zp-dialog>
  `
})
export class WaitingBookingsComponent {
  private readonly api = inject(ReceivingApi);
  private readonly auth = inject(AuthService);
  private readonly branches = inject(BranchContextService);
  private readonly toast = inject(ToastService);

  /** The booking to point out (the one just sent to wait): its row is tinted. */
  readonly highlight = input<string | null>(null);

  protected readonly status = signal<WaitingBookingStatus>('Waiting');
  protected readonly rows = signal<readonly WaitingBookingDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly openId = signal<string | null>(null);
  protected readonly lines = signal<NonNullable<WaitingBookingDto['lines']>>([]);

  protected readonly confirming = signal<WaitingBookingDto | null>(null);
  protected readonly refusing = signal<WaitingBookingDto | null>(null);
  protected readonly someoneElse = signal(false);
  /** Another person's own details, typed for the one confirmation in hand (never stored). */
  protected readonly authorizer = signal<VoidAuthorizer | null>(null);
  protected readonly attempts = signal(0);
  protected readonly note = signal('');
  protected readonly reason = signal('');
  protected readonly dialogError = signal<string | null>(null);

  protected readonly me = computed(() => this.auth.membership()?.id ?? '');
  /** The maker's own screen always takes somebody else's details; another person's screen only when somebody else is confirming. */
  protected readonly needsOther = computed(() => {
    const b = this.confirming();
    return !!b && (b.madeByMembershipId === this.me() || this.someoneElse());
  });

  constructor() {
    effect(() => { this.branches.activeId(); untracked(() => void this.load()); });
  }

  protected label = (s: WaitingBookingStatus): string => STATUS_LABEL[s];

  protected async load(): Promise<void> {
    const branchId = this.branches.activeId() ?? undefined;
    this.loading.set(true);
    this.error.set(null);
    try { this.rows.set(await firstValueFrom(this.api.waiting(branchId, this.status()))); }
    catch (err) { this.error.set(toApiError(err).message); }
    finally { this.loading.set(false); }
  }

  protected async toggle(b: WaitingBookingDto): Promise<void> {
    if (this.openId() === b.id) { this.openId.set(null); return; }
    this.openId.set(b.id);
    this.lines.set(b.lines ?? []);
    if (b.lines && b.lines.length > 0) return;
    try { const one = await firstValueFrom(this.api.waitingOne(b.id)); if (this.openId() === b.id) this.lines.set(one.lines ?? []); }
    catch (err) { this.error.set(toApiError(err).message); }
  }

  protected startConfirm(b: WaitingBookingDto): void {
    this.closeDialogs();
    this.confirming.set(b);
  }

  protected startRefuse(b: WaitingBookingDto): void {
    this.closeDialogs();
    this.refusing.set(b);
  }

  protected closeDialogs(): void {
    this.confirming.set(null);
    this.refusing.set(null);
    this.someoneElse.set(false);
    this.authorizer.set(null);
    this.note.set('');
    this.reason.set('');
    this.dialogError.set(null);
  }

  protected async confirmIt(): Promise<void> {
    const b = this.confirming();
    if (!b || this.busy()) return;
    this.busy.set(true);
    this.dialogError.set(null);
    try {
      await firstValueFrom(this.api.confirmWaiting(b.id, this.needsOther() ? this.authorizer() : null, this.note().trim() || null));
      this.closeDialogs();
      this.toast.success('Confirmed. The goods are booked into stock.');
      await this.load();
    } catch (err) {
      // The server's own sentence stays in the box (somebody who may not confirm, the maker, a wrong PIN, a booking that was let go meanwhile) and the typed secret is wiped.
      this.dialogError.set(toApiError(err).message);
      this.attempts.update((n) => n + 1);
      void this.load();
    } finally { this.busy.set(false); }
  }

  protected async refuseIt(): Promise<void> {
    const b = this.refusing();
    if (!b || this.busy()) return;
    this.busy.set(true);
    this.dialogError.set(null);
    try {
      await firstValueFrom(this.api.refuseWaiting(b.id, this.reason().trim()));
      this.closeDialogs();
      this.toast.success('Turned down. Nothing was booked.');
      await this.load();
    } catch (err) { this.dialogError.set(toApiError(err).message); void this.load(); }
    finally { this.busy.set(false); }
  }

  protected async takeBack(b: WaitingBookingDto): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await firstValueFrom(this.api.cancelWaiting(b.id));
      this.toast.success('Taken back. Nothing was booked.');
      await this.load();
    } catch (err) { this.error.set(toApiError(err).message); void this.load(); }
    finally { this.busy.set(false); }
  }
}
