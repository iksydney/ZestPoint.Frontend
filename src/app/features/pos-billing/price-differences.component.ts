import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ReportDto, ReportRow } from '../../core/models/nav-ops.model';
import { FEATURES, SCREEN_PERMISSIONS } from '../../core/models/rbac.model';
import { navFor } from '../../core/navigation/app-nav';
import { ReportDefinition } from '../../core/navigation/report-definitions';
import { toApiError } from '../../core/services/api.util';
import { AuthService } from '../../core/services/auth.service';
import { ShiftApi } from '../../core/services/nav-ops.services';
import { PriceDifferencesApi } from '../../core/services/price-differences.service';
import { EntitledActionDirective } from '../../shared/directives/entitled-action.directive';
import { DialogComponent, ToastService } from '../../shared/ui/feedback';
import { formatMoney } from '../reports/report-format';
import { ReportViewComponent } from '../reports/report-view.component';
import { ClearerShift, ClearingRights, DifferenceFacts, clearingWords, confirmLabel, factsOf, mayClear, reasonProblem } from './price-difference-words';

/**
 * Offline Price Differences (FND-247): where a till that had no connection took cash that did not match the total the server worked the bill out to. The report is the shared report page; this
 * screen adds the one thing a manager does here, **Clear**, on each open row:
 *  - an excess (the customer was charged more) is recorded as paid back, in cash, out of the manager's own open shift;
 *  - a shortfall (the customer was charged less) is forgiven: the bill counts as paid and the amount is booked as a discount given.
 * The server decides who may clear which kind and says so when it refuses (the window shows its sentence and stays open); the screen never decides a right of its own beyond the one that opens
 * it (`pos.void.approve`). Every clearing needs a reason and is audited by the server.
 */
@Component({
    selector: 'zp-price-differences',
    imports: [FormsModule, ReportViewComponent, DialogComponent, EntitledActionDirective],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <zp-report-view #view [definition]="definition" [title]="title" [description]="description()" [rowActions]="actions" (loaded)="loaded($event)" />

    <ng-template #actions let-row>
      @if (row['status'] === 'Open') {
        @if (offered(row)) {
          <button type="button" class="btn-outline px-2 py-1 text-sm" data-testid="pd-clear" zpAction="pos.void.approve" [attr.data-bill]="row['bill']" [attr.data-kind]="kind(row)"
                  [attr.aria-label]="'Clear the difference on bill ' + row['bill']" [disabled]="readOnly()" (click)="open(row)">Clear</button>
        } @else {
          <span class="text-xs text-ink/80" data-testid="pd-owner-only" [attr.data-bill]="row['bill']">Owner or general manager</span>
        }
      }
    </ng-template>

    <zp-dialog [open]="facts() !== null" [title]="dialogTitle()" (closed)="close()">
      @if (facts(); as f) {
        <form class="space-y-3" (submit)="$event.preventDefault(); clear()" data-testid="pd-dialog" [attr.data-kind]="f.kind" novalidate>
          <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm" data-testid="pd-facts">
            <dt class="text-ink/80">Branch</dt><dd data-testid="pd-fact-branch">{{ f.branch }}</dd>
            <dt class="text-ink/80">Cash taken by</dt><dd data-testid="pd-fact-taken-by">{{ f.takenBy }}</dd>
            <dt class="text-ink/80">The till said the bill was</dt><dd data-testid="pd-fact-till">{{ f.tillTotal === null ? 'not said (an older till)' : money(f.tillTotal) }}</dd>
            <dt class="text-ink/80">The server works it out as</dt><dd data-testid="pd-fact-server">{{ money(f.serverTotal) }}</dd>
            <dt class="text-ink/80">Cash taken</dt><dd data-testid="pd-fact-cash">{{ money(f.taken) }}</dd>
            <dt class="font-semibold">{{ f.kind === 'shortfall' ? 'Still to collect' : f.kind === 'excess' ? 'Owed back to the customer' : 'Difference' }}</dt><dd class="font-semibold" data-testid="pd-fact-difference">{{ money(f.difference) }}</dd>
          </dl>
          <p class="text-sm" data-testid="pd-explain">{{ explain() }}</p>
          <div>
            <label class="app-label" for="pd-reason">Why is it being cleared?</label>
            <textarea id="pd-reason" rows="3" maxlength="300" class="app-input" data-testid="pd-reason" [attr.aria-invalid]="reasonShown() ? 'true' : null" [attr.aria-describedby]="reasonShown() ? 'pd-reason-error' : null"
                      [ngModel]="reason()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="reason.set($event); error.set(null)"></textarea>
            @if (reasonShown(); as m) { <p id="pd-reason-error" class="app-error" role="alert" data-testid="pd-reason-error">{{ m }}</p> }
          </div>
          @if (error(); as e) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="pd-error">{{ e }}</p> }
          <div class="flex justify-end gap-2">
            <button type="button" class="btn-ghost" data-testid="pd-cancel" (click)="close()">Cancel</button>
            <button type="submit" class="btn-primary" data-testid="pd-confirm" [disabled]="busy() || readOnly() || reasonIssue() !== null">{{ busy() ? 'Saving...' : label() }}</button>
          </div>
        </form>
      }
    </zp-dialog>
  `
})
export class PriceDifferencesComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly api = inject(PriceDifferencesApi);
  private readonly shifts = inject(ShiftApi);
  private readonly toast = inject(ToastService);
  private readonly view = viewChild.required<ReportViewComponent>('view');

  protected readonly definition = this.route.snapshot.data['report'] as ReportDefinition;
  protected readonly title = navFor(this.router.url)?.label ?? 'Offline Price Differences';
  protected readonly description = signal(navFor(this.router.url)?.description ?? '');
  private readonly currency = signal('');

  protected readonly facts = signal<DifferenceFacts | null>(null);
  protected readonly reason = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly shift = signal<ClearerShift | null>(null);

  /**
   * The right that opens this screen is the right to clear an excess; forgiving a shortfall also asks for the refund right (the owner and a general manager). The server asks for both
   * again and says why when it refuses. A subscription that is read-only clears nothing.
   */
  protected readonly rights = computed<ClearingRights>(() => ({ approveVoids: this.auth.hasPermission(SCREEN_PERMISSIONS.POS_VOID_APPROVE), forgive: this.auth.hasPermission(SCREEN_PERMISSIONS.POS_REFUND_PROCESS) }));
  protected readonly readOnly = computed(() => this.auth.accessModeFor(FEATURES.CORE_POS) === 'readonly');

  protected readonly dialogTitle = computed(() => `Clear the difference on bill ${this.facts()?.bill ?? ''}`);
  protected readonly label = computed(() => confirmLabel(this.facts()?.kind ?? 'unknown'));
  protected readonly explain = computed(() => { const f = this.facts(); return f ? clearingWords(f.kind, f.difference, (n) => this.money(n), this.shift()) : ''; });
  protected readonly reasonIssue = computed(() => reasonProblem(this.reason()));
  /** The reason is complained about only once something has been typed (an empty box says nothing until the button is tried). */
  protected readonly reasonShown = computed(() => (this.reason().length > 0 ? this.reasonIssue() : null));

  protected loaded(r: ReportDto): void {
    this.description.set(r.description);
    this.currency.set(r.currencyCode);
  }

  protected money(amount: number): string { return formatMoney(amount, this.currency() || 'USD'); }

  protected kind(row: ReportRow): string { return factsOf(row)?.kind ?? 'unknown'; }

  /** Whether Clear is offered on this row to this person (the owner's rule for who forgives a shortfall; see `mayClear`). */
  protected offered(row: ReportRow): boolean { return mayClear(factsOf(row)?.kind ?? 'unknown', this.rights()); }

  protected async open(row: ReportRow): Promise<void> {
    const f = factsOf(row);
    if (!f) return;
    this.reason.set('');
    this.error.set(null);
    this.shift.set(null);
    this.facts.set(f);
    // The cash of an excess leaves the shift of whoever clears it: say which, or that there is none. A shift that cannot be read is not guessed at (the sentence then says nothing about it).
    if (f.kind === 'excess') {
      try {
        const current = await firstValueFrom(this.shifts.current());
        if (this.facts()?.id === f.id) this.shift.set({ known: true, open: current?.status === 'Open', branchName: current?.branchName ?? null });
      } catch {
        // The shift could not be read: the sentence says that, and does not guess which drawer the cash leaves.
        if (this.facts()?.id === f.id) this.shift.set({ known: false, open: false, branchName: null });
      }
    }
  }

  protected close(): void {
    if (this.busy()) return;
    this.facts.set(null);
  }

  protected async clear(): Promise<void> {
    const f = this.facts();
    if (!f || this.busy() || this.reasonIssue() !== null) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const done = await firstValueFrom(this.api.clear(f.id, this.reason().trim()));
      this.facts.set(null);
      this.toast.success(done.message ?? 'Cleared.');
      await this.view().load();
    } catch (err) {
      const e = toApiError(err);
      // The server's own sentence (a right the person lacks for this kind, a layby it cannot forgive, "already cleared") stays in the window; a 409 also means the list is out of date.
      this.error.set(e.message);
      if (e.status === 409) void this.view().load();
    } finally {
      this.busy.set(false);
    }
  }
}
