import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, computed, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { PriceLookupAvailability, PriceLookupCategoryDto, PriceLookupItemDto, PriceLookupPackDto, PriceLookupStaffDto, PriceLookupTaxDto } from '../../core/models/price-lookup.model';
import { SCREEN_PERMISSIONS } from '../../core/models/rbac.model';
import { TenantTimePipe } from '../../core/pipes/tenant-time.pipe';
import { money, quantity } from '../../core/receipt/receipt-render';
import { toApiError } from '../../core/services/api.util';
import { AuthService } from '../../core/services/auth.service';
import { BranchContextService } from '../../core/services/branch-context.service';
import { KioskService } from '../../core/services/kiosk.service';
import { LookupDeviceService } from '../../core/services/lookup-device.service';
import { PriceLookupApi } from '../../core/services/price-lookup.service';
import { IconName } from '../../shared/ui/icon-paths';
import { KioskTapComponent } from '../../shared/ui/kiosk-tap.component';
import { BranchPickerComponent } from '../../shared/ui/ops-chrome.components';
import { ZpIconComponent } from '../../shared/ui/zp-icon.component';
import { KioskRestoreComponent } from './kiosk-restore.component';
import { PriceCheckerSetupComponent } from './price-checker-setup.component';
import { LookupPictureComponent } from './price-lookup-picture.component';

type Phase = 'start' | 'loading' | 'item' | 'list' | 'notfound' | 'error';

/** What went wrong, in the words shown, and whether the screen tries again by itself (only for a lost connection). */
interface Problem { readonly words: string; readonly detail: string | null; readonly auto: boolean }

/** How long a shopper's screen keeps an answer with nobody touching it, and how long it keeps a "not found" (owner's decision, 2026-12-23). */
const IDLE_ANSWER_MS = 20_000;
const IDLE_NOT_FOUND_MS = 8_000;
/** Press and hold the title this long to sign a shopper-facing device out (or, on a Price Checker that hides the other screens, to open "Bring the screens back"). */
const HOLD_SIGN_OUT_MS = 2_000;
const STAFF_OFF_WORDS = 'Stock details are not switched on for this company.';
const STAFF_FAILED_WORDS = 'Stock details could not be loaded.';
/** A lost connection is tried again this often. */
const RETRY_MS = 5_000;
/** Typing in the box searches this long after the last key. */
const TYPE_PAUSE_MS = 350;
/** A keyboard-style scanner sends its characters a few milliseconds apart and then Enter; a person never does. */
const SCAN_GAP_MS = 150;
const SCAN_MIN_LENGTH = 3;
const PAGE_SIZE = 20;
/** Digits only, the length of a barcode: Enter in the box looks the number up as a code first (a scanner that was aimed at the box types it in there). */
const BARCODE_IN_BOX = /^\d{8,14}$/;

const AVAILABILITY: Readonly<Record<Exclude<PriceLookupAvailability, 'not_tracked'>, { readonly words: string; readonly icon: IconName; readonly badge: string }>> = {
  in_stock: { words: 'In stock', icon: 'check', badge: 'app-badge-success' },
  low: { words: 'Only a few left', icon: 'alert', badge: 'app-badge-warning' },
  out: { words: 'Out of stock', icon: 'x', badge: 'app-badge-danger' }
};

/**
 * The price look-up (premium module `price_lookup`, owner's decisions 2026-12-23): one screen for a shelf or counter device. Scan a barcode (a keyboard-style scanner works with the page merely open: its
 * burst of characters and Enter is caught anywhere on the page) or type a name, or browse a category, and the item comes up with a huge price, any special, its tax in words, whether it is in stock in words,
 * its pack prices and its picture. Everything shown is what the server sent: no price is worked out here, and the staff panel (exact quantity, bins, other branches, cost) is drawn only when the server sent it.
 *
 * Two views by role. The customer view (`pricelookup.use` only) never asks for, shows or logs a quantity or a cost and clears its answer by itself after 20 seconds (8 after a "not found"), so the next shopper starts clean.
 * The staff view (also `pricelookup.staff`) keeps its answer, has an ordinary Sign out, and asks the server for the item's staff panel (a route of its own) AFTER the card is up: the price never waits on the panel, and a panel that
 * cannot be had (refused, no connection) is simply not drawn. On a look-up-only device (LookupDeviceService) the customer view has no visible way out: pressing and holding the title for two
 * seconds signs out, and a hidden button that appears when it is reached with Tab does the same for a keyboard.
 *
 * A customer-view device whose company hides the other screens (KIOSK MODE, KioskService; owner's decisions 2026-12-25) goes further: a "Tap to start" screen takes it full screen, there is no way to sign out,
 * and pressing and holding the title for two seconds opens "Bring the screens back", where a person who may set the Price Checker up types one pair of their details (staff code and PIN, or e-mail and password).
 * The staff view and every account with other screens are never changed by it. A person who holds `pricelookup.manage` finds a small set-up panel at the foot of the screen (not on a hidden device).
 */
@Component({
  selector: 'zp-price-lookup',
  imports: [BranchPickerComponent, KioskRestoreComponent, KioskTapComponent, LookupPictureComponent, PriceCheckerSetupComponent, TenantTimePipe, ZpIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <zp-kiosk-tap />
    @if (restoreOpen()) { <zp-kiosk-restore (closed)="restoreOpen.set(false)" /> }
    <div class="mx-auto flex w-full max-w-5xl flex-col gap-4 p-3 sm:p-6" data-testid="price-lookup" [attr.data-mode]="staffRight() ? 'staff' : 'customer'" [attr.data-kiosk]="kiosk.active() ? 'on' : 'off'">
      <header class="flex flex-wrap items-center justify-between gap-3">
        <h1 class="relative z-[60] select-none text-xl font-bold sm:text-2xl" style="touch-action: none; -webkit-touch-callout: none" data-testid="lookup-title"
            (pointerdown)="holdStart()" (pointerup)="holdEnd()" (pointerleave)="holdEnd()" (pointercancel)="holdEnd()" (contextmenu)="$event.preventDefault()">Price Look-up</h1>
        <div class="flex flex-wrap items-center gap-3">
          @if (staffRight()) { <span class="app-badge app-badge-primary px-3 py-1 text-sm" data-testid="lookup-mode">Staff view</span> }
          <zp-branch-picker />
          @if (signOutButton()) { <button type="button" class="btn-outline min-h-[56px] px-5 text-base" data-testid="lookup-sign-out" (click)="signOut()">Sign out</button> }
          @if (signOutByHold() && !kiosk.active()) { <button type="button" class="btn-outline sr-only text-base focus:not-sr-only focus:min-h-[56px] focus:px-5" data-testid="lookup-sign-out-keyboard" (click)="signOut()">Sign out</button> }
          @if (signOutByHold() && kiosk.active()) { <button type="button" class="btn-outline sr-only text-base focus:not-sr-only focus:min-h-[56px] focus:px-5" data-testid="lookup-restore-keyboard" (click)="restoreOpen.set(true)">Bring the screens back</button> }
        </div>
      </header>

      <div class="flex flex-col gap-4" aria-live="polite" data-testid="lookup-panel" [attr.data-phase]="phase()">
        @if (noBranch()) {
          <section class="sys-alert sys-alert-warning text-base" role="alert" data-testid="lookup-no-branch">
            <p class="text-lg font-semibold">This screen has no branch to look prices up at.</p>
            <p>Ask a manager to give this sign-in a branch.</p>
          </section>
        } @else {
          @switch (phase()) {
            @case ('start') {
              <section class="app-card flex flex-col items-center gap-3 px-4 py-10 text-center sm:py-14" data-testid="lookup-start">
                <span class="text-primary" aria-hidden="true"><zp-icon name="scan" [size]="72" /></span>
                <h2 class="text-4xl font-extrabold sm:text-6xl">Scan an item</h2>
                <p class="max-w-2xl text-xl text-ink/80 sm:text-2xl">Hold the barcode under the scanner, or type the name below.</p>
              </section>
            }
            @case ('loading') {
              <section class="app-card flex flex-col items-center gap-3 px-4 py-14 text-center" role="status" data-testid="lookup-loading">
                <span class="h-12 w-12 rounded-full border-4 border-ink/20 border-t-primary motion-safe:animate-spin" aria-hidden="true"></span>
                <p class="text-2xl font-semibold">Looking it up...</p>
              </section>
            }
            @case ('notfound') {
              <section class="app-card flex flex-col items-center gap-3 px-4 py-10 text-center" role="status" data-testid="lookup-notfound">
                <span class="text-ink/70" aria-hidden="true"><zp-icon name="search" [size]="64" /></span>
                <h2 class="text-3xl font-extrabold sm:text-5xl">We could not find that item.</h2>
                <p class="text-xl text-ink/80 sm:text-2xl">Try typing its name, or ask a member of staff.</p>
                @if (detail()) { <p class="text-lg text-ink/80" data-testid="lookup-detail">{{ detail() }}</p> }
                <button type="button" class="btn-primary mt-2 min-h-[56px] px-6 text-lg" data-testid="lookup-another" (click)="reset()">Scan another item</button>
              </section>
            }
            @case ('error') {
              @if (problem(); as p) {
                <section class="app-card flex flex-col items-center gap-3 px-4 py-10 text-center" role="alert" data-testid="lookup-error">
                  <span class="text-ink/70" aria-hidden="true"><zp-icon name="alert" [size]="64" /></span>
                  <h2 class="text-3xl font-extrabold sm:text-4xl">{{ p.words }}</h2>
                  @if (p.detail) { <p class="text-lg text-ink/80">{{ p.detail }}</p> }
                  <button type="button" class="btn-primary mt-2 min-h-[56px] px-6 text-lg" data-testid="lookup-try-again" (click)="tryAgain()">Try again</button>
                </section>
              }
            }
            @case ('list') {
              <section class="flex flex-col gap-3" data-testid="lookup-list">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <h2 class="text-2xl font-bold" data-testid="lookup-list-title">{{ listTitle() }}</h2>
                  <button type="button" class="btn-outline min-h-[56px] px-5 text-base" data-testid="lookup-clear" (click)="reset()">Start again</button>
                </div>
                <ul class="m-0 flex list-none flex-col gap-2 p-0">
                  @for (r of results(); track r.id) {
                    <li>
                      <button type="button" class="app-focus flex min-h-[72px] w-full items-center gap-3 rounded-xl border border-ink/15 bg-panel p-2 text-left text-ink hover:bg-ink/5" data-testid="lookup-result" (click)="open(r)">
                        <span class="block h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-ink/10 bg-ink/5">
                          <zp-lookup-picture [itemId]="r.id" [branchId]="branchId()!" [name]="r.name" [has]="r.hasPicture" [iconSize]="28" />
                        </span>
                        <span class="min-w-0 flex-1">
                          <span class="block break-words text-xl font-semibold">{{ r.name }}</span>
                          @if (r.categoryName) { <span class="block text-sm text-ink/70">{{ r.categoryName }}</span> }
                          @if (availability(r.availability); as a) {
                            <span class="app-badge mt-1 gap-1.5 px-2.5 py-1 text-sm" [class]="a.badge"><zp-icon [name]="a.icon" [size]="16" />{{ a.words }}</span>
                          }
                        </span>
                        <span class="shrink-0 text-right">
                          <span class="block text-2xl font-extrabold tabular-nums">{{ money(r.price, r.currencyCode) }}</span>
                          @if (r.reduced) { <span class="block text-sm text-ink/70 line-through">{{ money(r.regularPrice, r.currencyCode) }}</span> }
                        </span>
                      </button>
                    </li>
                  }
                </ul>
                @if (results().length < total()) {
                  <button type="button" class="btn-outline min-h-[56px] w-full text-lg" data-testid="lookup-more" [disabled]="moreBusy()" (click)="loadMore()">{{ moreBusy() ? 'Looking...' : 'Show more' }}</button>
                }
              </section>
            }
            @case ('item') {
              @if (item(); as it) {
                <article class="app-card" data-testid="lookup-item" [attr.data-item]="it.id">
                  <div class="grid gap-5 sm:grid-cols-[14rem_minmax(0,1fr)]">
                    <div class="mx-auto h-48 w-48 overflow-hidden rounded-xl border border-ink/10 bg-ink/5 sm:h-56 sm:w-56" data-testid="lookup-picture">
                      <zp-lookup-picture [itemId]="it.id" [branchId]="branchId()!" [name]="it.name" [has]="it.hasPicture" />
                    </div>
                    <div class="min-w-0">
                      <h2 class="break-words text-3xl font-bold sm:text-4xl" data-testid="lookup-name">{{ it.name }}</h2>
                      @if (it.categoryName || it.sku) {
                        <p class="mt-1 text-base text-ink/70">{{ it.categoryName }}@if (it.categoryName && it.sku) { · }@if (it.sku) { Code {{ it.sku }} }</p>
                      }

                      @if (it.scannedPack; as pack) {
                        <p class="mt-4 text-xl font-semibold" data-testid="lookup-pack-name">{{ packWords(pack) }}</p>
                        <p class="text-5xl font-extrabold leading-none tabular-nums [overflow-wrap:anywhere] min-[420px]:text-6xl sm:text-7xl lg:text-8xl" data-testid="lookup-price">{{ money(pack.price, it.currencyCode) }}</p>
                        <p class="mt-3 text-xl">One on its own: <strong class="tabular-nums" data-testid="lookup-single-price">{{ money(it.price, it.currencyCode) }}</strong></p>
                      } @else {
                        <p class="mt-4 text-5xl font-extrabold leading-none tabular-nums [overflow-wrap:anywhere] min-[420px]:text-6xl sm:text-7xl lg:text-8xl" data-testid="lookup-price">{{ money(it.price, it.currencyCode) }}</p>
                      }

                      @if (it.reduced) {
                        <p class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xl" data-testid="lookup-reduced">
                          <span class="app-badge app-badge-danger px-3 py-1 text-base">{{ it.reducedBy === 'discount' ? percent(it.discountPercent) + '% off' : 'Special price' }}</span>
                          <span>Was <span class="tabular-nums line-through" data-testid="lookup-was">{{ money(it.regularPrice, it.currencyCode) }}</span></span>
                          @if (it.reducedUntilUtc) { <span data-testid="lookup-until">until {{ it.reducedUntilUtc | tenantTime: 'date' }}</span> }
                        </p>
                      }

                      @if (it.tax; as t) { <p class="mt-3 text-lg text-ink/80" data-testid="lookup-tax">{{ taxWords(t) }}</p> }

                      @if (availability(it.availability); as a) {
                        <p class="app-badge mt-3 gap-2 px-4 py-2 text-xl" [class]="a.badge" data-testid="lookup-availability" [attr.data-availability]="it.availability"><zp-icon [name]="a.icon" [size]="26" />{{ a.words }}</p>
                      }
                    </div>
                  </div>

                  @if (it.description) { <p class="mt-4 text-lg text-ink/80" data-testid="lookup-description">{{ it.description }}</p> }

                  @if (it.includes.length) {
                    <section class="mt-4" aria-labelledby="pl-includes" data-testid="lookup-includes">
                      <h3 id="pl-includes" class="text-lg font-semibold">What is in it</h3>
                      <ul class="mt-1 list-disc pl-6 text-lg">@for (line of it.includes; track $index) { <li>{{ line }}</li> }</ul>
                    </section>
                  }

                  @if (otherPacks(it).length) {
                    <section class="mt-4" aria-labelledby="pl-packs" data-testid="lookup-packs">
                      <h3 id="pl-packs" class="text-lg font-semibold">Also sold as</h3>
                      <ul class="m-0 mt-1 list-none divide-y divide-ink/10 p-0 text-lg">
                        @for (p of otherPacks(it); track $index) {
                          <li class="flex items-baseline justify-between gap-3 py-2"><span class="min-w-0 break-words">{{ packWords(p) }}</span><strong class="shrink-0 tabular-nums">{{ money(p.price, it.currencyCode) }}</strong></li>
                        }
                      </ul>
                    </section>
                  }

                  @if (staffNote(); as note) {
                    <p class="mt-5 rounded-lg border border-ink/20 bg-ink/5 px-3 py-2 text-base text-ink/80" role="status" data-testid="lookup-staff-note">{{ note }}</p>
                  }
                  @if (staffView(); as s) {
                    <section class="mt-5 rounded-xl border-2 border-primary/50 bg-primary/10 p-4" aria-labelledby="pl-staff" data-testid="lookup-staff">
                      <h3 id="pl-staff" class="text-lg font-bold">For staff only</h3>
                      <dl class="mt-2 grid gap-x-6 gap-y-2 text-lg sm:grid-cols-2">
                        @if (s.onHand !== null) { <div><dt class="text-sm text-ink/70">On hand here</dt><dd class="font-semibold tabular-nums" data-testid="lookup-onhand">{{ amount(s.onHand, s) }}</dd></div> }
                        @if (s.sellableUnits !== null) { <div><dt class="text-sm text-ink/70">Can be sold now</dt><dd class="font-semibold tabular-nums" data-testid="lookup-sellable">{{ quantity(s.sellableUnits) }}</dd></div> }
                        @if (s.costPrice !== null) { <div><dt class="text-sm text-ink/70">Cost of one</dt><dd class="font-semibold tabular-nums" data-testid="lookup-cost">{{ money(s.costPrice, it.currencyCode) }}</dd></div> }
                      </dl>
                      @if (s.onHand === null) {
                        <p class="mt-2 text-base text-ink/80" data-testid="lookup-no-quantity">{{ s.sellableUnits !== null ? 'It is made from other items, so its stock is what they hold.' : 'Stock is not counted for this item.' }}</p>
                      }
                      @if (s.bins.length) {
                        <h4 class="mt-3 text-base font-semibold">In these bins</h4>
                        <ul class="m-0 list-none p-0 text-lg" data-testid="lookup-bins">
                          @for (b of s.bins; track b.code) { <li class="flex justify-between gap-3 py-1"><span class="min-w-0 break-words">{{ b.code }} · {{ b.name }}</span><strong class="shrink-0 tabular-nums">{{ amount(b.quantity, s) }}</strong></li> }
                        </ul>
                      }
                      @if (s.otherBranches.length) {
                        <h4 class="mt-3 text-base font-semibold">Also at your other branches</h4>
                        <ul class="m-0 list-none p-0 text-lg" data-testid="lookup-branches">
                          @for (o of s.otherBranches; track o.branchId) { <li class="flex justify-between gap-3 py-1"><span class="min-w-0 break-words">{{ o.name }}</span><strong class="shrink-0 tabular-nums">{{ amount(o.onHand, s) }}</strong></li> }
                        </ul>
                      }
                    </section>
                  }

                  <div class="mt-5 flex flex-wrap gap-3">
                    <button type="button" class="btn-primary min-h-[56px] px-6 text-lg" data-testid="lookup-another" (click)="reset()">Scan another item</button>
                    @if (results().length) { <button type="button" class="btn-outline min-h-[56px] px-6 text-lg" data-testid="lookup-back" (click)="backToList()">Back to the list</button> }
                  </div>
                </article>
              }
            }
          }
        }
      </div>

      <form class="flex gap-2" role="search" (submit)="$event.preventDefault(); submit()">
        <label class="sr-only" for="pl-search">Type the name of an item</label>
        <input id="pl-search" type="search" class="app-input min-h-[56px] flex-1 text-xl" placeholder="Type the name of an item" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"
               data-testid="lookup-search" [value]="query()" (input)="onType($any($event.target).value)" />
        <button type="submit" class="btn-primary min-h-[56px] min-w-[56px] px-5 text-lg" data-testid="lookup-go" aria-label="Search"><zp-icon name="search" [size]="24" /><span class="hidden sm:inline">Search</span></button>
      </form>

      @if (categories().length) {
        <nav class="flex flex-col gap-2" aria-label="Browse by type of item" data-testid="lookup-categories">
          <p class="text-base font-semibold text-ink/80">Or browse</p>
          <ul class="m-0 flex list-none flex-wrap gap-2 p-0">
            @for (c of categories(); track c.id) {
              <li>
                <button type="button" class="app-focus min-h-[56px] rounded-full border px-5 text-lg font-semibold" data-testid="lookup-category"
                        [class]="activeCategory() === c.id ? 'border-primary bg-primary text-on-primary' : 'border-ink/25 bg-panel text-ink hover:bg-ink/10'"
                        [attr.aria-pressed]="activeCategory() === c.id" (click)="browse(c)">{{ c.name }}</button>
              </li>
            }
          </ul>
        </nav>
      }

      @if (canManage() && !kiosk.active()) { <zp-price-checker-setup /> }
    </div>
  `
})
export class PriceLookupComponent {
  private readonly api = inject(PriceLookupApi);
  private readonly auth = inject(AuthService);
  private readonly branches = inject(BranchContextService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly device = inject(LookupDeviceService);
  protected readonly kiosk = inject(KioskService);

  protected readonly money = money;
  protected readonly quantity = quantity;

  protected readonly query = signal('');
  protected readonly phase = signal<Phase>('start');
  protected readonly item = signal<PriceLookupItemDto | null>(null);
  /** The staff panel of the item on show: only ever set for a person who holds the staff right, and only once the server has answered. */
  protected readonly staffView = signal<PriceLookupStaffDto | null>(null);
  /** One small line in the place of the staff panel when the staff route could not be had, so a staff screen never fails silently (the price card above it is not touched). */
  protected readonly staffNote = signal<string | null>(null);
  protected readonly results = signal<readonly PriceLookupItemDto[]>([]);
  protected readonly total = signal(0);
  protected readonly listTitle = signal('');
  protected readonly moreBusy = signal(false);
  /** "Bring the screens back" is open (a Price Checker that hides the other screens, after the title was held). */
  protected readonly restoreOpen = signal(false);
  protected readonly categories = signal<readonly PriceLookupCategoryDto[]>([]);
  protected readonly activeCategory = signal<string | null>(null);
  protected readonly detail = signal<string | null>(null);
  protected readonly problem = signal<Problem | null>(null);
  private readonly branchesRead = signal(false);

  protected readonly branchId = computed(() => this.branches.activeId());
  /** The device has been told its branches and none is usable: there is nothing to look anything up at. */
  protected readonly noBranch = computed(() => this.branchesRead() && !this.branchId());

  /** The staff view is a right the person holds; what it SHOWS is only what the server sent from the staff route (`staffView`), and only once the price card is already up. */
  protected readonly staffRight = computed(() => this.auth.hasPermission(SCREEN_PERMISSIONS.PRICE_LOOKUP_STAFF));
  /** On a look-up-only device the staff view has an ordinary Sign out; the customer view hides it behind a long press on the title (and a Tab-reachable button). */
  protected readonly signOutButton = computed(() => this.device.lookupOnly() && this.staffRight());
  protected readonly signOutByHold = computed(() => this.device.lookupOnly() && !this.staffRight());
  /** The person may set the Price Checker up: the small set-up panel is for them. The server refuses anybody else. */
  protected readonly canManage = computed(() => this.auth.hasPermission(SCREEN_PERMISSIONS.PRICE_LOOKUP_MANAGE));

  private seq = 0;
  private again: (() => void) | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private idleMs = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private typeTimer: ReturnType<typeof setTimeout> | null = null;
  private holdTimer: ReturnType<typeof setTimeout> | null = null;
  private burst = '';
  private lastKey = 0;
  private page = 1;
  private last: { readonly q: string | null; readonly categoryId: string | null; readonly title: string } | null = null;
  private categoriesFailed = false;

  constructor() {
    void this.branches.load().then(() => this.branchesRead.set(true));
    // A different branch is a different shelf: start clean and read its categories.
    effect(() => {
      const branch = this.branchId();
      untracked(() => {
        this.reset();
        this.categories.set([]);
        if (branch) void this.loadCategories(branch);
      });
    });
    // A shopper's device asks whether the company hides the other screens (and goes on asking while there is no connection); anybody else's look-up is never touched by it.
    this.kiosk.begin();
    this.destroyRef.onDestroy(() => { this.clearTimers(); this.kiosk.end(); });
  }

  // ---- What the person does -------------------------------------------------------------------

  /** Typing in the box: the matches appear a moment after the last key, with no button to press. */
  protected onType(value: string): void {
    this.query.set(value);
    this.clearTimer('type');
    const text = value.trim();
    if (text.length === 0) { this.reset(); return; }
    if (text.length < 2) return;
    this.typeTimer = setTimeout(() => void this.search(text, null, `Results for "${text}"`), TYPE_PAUSE_MS);
  }

  /** Enter in the box, or the Search button. A barcode's worth of digits is looked up as a code first (a scan that landed in the box). */
  protected submit(): void {
    this.clearTimer('type');
    const text = this.query().trim();
    if (!text) return;
    if (BARCODE_IN_BOX.test(text)) void this.scan(text, true);
    else void this.search(text, null, `Results for "${text}"`);
  }

  protected browse(category: PriceLookupCategoryDto): void {
    this.query.set('');
    void this.search(null, category.id, category.name);
  }

  protected open(row: PriceLookupItemDto): void {
    void this.openItem(row.id);
  }

  protected backToList(): void {
    this.item.set(null);
    this.clearStaff();
    this.phase.set('list');
    this.armIdle(IDLE_ANSWER_MS);
  }

  protected tryAgain(): void {
    this.clearTimer('retry');
    this.again?.();
  }

  protected async loadMore(): Promise<void> {
    const last = this.last;
    const branch = this.branchId();
    if (!last || !branch || this.moreBusy()) return;
    const mine = this.seq;
    this.moreBusy.set(true);
    try {
      const next = await firstValueFrom(this.api.search({ q: last.q, categoryId: last.categoryId, page: this.page + 1, pageSize: PAGE_SIZE }, branch));
      if (mine !== this.seq) return;
      this.page += 1;
      this.results.update((r) => [...r, ...next.items]);
      this.total.set(next.total);
      this.armIdle(IDLE_ANSWER_MS);
    } catch (err) {
      if (mine === this.seq) this.fail(err, () => void this.loadMore());
    } finally {
      this.moreBusy.set(false);
    }
  }

  /** Back to the start: the prompt, an empty box, nothing of the last item. */
  protected reset(): void {
    this.seq++;
    this.clearTimers();
    this.again = null;
    this.item.set(null);
    this.clearStaff();
    this.results.set([]);
    this.total.set(0);
    this.detail.set(null);
    this.problem.set(null);
    this.activeCategory.set(null);
    this.moreBusy.set(false);
    this.last = null;
    this.page = 1;
    this.query.set('');
    this.phase.set('start');
    const branch = this.branchId();
    if (branch && this.categoriesFailed) void this.loadCategories(branch);
  }

  protected signOut(): void {
    this.clearTimers();
    void this.auth.logout();
  }

  /**
   * Press and hold the title: signs a look-up-only customer device out after two seconds, or, on one whose company hides the other screens, opens "Bring the screens back" (there is no sign-out there: the
   * device is released by a person's details, not by a shopper's finger). Does nothing anywhere else.
   */
  protected holdStart(): void {
    if (!this.signOutByHold()) return;
    this.holdEnd();
    this.holdTimer = setTimeout(() => {
      this.holdTimer = null;
      if (this.kiosk.active()) this.restoreOpen.set(true); else this.signOut();
    }, HOLD_SIGN_OUT_MS);
  }

  protected holdEnd(): void {
    this.clearTimer('hold');
  }

  // ---- The scanner, and the shopper walking away ----------------------------------------------

  /**
   * A keyboard-style scanner types the code a few milliseconds a character and ends with Enter. Anywhere on the page except inside a box, a quick burst of at least three characters followed by Enter is a scan.
   * Typing inside the search box is the person's own and is left alone. A dialog (the tour) has the keys while it is open.
   */
  @HostListener('document:keydown', ['$event'])
  protected onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    if (target?.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return;
    if (document.querySelector('[aria-modal="true"]')) return;

    const now = Date.now();
    if (e.key === 'Enter') {
      const code = this.burst;
      this.burst = '';
      if (code.length >= SCAN_MIN_LENGTH && now - this.lastKey <= SCAN_GAP_MS) { e.preventDefault(); void this.scan(code, false); }
      return;
    }
    if (e.key === 'Escape') { this.reset(); return; }
    if (e.key.length !== 1) return;
    if (now - this.lastKey > SCAN_GAP_MS) this.burst = '';
    this.burst += e.key;
    this.lastKey = now;
  }

  /** Any touch, key or scroll keeps the answer on screen a little longer. */
  @HostListener('document:pointerdown')
  @HostListener('document:touchstart')
  @HostListener('document:wheel')
  protected touched(): void {
    if (this.idleMs > 0) this.armIdle(this.idleMs);
  }

  // ---- Asking the server ----------------------------------------------------------------------

  private async scan(code: string, thenSearch: boolean): Promise<void> {
    const branch = this.branchId();
    if (!branch) return;
    const mine = this.begin(() => void this.scan(code, thenSearch));
    try {
      const found = await firstValueFrom(this.api.scan(code, branch));
      if (mine !== this.seq) return;
      this.query.set('');
      this.results.set([]);
      this.show(found);
    } catch (err) {
      if (mine !== this.seq) return;
      const failed = toApiError(err);
      // A typed number that is no code may still be part of a name or a part number.
      if (thenSearch && failed.status === 404) { await this.search(code, null, `Results for "${code}"`); return; }
      this.fail(err, () => void this.scan(code, thenSearch));
    }
  }

  private async search(q: string | null, categoryId: string | null, title: string): Promise<void> {
    const branch = this.branchId();
    if (!branch) return;
    const mine = this.begin(() => void this.search(q, categoryId, title));
    this.activeCategory.set(categoryId);
    try {
      const found = await firstValueFrom(this.api.search({ q, categoryId, page: 1, pageSize: PAGE_SIZE }, branch));
      if (mine !== this.seq) return;
      if (found.items.length === 0) { this.notFound(null); return; }
      this.last = { q, categoryId, title };
      this.page = 1;
      this.results.set(found.items);
      this.total.set(found.total);
      this.listTitle.set(title);
      this.item.set(null);
      this.phase.set('list');
      this.armIdle(IDLE_ANSWER_MS);
    } catch (err) {
      if (mine !== this.seq) return;
      this.fail(err, () => void this.search(q, categoryId, title));
    }
  }

  private async openItem(id: string): Promise<void> {
    const branch = this.branchId();
    if (!branch) return;
    const mine = this.begin(() => void this.openItem(id));
    try {
      const found = await firstValueFrom(this.api.item(id, branch));
      if (mine !== this.seq) return;
      this.show(found);
    } catch (err) {
      if (mine !== this.seq) return;
      this.fail(err, () => void this.openItem(id));
    }
  }

  private async loadCategories(branch: string): Promise<void> {
    try {
      const list = await firstValueFrom(this.api.categories(branch));
      if (branch !== this.branchId()) return;
      this.categories.set(list);
      this.categoriesFailed = false;
    } catch {
      // The browse buttons are a convenience: scanning and typing do not need them, and any connection problem is said by the call the person makes. They are asked for again when the screen next starts over.
      this.categoriesFailed = true;
    }
  }

  // ---- What the screen shows ------------------------------------------------------------------

  /** A new question: whatever was in flight is dropped, the timers stop, and "Looking it up..." shows. Returns this question's number, to throw away a late answer. */
  private begin(again: () => void): number {
    this.seq++;
    this.clearTimers();
    this.again = again;
    this.problem.set(null);
    this.detail.set(null);
    this.clearStaff();
    this.phase.set('loading');
    return this.seq;
  }

  private show(found: PriceLookupItemDto): void {
    this.item.set(found);
    this.phase.set('item');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
    this.armIdle(IDLE_ANSWER_MS);
    const branch = this.branchId();
    if (branch && this.staffRight()) void this.loadStaff(found.id, branch);
  }

  /** The staff panel, after the card is already up. A customer-view device never gets here; a refusal or a failure just leaves the card without it. */
  private async loadStaff(id: string, branch: string): Promise<void> {
    const mine = this.seq;
    try {
      const panel = await firstValueFrom(this.api.staff(id, branch));
      if (mine === this.seq && this.item()?.id === id) this.staffView.set(panel);
    } catch (err) {
      // The price card is the answer and it is already showing, untouched. The panel cannot be drawn, and a staff person is told so in one line, never left to wonder.
      if (mine !== this.seq || this.item()?.id !== id) return;
      const failed = toApiError(err);
      this.staffNote.set(failed.status === 403 || failed.code === 'not_entitled' ? STAFF_OFF_WORDS : STAFF_FAILED_WORDS);
    }
  }

  private clearStaff(): void {
    this.staffView.set(null);
    this.staffNote.set(null);
  }

  private notFound(detail: string | null): void {
    this.detail.set(detail);
    this.item.set(null);
    this.clearStaff();
    this.results.set([]);
    this.phase.set('notfound');
    this.armIdle(IDLE_NOT_FOUND_MS);
  }

  private fail(err: unknown, again: () => void): void {
    const failed = toApiError(err);
    if (failed.status === 404) { this.notFound(null); return; }
    if (failed.status === 400) { this.notFound(failed.message); return; }
    this.again = again;
    if (failed.status === 0) {
      this.problem.set({ words: 'No connection. Trying again...', detail: null, auto: true });
      this.retryTimer = setTimeout(() => { this.retryTimer = null; this.again?.(); }, RETRY_MS);
    } else {
      this.problem.set({ words: 'Something went wrong.', detail: failed.message, auto: false });
    }
    this.phase.set('error');
  }

  /** The shopper's device forgets the answer when nobody touches it; a staff device keeps it. */
  private armIdle(ms: number): void {
    this.clearTimer('idle');
    if (this.staffRight()) return;
    this.idleMs = ms;
    this.idleTimer = setTimeout(() => this.reset(), ms);
  }

  private clearTimer(which: 'idle' | 'retry' | 'type' | 'hold'): void {
    const timers = { idle: this.idleTimer, retry: this.retryTimer, type: this.typeTimer, hold: this.holdTimer };
    const timer = timers[which];
    if (timer) clearTimeout(timer);
    if (which === 'idle') { this.idleTimer = null; this.idleMs = 0; }
    else if (which === 'retry') this.retryTimer = null;
    else if (which === 'type') this.typeTimer = null;
    else this.holdTimer = null;
  }

  /** Every timer except a press on the title, which is the person's own and ends with their finger. */
  private clearTimers(): void {
    this.clearTimer('idle');
    this.clearTimer('retry');
    this.clearTimer('type');
  }

  // ---- Words ----------------------------------------------------------------------------------

  protected availability(a: PriceLookupAvailability): { readonly words: string; readonly icon: IconName; readonly badge: string } | null {
    return a === 'not_tracked' ? null : AVAILABILITY[a];
  }

  protected taxWords(t: PriceLookupTaxDto): string {
    const pct = `${this.percent(t.percent)}%`;
    return t.included ? `Includes ${pct} ${t.name}` : `${t.name} ${pct} is added at the till`;
  }

  protected percent(value: number): string {
    return String(Math.round(value * 1000) / 1000);
  }

  protected packWords(p: PriceLookupPackDto): string {
    return `${p.name} (${quantity(p.size)} in it)`;
  }

  /** The other ways it is sold: every pack except the one whose barcode was scanned (that one is shown first, above). */
  protected otherPacks(it: PriceLookupItemDto): readonly PriceLookupPackDto[] {
    const scanned = it.scannedPack;
    return scanned ? it.packs.filter((p) => !(p.name === scanned.name && p.size === scanned.size)) : it.packs;
  }

  protected amount(value: number, staff: PriceLookupStaffDto): string {
    const unit = staff.unit === 'each' ? 'units' : staff.unit;
    return unit ? `${quantity(value)} ${unit}` : quantity(value);
  }
}
