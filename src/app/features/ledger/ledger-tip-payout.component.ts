import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { toApiError } from '../../core/services/api.util';
import { BranchContextService } from '../../core/services/branch-context.service';
import { LedgerApi, PaidTips } from '../../core/services/ledger.services';
import { DialogComponent } from '../../shared/ui/feedback';
import { SearchSelectComponent, SelectOption } from '../../shared/ui/search-select.component';
import { TipSummary, TipsApi } from '../pos-billing/tips.component';
import { formatCents, isDay, parseAmount, toNumber, centsOf } from './ledger-rules';

/**
 * Pays tips out to a staff member from the ledger's Entries screen. It is a SHORTCUT to the Tips register's own entry (owner's decision): the same request, the same rules and limits,
 * the same audit and the same single record, by the route the ledger offers for it (`POST ledger/entries/tip-payout`), which needs `ledger.post` AND the tips right. Nothing is typed
 * into the ledger by it: the Ledger job posts the payout from the register like any other (Tips owed against cash or the bank), so it shows in the Ledger Journal, not in the list of
 * entries typed by hand. A donation is not offered here; it stays on the Tips screen.
 *
 * The request carries an id (a new Guid when the form opens), so a repeat after a lost answer is the same payout and is recorded once: when the answer is lost the form says that trying again is
 * safe and stays open, and the server answers "That payout was already recorded." (a success). The id is renewed only when the server says it knows it for a different payout (a 409).
 */
@Component({
    selector: 'zp-ledger-tip-payout',
    imports: [FormsModule, DialogComponent, SearchSelectComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <zp-dialog [open]="open()" title="Pay out tips" [wide]="true" [phoneFull]="true" (closed)="closed.emit()">
      <form class="space-y-3" (submit)="$event.preventDefault(); submit()" novalidate data-testid="tip-payout-form">
        <p class="text-sm text-ink/80" data-testid="tip-payout-intro">This is the Tips register's own payout, reached from here: the same limits and the same single record. ZestPoint then posts it to the ledger by itself (tips owed against cash or the bank), so it shows in the Ledger Journal. To record a donation, use the Tips screen.</p>
        @if (loading()) { <p class="text-sm text-ink/70" role="status" data-testid="tip-payout-loading">Reading who is owed tips...</p> }
        @else if (loadError(); as e) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="tip-payout-load-error">{{ e }}</p> }
        @else if (holders().length === 0) { <p class="sys-alert sys-alert-info" role="status" data-testid="tip-payout-none">No tips are being held for anyone, so there is nothing to pay out.</p> }
        @else {
          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label class="app-label" for="tp-branch">Branch</label>
              <zp-search-select inputId="tp-branch" testId="tip-payout-branch" noun="branch" placeholder="Search branches" emptyLabel="Choose a branch..." [options]="branchOptions()" [value]="branchId()" (valueChange)="set(branchId, $event)" />
            </div>
            <div>
              <label class="app-label" for="tp-who">Staff member</label>
              <zp-search-select inputId="tp-who" testId="tip-payout-staff" noun="person" placeholder="Search people" emptyLabel="Choose..." [options]="holderOptions()" [value]="membershipId()" (valueChange)="choose($event)" />
            </div>
            <div>
              <label class="app-label" for="tp-amount">Amount</label>
              <input id="tp-amount" type="text" inputmode="decimal" autocomplete="off" class="app-input text-right font-mono" data-testid="tip-payout-amount" placeholder="0.00" [attr.aria-invalid]="amountError() ? 'true' : null"
                     [ngModel]="amount()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="set(amount, $event)" />
              @if (amountError(); as m) { <p class="app-error" role="alert" data-testid="error-tip-payout-amount">{{ m }}</p> }
              @else { <p class="mt-1 text-xs text-ink/70" data-testid="tip-payout-limit">{{ limitText() }}</p> }
            </div>
            <div>
              <label class="app-label" for="tp-date">Date paid</label>
              <input id="tp-date" type="date" class="app-input" data-testid="tip-payout-date" [max]="today() ?? ''" [ngModel]="paidOn()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="set(paidOn, $event)" />
            </div>
            <div>
              <label class="app-label" for="tp-method">How it was paid</label>
              <select id="tp-method" class="app-input" data-testid="tip-payout-method" [ngModel]="method()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="set(method, $event)">
                <option value="Cash">Cash</option><option value="Bank">Bank transfer</option><option value="Other">Other</option></select>
            </div>
            <div>
              <label class="app-label" for="tp-ref">Reference (optional)</label>
              <input id="tp-ref" class="app-input" maxlength="80" data-testid="tip-payout-reference" placeholder="Transfer or receipt number" [ngModel]="reference()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="set(reference, $event)" />
            </div>
          </div>
          <div>
            <label class="app-label" for="tp-note">Note (optional)</label>
            <input id="tp-note" class="app-input" maxlength="300" data-testid="tip-payout-note" [ngModel]="note()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="set(note, $event)" />
          </div>
        }
        @if (problem(); as p) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="tip-payout-problem">{{ p }}</p> }
        <div class="flex justify-end gap-2">
          <button type="button" class="btn-ghost" data-testid="tip-payout-cancel" (click)="closed.emit()">Cancel</button>
          <button type="submit" class="btn-primary" data-testid="tip-payout-submit" [disabled]="!canSubmit()">{{ busy() ? 'Paying out...' : 'Pay out' }}</button>
        </div>
      </form>
    </zp-dialog>
  `
})
export class LedgerTipPayoutComponent {
  private readonly api = inject(LedgerApi);
  private readonly tips = inject(TipsApi);
  private readonly branches = inject(BranchContextService);

  readonly open = input(false);
  /** Today on the company's calendar (the entries screen works it out from the lock), so a date is never chosen by the browser's own clock. */
  readonly today = input<string | null>(null);
  readonly closed = output<void>();
  readonly paid = output<PaidTips>();

  protected readonly loading = signal(false);
  protected readonly loadError = signal<string | null>(null);
  private readonly summary = signal<TipSummary | null>(null);
  protected readonly branchId = signal('');
  protected readonly membershipId = signal('');
  protected readonly amount = signal('');
  protected readonly paidOn = signal('');
  protected readonly method = signal<'Cash' | 'Bank' | 'Other'>('Cash');
  protected readonly reference = signal('');
  protected readonly note = signal('');
  protected readonly busy = signal(false);
  protected readonly problem = signal<string | null>(null);
  /** The id of the payout on screen (see the class comment). */
  private payoutId = '';

  protected readonly branchOptions = computed<readonly SelectOption[]>(() => this.branches.branches().map((b) => ({ value: b.id, label: b.name })));
  protected readonly holders = computed(() => (this.summary()?.staff ?? []).filter((r) => r.held > 0));
  protected readonly holderOptions = computed<readonly SelectOption[]>(() => this.holders().map((r) => ({ value: r.membershipId, label: `${r.name} (holding ${formatCents(centsOf(r.held))})` })));
  /** What may go out: what is held for the person chosen (the server checks again). */
  private readonly limitCents = computed(() => centsOf(this.holders().find((r) => r.membershipId === this.membershipId())?.held ?? 0));
  protected readonly limitText = computed(() => (this.membershipId() ? `At most ${formatCents(this.limitCents())} can go out.` : 'Choose who is paid; what they hold is the most that can go out.'));
  protected readonly amountError = computed(() => {
    const a = parseAmount(this.amount());
    if (a.kind === 'bad') return a.why;
    if (a.kind === 'ok' && a.cents === 0) return 'Enter an amount greater than zero.';
    if (a.kind === 'ok' && this.membershipId() && a.cents > this.limitCents()) return `At most ${formatCents(this.limitCents())} can go out.`;
    return null;
  });
  protected readonly canSubmit = computed(() => {
    const a = parseAmount(this.amount());
    return !this.busy() && !this.loading() && !this.loadError() && this.branchId() !== '' && this.membershipId() !== '' && a.kind === 'ok' && a.cents > 0 && !this.amountError() && isDay(this.paidOn());
  });

  constructor() {
    effect(() => {
      if (this.open()) untracked(() => void this.begin());
    });
  }

  protected set<T>(field: { set(value: T): void }, value: T): void {
    field.set(value);
    this.problem.set(null);
  }

  /** Choosing a person puts what they hold in the amount, the way the Tips screen's "Pay out" does. */
  protected choose(id: string): void {
    this.set(this.membershipId, id);
    const held = this.holders().find((r) => r.membershipId === id)?.held;
    if (held !== undefined) this.amount.set(formatCents(centsOf(held)).replace(/,/g, ''));
  }

  private async begin(): Promise<void> {
    this.branchId.set(this.branches.activeId() ?? '');
    this.membershipId.set('');
    this.amount.set('');
    this.paidOn.set(this.today() ?? '');
    this.method.set('Cash');
    this.reference.set('');
    this.note.set('');
    this.problem.set(null);
    this.payoutId = crypto.randomUUID();
    this.busy.set(false);
    this.loadError.set(null);
    this.loading.set(true);
    try { this.summary.set(await firstValueFrom(this.tips.summary())); }
    catch (err) { this.loadError.set(toApiError(err).message); }
    finally { this.loading.set(false); }
  }

  protected async submit(): Promise<void> {
    if (!this.canSubmit()) return;
    const a = parseAmount(this.amount());
    if (a.kind !== 'ok') return;
    this.busy.set(true);
    this.problem.set(null);
    try {
      const result = await firstValueFrom(this.api.payOutTips({
        id: this.payoutId, branchId: this.branchId(), kind: 'Staff', membershipId: this.membershipId(), beneficiary: null, amount: toNumber(a.cents), paidOn: this.paidOn(), method: this.method(),
        reference: this.reference().trim() || null, note: this.note().trim() || null
      }));
      this.paid.emit(result);
    } catch (err) {
      const e = toApiError(err);
      const why = Object.values(e.fieldErrors)[0]?.[0] ?? e.message;
      if (e.status === 0) {
        // The answer may have been lost after the server recorded it: the same id goes again, so a repeat is the same payout and is recorded once.
        this.problem.set(`${why} Trying again is safe: the payout is recorded once.`);
      } else if (e.status === 409) {
        // The server knows this id for a different payout (an earlier try that was recorded and then changed): a new id for what is on screen, and a look at the Tips screen first.
        this.problem.set(`${why} An earlier try of this form may already be recorded: look on the Tips screen before you pay it out again.`);
        this.payoutId = crypto.randomUUID();
      } else {
        this.problem.set(why);
      }
    } finally {
      this.busy.set(false);
    }
  }
}
