import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { FEATURES, SCREEN_PERMISSIONS } from '../../core/models/rbac.model';
import { TenantTimePipe } from '../../core/pipes/tenant-time.pipe';
import { toApiError } from '../../core/services/api.util';
import { AuthService } from '../../core/services/auth.service';
import { LedgerApi, LedgerLockChangeDto, LedgerLockDto } from '../../core/services/ledger.services';
import { EntitledActionDirective } from '../../shared/directives/entitled-action.directive';
import { ConfirmService } from '../../shared/ui/feedback';
import { addDays, isDay } from './ledger-rules';

/**
 * Period Lock (owner's decisions, FND-089): the books are closed up to a date, and then nothing can be dated on or before it, by hand or by ZestPoint. Anything that arrives late for a closed
 * day (a bill from a till that was offline, a bill that was corrected) is still posted, on the first open day, with its true date in its description, so closing never loses anything.
 *
 * Who may do what, in the words the screen uses (the SERVER decides all of it and its sentence is shown when it refuses):
 *  - anyone who may post ledger entries AND works at every branch can close the books further (the lock covers the whole company);
 *  - only the owner can open a closed period again (an earlier date, or none);
 *  - everyone who may see the ledger can read the date and the history.
 * What the person may not do is not offered, and the screen says why in a sentence.
 */
@Component({
    selector: 'zp-ledger-lock',
    imports: [FormsModule, RouterLink, TenantTimePipe, EntitledActionDirective],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="mb-3">
      <h1 class="text-2xl font-bold">Period Lock</h1>
      <p class="mt-1 max-w-3xl text-sm text-ink/80" data-testid="lock-intro">Close the books up to a date. After that nothing can be dated on or before it: not an entry typed by hand, and not an entry ZestPoint posts by itself. Something that arrives late for a closed day, such as a bill from a till that was offline or a bill that was corrected, is still posted: on the first open day, with its true date in its description. Closing never loses anything.</p>
    </div>

    @if (readOnly()) { <p class="sys-alert sys-alert-warning mb-3" role="status" data-testid="lock-readonly">Read-only: your subscription limits this screen.</p> }
    @if (notice(); as n) { <p class="sys-alert sys-alert-success mb-3" role="status" data-testid="lock-notice">{{ n }}</p> }
    @if (loadError(); as e) {
      <div class="sys-alert sys-alert-danger mb-3 flex flex-wrap items-center justify-between gap-2" role="alert" data-testid="lock-error">
        <span>{{ e }}</span><button type="button" class="btn-outline px-2 py-1 text-sm" data-testid="lock-retry" (click)="load()">Try again</button></div>
    }

    <section class="app-card mb-4" data-testid="lock-state" [attr.data-locked]="lock()?.lockedThroughDate ? 'yes' : 'no'" aria-label="The books now">
      @if (lock(); as l) {
        @if (l.lockedThroughDate) {
          <p class="text-lg font-semibold" data-testid="lock-through">The books are closed through {{ l.lockedThroughDate }}</p>
          <p class="mt-1 text-sm text-ink/80" data-testid="lock-by">Set by {{ l.byName }}, {{ l.lockedAtUtc | tenantTime }}. Why: {{ l.reason }}</p>
        } @else {
          <p class="text-lg font-semibold" data-testid="lock-through">The books are open: nothing is closed.</p>
          <p class="mt-1 text-sm text-ink/80">An entry can be dated any day up to today.</p>
        }
        @if (!l.caughtUp) { <p class="mt-2 text-sm" data-testid="lock-catching-up">The ledger is still posting past activity. Closing further first brings it up to date, and says so if it cannot finish yet: try again in a few minutes.</p> }
      } @else if (!loadError()) { <p class="text-ink/70" role="status" data-testid="lock-loading">Loading...</p> }
    </section>

    @if (lock(); as l) {
      @if (!canPost()) {
        <p class="sys-alert sys-alert-info mb-4" role="status" data-testid="lock-view-only">You can read the lock here. Closing the books needs the right to post ledger entries, which the Accountant role has.</p>
      } @else if (!allBranches()) {
        <p class="sys-alert sys-alert-info mb-4" role="status" data-testid="lock-branches">Closing the books covers the whole company, so it needs access to every branch. You work at some branches only, so ask the owner or someone who works at every branch.</p>
      } @else {
        <section class="app-card mb-4" data-testid="lock-form" aria-label="Change the lock">
          <h2 class="mb-2 text-lg font-semibold">{{ l.lockedThroughDate ? 'Change the date' : 'Close the books' }}</h2>
          @if (l.lockedThroughDate && !isOwner()) {
            <p class="mb-3 text-sm text-ink/80" data-testid="lock-owner-only">You can close more of the past, with a later date. Only the owner can open a closed period again.</p>
          }
          <form class="space-y-3" (submit)="$event.preventDefault(); save()" novalidate>
            <div class="grid gap-3 sm:grid-cols-[12rem_1fr]">
              <div>
                <label class="app-label" for="lk-date">Closed through</label>
                <input id="lk-date" type="date" class="app-input" data-testid="lock-date" [min]="minDate()" [max]="l.latestAllowed" [attr.aria-invalid]="dateError() ? 'true' : null"
                       [ngModel]="date()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="date.set($event); problem.set(null); fieldErrors.set({})" />
                @if (dateError(); as m) { <p class="app-error" role="alert" data-testid="error-lock-date">{{ m }}</p> }
                @else { <p class="mt-1 text-xs text-ink/70">Up to yesterday, {{ l.latestAllowed }}, at the latest.</p> }
              </div>
              <div>
                <label class="app-label" for="lk-reason">Why (it is kept in the history)</label>
                <input id="lk-reason" class="app-input" maxlength="300" autocomplete="off" data-testid="lock-reason" placeholder="For example: October books agreed with the accountant" [attr.aria-invalid]="reasonError() ? 'true' : null"
                       [ngModel]="reason()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="reason.set($event); problem.set(null); fieldErrors.set({})" />
                @if (reasonError(); as m) { <p class="app-error" role="alert" data-testid="error-lock-reason">{{ m }}</p> }
              </div>
            </div>
            @if (problem(); as p) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="lock-problem">{{ p }}</p> }
            <div class="flex flex-wrap items-center gap-2">
              <button type="submit" class="btn-primary" data-testid="lock-save" zpAction="ledger.post" [disabled]="!canSave()">{{ busy() ? 'Saving...' : saveLabel() }}</button>
              @if (l.lockedThroughDate && isOwner()) {
                <button type="button" class="btn-outline" data-testid="lock-clear" zpAction="ledger.post" [disabled]="readOnly() || busy() || reason().trim().length < 5" (click)="clear()">Open every period</button>
              }
            </div>
          </form>
        </section>
      }
    }

    <h2 class="mb-2 text-lg font-semibold">History</h2>
    <div class="app-card overflow-x-auto p-0" data-testid="lock-history">
      <table class="app-table">
        <caption class="sr-only">Every change to the lock, newest first</caption>
        <thead><tr><th>When</th><th>By</th><th>Change</th><th>Why</th></tr></thead>
        <tbody>
          @for (c of history(); track c.changedAtUtc + c.byName) {
            <tr [attr.data-testid]="'lock-change-' + $index">
              <td class="whitespace-nowrap">{{ c.changedAtUtc | tenantTime }}</td>
              <td>{{ c.byName }}</td>
              <td [attr.data-testid]="'lock-change-text-' + $index">{{ changeText(c) }}</td>
              <td class="max-w-[24rem]">{{ c.reason }}</td>
            </tr>
          } @empty { <tr><td colspan="4" class="py-8 text-center text-ink/70" data-testid="lock-history-empty">{{ lock() ? 'The books have never been closed.' : 'Loading...' }}</td></tr> }
        </tbody>
      </table>
    </div>
    <p class="mt-3 text-sm"><a class="underline" routerLink="/app/ledger/entries" data-testid="link-entries">Ledger Entries</a> · <a class="underline" routerLink="/app/ledger/reports/journal">Ledger Journal</a></p>
  `
})
export class LedgerLockComponent implements OnInit {
  private readonly api = inject(LedgerApi);
  private readonly auth = inject(AuthService);
  private readonly confirm = inject(ConfirmService);

  protected readonly lock = signal<LedgerLockDto | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly date = signal('');
  protected readonly reason = signal('');
  protected readonly busy = signal(false);
  protected readonly problem = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly fieldErrors = signal<Readonly<Record<string, readonly string[]>>>({});

  protected readonly readOnly = computed(() => this.auth.accessModeFor(FEATURES.FINANCIAL_REPORTING) === 'readonly');
  protected readonly canPost = computed(() => this.auth.hasPermission(SCREEN_PERMISSIONS.LEDGER_POST));
  protected readonly allBranches = computed(() => this.auth.session()?.hasAllBranches ?? false);
  protected readonly isOwner = computed(() => this.auth.session()?.membership.isOwner ?? false);
  protected readonly history = computed<readonly LedgerLockChangeDto[]>(() => this.lock()?.history ?? []);

  /** Someone who is not the owner can only close more: the earliest date they can pick is the day after the one the books are closed through. */
  protected readonly minDate = computed(() => { const l = this.lock(); return l?.lockedThroughDate && !this.isOwner() ? addDays(l.lockedThroughDate, 1) : ''; });

  protected readonly dateError = computed(() => {
    const l = this.lock();
    const d = this.date();
    if (!l || d === '') return null;
    if (!isDay(d)) return 'Choose a date.';
    if (d > l.latestAllowed) return `The books can be closed through yesterday (${l.latestAllowed}) at the latest.`;
    if (l.lockedThroughDate && d === l.lockedThroughDate) return `The books are already closed through ${d}.`;
    if (l.lockedThroughDate && d < l.lockedThroughDate && !this.isOwner()) return 'Only the owner can open a closed period again.';
    return this.fieldErrors()['date']?.[0] ?? null;
  });
  protected readonly reasonError = computed(() => {
    const t = this.reason().trim();
    return this.fieldErrors()['reason']?.[0] ?? (t.length > 0 && t.length < 5 ? 'Say why, in at least 5 characters.' : null);
  });

  /** Whether the date asked for closes more of the past, or opens some of it again. */
  protected readonly direction = computed<'close' | 'open' | 'none'>(() => {
    const l = this.lock();
    const d = this.date();
    if (!l || !isDay(d) || d === l.lockedThroughDate) return 'none';
    return !l.lockedThroughDate || d > l.lockedThroughDate ? 'close' : 'open';
  });
  protected readonly saveLabel = computed(() => (this.direction() === 'open' ? 'Open the days after this date' : 'Close the books through this date'));
  protected readonly canSave = computed(() => !this.readOnly() && !this.busy() && this.direction() !== 'none' && !this.dateError() && this.reason().trim().length >= 5);

  ngOnInit(): void { void this.load(); }

  protected async load(): Promise<void> {
    this.loadError.set(null);
    try { this.lock.set(await firstValueFrom(this.api.lock())); }
    catch (err) { this.loadError.set(toApiError(err).message); }
  }

  protected changeText(c: LedgerLockChangeDto): string {
    if (c.newDate === null) return c.previousDate ? `Opened again (it was closed through ${c.previousDate})` : 'Opened';
    if (c.previousDate === null) return `Closed through ${c.newDate}`;
    return c.newDate > c.previousDate ? `Moved from ${c.previousDate} to ${c.newDate}` : `Opened again: from ${c.previousDate} back to ${c.newDate}`;
  }

  protected async save(): Promise<void> {
    if (!this.canSave()) return;
    const d = this.date();
    const closing = this.direction() === 'close';
    const ok = await this.confirm.ask({
      title: closing ? 'Close the books?' : 'Open a closed period again?',
      message: closing
        ? `Close the books through ${d}?\n\nNothing, typed or posted by ZestPoint, can then be dated on or before that day. Only the owner can open it again.`
        : `Open the books again, closed through ${d} from now on?\n\nDays after ${d} accept entries again. Every change is kept in the history.`,
      confirmLabel: closing ? 'Close the books' : 'Open them again',
      danger: !closing
    });
    if (ok) await this.send(d, closing ? `The books are closed through ${d}.` : `The books are now closed through ${d}.`);
  }

  protected async clear(): Promise<void> {
    if (this.busy() || this.reason().trim().length < 5) return;
    const ok = await this.confirm.ask({
      title: 'Open every period?',
      message: 'Open all of the books?\n\nNothing will be closed, so entries can be dated on any day again. The change is kept in the history.',
      confirmLabel: 'Open every period',
      danger: true
    });
    if (ok) await this.send(null, 'The books are open.');
  }

  private async send(date: string | null, done: string): Promise<void> {
    this.busy.set(true);
    this.problem.set(null);
    this.fieldErrors.set({});
    this.notice.set(null);
    try {
      this.lock.set(await firstValueFrom(this.api.setLock({ date, reason: this.reason().trim() })));
      this.date.set('');
      this.reason.set('');
      this.notice.set(done);
    } catch (err) {
      const e = toApiError(err);
      this.fieldErrors.set(e.fieldErrors);
      this.problem.set(Object.keys(e.fieldErrors).length > 0 ? null : e.message);
      // Somebody else may have changed the lock in the meantime: what is shown is read again so the next try is made on the true date.
      if (e.status === 409 || e.status === 403) await this.load();
    } finally {
      this.busy.set(false);
    }
  }
}
