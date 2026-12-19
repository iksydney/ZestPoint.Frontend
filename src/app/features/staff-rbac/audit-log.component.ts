import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { EMPTY, catchError, debounceTime, firstValueFrom, switchMap, tap } from 'rxjs';
import { ApiEnvelope } from '../../core/models/api.model';
import { AuditLogDto } from '../../core/models/staff.model';
import { toApiError, unwrap } from '../../core/services/api.util';
import { AuditApiService } from '../../core/services/staff.services';
import { AUDIT_AREAS } from './audit-areas';
import { SearchSelectComponent, SelectOption } from '../../shared/ui/search-select.component';

/**
 * A stock group saved under a name that only looks like another group's carries that group's name in its details (`similarTo`, FND-160): the company owner was asked "Create it anyway?" and said yes. The action's code is the same as for any other group
 * (`inventory.group.created`, `inventory.group.updated`), so the words are chosen by the details and an entry without `similarTo` has none, as before.
 */
const SIMILAR_GROUP_WORDS: Readonly<Record<string, (similarTo: string) => string>> = {
  'inventory.group.created': (s) => `A stock group was made under a name that only looks like '${s}': the owner said to create it anyway`,
  'inventory.group.updated': (s) => `A stock group was renamed to a name that only looks like '${s}': the owner said to save it anyway`
};

function similarWords(a: AuditLogDto): string | null {
  const words = SIMILAR_GROUP_WORDS[a.action];
  if (!words || !a.detailsJson) return null;
  try {
    const similarTo = (JSON.parse(a.detailsJson) as { similarTo?: unknown }).similarTo;
    return typeof similarTo === 'string' && similarTo ? words(similarTo) : null;
  } catch { return null; }
}

/** Plain words for the actions that were added with the controls of 2026-12 (a payment with no shift, the cash-out limit, a discount or cash out a supervisor was asked to approve, favourites), for a phone's discard record, and for the ones of 2026-12-14 (a gift card refunded, looked for or reissued at the till, a slip printed, a link switched off, a batch undone, a new phone and the 90 days), and for those of the second-person batch (the limit, goods or stock waiting for a second person, and the other settings that came with it). The code stays beside them. */
const ACTION_WORDS: Readonly<Record<string, string>> = {
  'pos.payment.taken_without_shift': 'A payment was taken with no shift open',
  'pos.shift.cash_out_unauthorised': 'A cash out above the limit was recorded with nobody\'s approval',
  'pos.discount.authorisation_refused': 'A supervisor\'s approval of a discount was refused',
  'pos.shift.cash_out_authorisation_refused': 'A supervisor\'s approval of a cash out was refused',
  'settings.favourite_items.changed': 'Use of favourite items was switched on or off',
  'settings.cash_out_limit.changed': 'The cash-out limit was changed',
  'sync.operation.discarded': 'A phone threw away changes it could not send',
  'auth.phone.signed_in': 'Someone signed in on a phone (newPhone says whether it was a phone they had not used before)',
  'auth.session.phone_ceiling': 'A phone\'s sign-in was ended because it reached its 90 days: the person signs in again',
  'giftcard.cancelled_by_refund': 'A gift card was cancelled because the money paid for it was refunded',
  'giftcard.looked_up': 'A customer\'s lost gift card was looked for at the till (how many were found, never a code)',
  'giftcard.cancelled_reissued': 'A gift card was cancelled and issued again on a new card (who asked and who approved it are in the details)',
  'giftcard.authorisation_refused': 'A manager\'s details for finding or reissuing a gift card were refused',
  'giftcard.slip_printed': 'A gift card slip was reported printed (the card, how many copies and the printer; never the code)',
  'kitchen.production.undone': 'A batch was undone: its ingredients went back into stock and its portions came off the shelf',
  'pos.receipt.link_switched_off': 'The web link of a receipt was switched off for good',
  'purchasing.order.link_switched_off': 'The web link of a purchase order was switched off for good',
  'settings.second_person_limit.changed': 'The second-person limit was changed',
  'settings.table_menu_stock.changed': 'Showing stock on the table menu was switched on or off',
  'settings.message_retention.changed': 'How long the words of sent messages are kept was changed',
  'settings.screen_capture.changed': 'Blocking screenshots and screen recording on phones was switched on or off',
  'purchase.direct.waiting': 'Goods booked without an order were sent for a second person to confirm',
  'purchase.direct.confirmed': 'Goods booked without an order were confirmed by a second person and booked into stock',
  'purchase.direct.refused': 'Goods booked without an order were turned down by a second person (nothing was booked)',
  'purchase.direct.cancelled': 'Goods booked without an order were taken back by the person who made them',
  'purchase.direct.expired': 'Goods booked without an order were let go: nobody confirmed them in 7 days',
  'purchase.direct.second_person_refused': 'A second person\'s confirmation of goods booked without an order was refused',
  'inventory.adjustment.second_person_refused': 'A second person\'s confirmation of a stock adjustment was refused',
  'inventory.adjustment.expired': 'A stock adjustment waiting for a second person was let go: nobody confirmed it in 7 days'
};

/**
 * The activity log: who did what and when (append-only on the server). Filters for an audit: the kind of activity, the person, a date
 * range and free text found in the action, the person's name, the record's id or the details (a bill number, an amount, a reason).
 */
@Component({
    selector: 'zp-audit-log',
    imports: [DatePipe, FormsModule, SearchSelectComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <form class="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Filter the activity log" (submit)="$event.preventDefault()" data-testid="audit-filters">
      <div>
        <label class="app-label" for="a-action">Kind of activity</label>
        <select id="a-action" class="app-input" [ngModel]="action()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="action.set($event); page.set(1)" data-testid="audit-filter">
          @for (a of areas; track a[0]) { <option [value]="a[0]">{{ a[1] }}</option> }
        </select>
      </div>
      <div>
        <label class="app-label" for="a-who">Person</label>
        <zp-search-select inputId="a-who" testId="audit-who" emptyLabel="Anyone" noun="person" placeholder="Search people"
                          [options]="peopleOptions()" [value]="actor()" (valueChange)="actor.set($event); page.set(1)" />
      </div>
      <div><label class="app-label" for="a-from">From</label><input id="a-from" type="date" class="app-input" [ngModel]="from()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="from.set($event); page.set(1)" data-testid="audit-from" /></div>
      <div><label class="app-label" for="a-to">To</label><input id="a-to" type="date" class="app-input" [ngModel]="to()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="to.set($event); page.set(1)" data-testid="audit-to" /></div>
      <div><label class="app-label" for="a-search">Search</label><input id="a-search" type="search" class="app-input" placeholder="Bill number, amount, reason..." [ngModel]="search()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="search.set($event); page.set(1)" data-testid="audit-search" /></div>
    </form>
    @if (error()) { <p class="sys-alert sys-alert-danger mb-3" role="alert">{{ error() }}</p> }
    <div class="app-card overflow-x-auto p-0">
      <table class="app-table" data-testid="audit-table">
        <caption class="sr-only">Activity log</caption>
        <thead><tr><th>When</th><th>Who</th><th>Action</th><th>About</th><th>Details</th></tr></thead>
        <tbody>
          @for (a of items(); track a.id) {
            <tr><td class="whitespace-nowrap text-xs">{{ a.occurredAtUtc | date: 'medium' }}</td><td>{{ a.actorName ?? 'System' }}</td>
              <td class="text-xs">@if (words(a); as w) { <span class="block font-sans text-sm font-semibold" data-testid="audit-words">{{ w }}</span> }<span class="font-mono">{{ a.action }}</span></td><td class="text-xs">{{ a.entityType }}</td>
              <td class="max-w-md text-xs text-ink/80">
                <button type="button" class="block w-full text-left" [class.truncate]="opened() !== a.id" [attr.aria-expanded]="opened() === a.id" [title]="opened() === a.id ? 'Show less' : 'Show all of it'" (click)="opened.set(opened() === a.id ? null : a.id)">{{ a.detailsJson ?? '' }}</button>
              </td></tr>
          } @empty { <tr><td colspan="5" class="py-8 text-center text-ink/70">{{ loading() ? 'Loading...' : filtered() ? 'Nothing matches these filters.' : 'Nothing recorded yet.' }}</td></tr> }
        </tbody>
      </table>
    </div>
    <div class="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm text-ink/80">
      <span data-testid="audit-total">{{ total() }} entries</span>
      <span class="flex items-center gap-2">
        @if (filtered()) { <button type="button" class="btn-ghost px-2 py-1" data-testid="audit-clear" (click)="clear()">Clear filters</button> }
        <button type="button" class="btn-outline px-2 py-1" [disabled]="page() <= 1" (click)="page.set(page() - 1)">Newer</button>
        <button type="button" class="btn-outline px-2 py-1" [disabled]="page() * pageSize >= total()" (click)="page.set(page() + 1)">Older</button>
      </span>
    </div>
  `
})
export class AuditLogComponent implements OnInit {
  private readonly api = inject(AuditApiService);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly areas = AUDIT_AREAS;
  protected readonly words = (a: AuditLogDto): string | null => ACTION_WORDS[a.action] ?? similarWords(a);
  protected readonly pageSize = 25;
  protected readonly action = signal('');
  protected readonly actor = signal('');
  protected readonly peopleOptions = computed<readonly SelectOption[]>(() => this.people().map((p) => ({ value: p.id, label: p.name })));
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly search = signal('');
  protected readonly page = signal(1);
  protected readonly opened = signal<string | null>(null);
  protected readonly people = signal<readonly { id: string; name: string }[]>([]);
  protected readonly items = signal<readonly AuditLogDto[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly filtered = computed(() => !!(this.action() || this.actor() || this.from() || this.to() || this.search().trim()));

  constructor() {
    toObservable(computed(() => ({ a: this.action(), w: this.actor(), f: this.from(), t: this.to(), s: this.search().trim(), p: this.page() }))).pipe(
      debounceTime(250),
      tap(() => this.loading.set(true)),
      switchMap((f) => this.api.list({
        action: f.a || undefined, actor: f.w || undefined, search: f.s || undefined,
        // The dates are the person's own days: from the first moment of one to the last moment of the other.
        from: f.f ? new Date(`${f.f}T00:00:00`).toISOString() : undefined, to: f.t ? new Date(`${f.t}T23:59:59.999`).toISOString() : undefined,
        page: f.p, pageSize: this.pageSize
      }).pipe(
        catchError((e: unknown) => { this.error.set(toApiError(e).message); this.loading.set(false); return EMPTY; }) // keep the stream alive after a failure
      )),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((r) => { this.items.set(r.items); this.total.set(r.total); this.loading.set(false); this.error.set(null); });
  }

  ngOnInit(): void {
    void firstValueFrom(this.http.get<ApiEnvelope<{ id: string; name: string }[]>>('/api/v1/me/colleagues').pipe(unwrap())).then((l) => this.people.set(l)).catch(() => undefined);
  }

  protected clear(): void {
    this.action.set('');
    this.actor.set('');
    this.from.set('');
    this.to.set('');
    this.search.set('');
    this.page.set(1);
  }
}
