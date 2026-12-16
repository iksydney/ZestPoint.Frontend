import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { GiftCardDto, IssuedGiftCardDto } from '../../core/models/gift-card.model';
import { VoidAuthorizer } from '../../core/models/ops.model';
import { SCREEN_PERMISSIONS } from '../../core/models/rbac.model';
import { toApiError } from '../../core/services/api.util';
import { AuthService } from '../../core/services/auth.service';
import { GiftCardsApi } from '../../core/services/gift-cards.service';
import { SyncAgentService } from '../../core/services/sync-agent.service';
import { DialogComponent, ToastService } from '../../shared/ui/feedback';
import { GiftCardIssuedComponent } from '../customers/gift-card-issued.component';
import { VoidAuthoriserComponent } from './void-authoriser.component';

/**
 * A customer has lost a gift card (owner's decision 2026-11-24, FND-130 item 2): the person at the till finds the card by what the customer can say about it and has it cancelled and issued again, with a manager's own
 * details typed for it. A person who holds the right to manage gift cards (`giftcards.manage`) types nothing: they are the manager. Two routes, both of the server's own checks (`POST gift-cards/lookup`, then
 * `POST gift-cards/{id}/cancel-reissue/authorised`); the manager's details are asked once and kept in this window's memory only while it is open, never stored, queued, logged or sent anywhere but those two calls, and are wiped
 * after a refusal and when the window closes. The old card is cancelled in the manager's name, with the reason and the person who asked; what is left on it moves to a new card whose code is shown once, here. It needs the
 * server, so offline it says so and does nothing. The Gift Cards screen is the manager's own view of the same thing.
 */
@Component({
    selector: 'zp-lost-gift-card',
    imports: [CurrencyPipe, DatePipe, FormsModule, DialogComponent, VoidAuthoriserComponent, GiftCardIssuedComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <zp-dialog [open]="open()" [title]="issued() ? 'The new gift card' : 'A lost gift card'" [wide]="true" (closed)="closed.emit()">
      @if (issued(); as card) {
        <zp-gift-card-issued [card]="card" [companyName]="companyName()" (done)="closed.emit()" />
      } @else {
        <div class="space-y-3" data-testid="lost-card">
          <p class="text-sm text-ink/80">Find the card the customer lost, and a new card is made for what is left on it. The old card is cancelled, so its code stops working. It is recorded with who asked, who approved it and the reason.
            A card that is cancelled, or has nothing left, is not shown.</p>
          @if (!online()) { <p class="sys-alert sys-alert-warning" role="status" data-testid="lost-offline">Finding a card needs a connection: the server checks the manager's details. Try again when this device is back online.</p> }
          @if (mayManage()) {
            <p class="text-sm text-ink/80" data-testid="lost-manager-note">You may manage gift cards, so nobody else has to approve it. It is recorded with your name.</p>
          } @else {
            <div data-testid="lost-authoriser">
              <p class="mb-2 text-sm text-ink/80">Finding a card, and replacing it, needs a manager who may manage gift cards. They type their own details here; they are used for both and kept nowhere.</p>
              <zp-void-authoriser role="manager" [clearSecret]="attempts()" (changed)="authorizer.set($event)" />
            </div>
          }
          <form class="flex flex-wrap items-end gap-2" (submit)="$event.preventDefault(); find()" aria-label="Find the card">
            <div class="min-w-[14rem] flex-1">
              <label class="app-label" for="lost-search">What does the customer remember?</label>
              <input id="lost-search" class="app-input" maxlength="80" autocomplete="off" data-testid="lost-search" placeholder="Card number, last four characters, name, phone or e-mail" [ngModel]="search()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="searchChanged($event)" />
            </div>
            <button type="submit" class="btn-primary touch-target" data-testid="lost-find" [disabled]="!canFind()">{{ finding() ? 'Looking...' : 'Find the card' }}</button>
          </form>
          @if (problem(); as why) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="lost-problem">{{ why }}</p> }
          @if (found(); as list) {
            @if (list.length === 0) {
              <p class="text-sm" role="status" data-testid="lost-none">No card with something left on it matches that. Try the number or the last four characters, or ask what name, phone or e-mail it was given to.</p>
            } @else {
              <ul class="space-y-2" data-testid="lost-results" aria-label="Cards found">
                @for (c of list; track c.id) {
                  <li class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ink/15 p-3" [class.border-primary]="chosen()?.id === c.id" [attr.data-testid]="'lost-card-' + c.number">
                    <div class="min-w-0 text-sm">
                      <p class="font-medium">Card {{ c.number }}, ends {{ c.last4 }}@if (c.state === 'Expired') { <span class="app-badge app-badge-warning ml-1">expired</span> }</p>
                      <p class="text-ink/80">{{ c.balance | currency: c.currencyCode : 'symbol-narrow' : '1.2-2' }} left@if (c.recipientName) { , for {{ c.recipientName }} }@if (c.soldAtUtc) { , sold {{ c.soldAtUtc | date: 'mediumDate' }} }</p>
                    </div>
                    <button type="button" class="btn-outline touch-target" [attr.data-testid]="'lost-choose-' + c.number" [attr.aria-pressed]="chosen()?.id === c.id" (click)="choose(c)">{{ chosen()?.id === c.id ? 'This one' : 'Choose this card' }}</button>
                  </li>
                }
              </ul>
            }
          }
          @if (chosen(); as c) {
            <form class="space-y-3 rounded-lg bg-ink/5 p-3" (submit)="$event.preventDefault(); replace()" data-testid="lost-form">
              <p class="text-sm">Card {{ c.number }} (ends {{ c.last4 }}) has {{ c.balance | currency: c.currencyCode : 'symbol-narrow' : '1.2-2' }} left. It will be cancelled and that balance issued again on a new card with a new code, shown once.</p>
              <div><label class="app-label" for="lost-reason">Why is it being cancelled?</label>
                <input id="lost-reason" class="app-input" maxlength="300" autocomplete="off" data-testid="lost-reason" placeholder="For example: lost, stolen, sent to the wrong person" [ngModel]="reason()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="reason.set($event)" /></div>
              <div class="flex justify-end gap-2">
                <button type="button" class="btn-ghost touch-target" data-testid="lost-keep" (click)="chosen.set(null)">Keep the card</button>
                <button type="submit" class="btn-primary touch-target" data-testid="lost-replace" [disabled]="!canReplace()">{{ replacing() ? 'Working...' : 'Cancel it and issue a new card' }}</button>
              </div>
            </form>
          }
          <div class="flex justify-end"><button type="button" class="btn-ghost touch-target" data-testid="lost-close" (click)="closed.emit()">Close</button></div>
        </div>
      }
    </zp-dialog>
  `
})
export class LostGiftCardComponent {
  private readonly auth = inject(AuthService);
  private readonly cards = inject(GiftCardsApi);
  private readonly sync = inject(SyncAgentService);
  private readonly toast = inject(ToastService);

  readonly open = input(false);
  /** The branch the till is at: the manager's right is checked there. */
  readonly branchId = input<string | null>(null);
  readonly companyName = input('');
  readonly closed = output<void>();

  protected readonly online = this.sync.online;
  protected readonly mayManage = computed(() => this.auth.hasPermission(SCREEN_PERMISSIONS.GIFT_CARDS_MANAGE));
  /** The manager's details, once both halves of one pair are typed. Held here only while the window is open. */
  protected readonly authorizer = signal<VoidAuthorizer | null>(null);
  /** Raised after a refusal and after a replacement so the typed PIN or password is wiped, never left in the box. */
  protected readonly attempts = signal(0);
  protected readonly search = signal('');
  protected readonly finding = signal(false);
  protected readonly replacing = signal(false);
  protected readonly problem = signal<string | null>(null);
  protected readonly found = signal<readonly GiftCardDto[] | null>(null);
  protected readonly chosen = signal<GiftCardDto | null>(null);
  protected readonly reason = signal('');
  /** The new card, once: its code is on this screen only until the window is closed. */
  protected readonly issued = signal<IssuedGiftCardDto | null>(null);

  protected readonly approved = computed(() => this.mayManage() || this.authorizer() !== null);
  protected readonly canFind = computed(() => this.online() && !this.finding() && !this.replacing() && !!this.branchId() && this.search().trim().length > 0 && this.approved());
  protected readonly canReplace = computed(() => this.online() && !this.finding() && !this.replacing() && this.chosen() !== null && this.reason().trim().length >= 3 && this.approved());

  constructor() {
    // Nothing typed, found or issued outlives the window: it starts empty every time it opens, and is emptied when it closes.
    effect(() => {
      this.open();
      untracked(() => this.reset());
    }, { allowSignalWrites: true });
  }

  protected searchChanged(value: string): void {
    this.search.set(value);
    this.found.set(null);
    this.chosen.set(null);
    this.problem.set(null);
  }

  protected choose(card: GiftCardDto): void {
    this.chosen.set(card);
    this.reason.set('');
    this.problem.set(null);
  }

  protected async find(): Promise<void> {
    const branchId = this.branchId();
    if (!this.canFind() || !branchId) return;
    this.finding.set(true);
    this.problem.set(null);
    this.chosen.set(null);
    try {
      this.found.set(await firstValueFrom(this.cards.lookup({ search: this.search().trim(), branchId, ...(this.mayManage() ? {} : { authorizer: this.authorizer() }) })));
    } catch (err) {
      this.found.set(null);
      this.problem.set(toApiError(err).message);
      this.attempts.update((n) => n + 1);   // a refusal wipes the typed PIN or password
    } finally {
      this.finding.set(false);
    }
  }

  protected async replace(): Promise<void> {
    const card = this.chosen();
    if (!card || !this.canReplace()) return;
    this.replacing.set(true);
    this.problem.set(null);
    try {
      const done = await firstValueFrom(this.cards.cancelAndReissueAuthorised(card.id, this.reason().trim(), this.mayManage() ? null : this.authorizer()));
      this.issued.set(done.replacement);
      this.found.set(null);
      this.chosen.set(null);
      this.authorizer.set(null);
      this.attempts.update((n) => n + 1);
      this.toast.success(`Card ${card.number} cancelled; its balance is on card ${done.replacement.number}.`);
    } catch (err) {
      this.problem.set(toApiError(err).message);
      this.attempts.update((n) => n + 1);
    } finally {
      this.replacing.set(false);
    }
  }

  private reset(): void {
    this.authorizer.set(null);
    this.attempts.update((n) => n + 1);
    this.search.set('');
    this.finding.set(false);
    this.replacing.set(false);
    this.problem.set(null);
    this.found.set(null);
    this.chosen.set(null);
    this.reason.set('');
    this.issued.set(null);
  }
}
