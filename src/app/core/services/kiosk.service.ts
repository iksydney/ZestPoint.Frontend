import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, computed, effect, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { PriceCheckerCredentials, PriceCheckerKioskDto, PriceCheckerSetupRequest } from '../models/price-lookup.model';
import { SCREEN_PERMISSIONS } from '../models/rbac.model';
import { toApiError } from './api.util';
import { AuthService } from './auth.service';
import { OnboardingService } from './domain.services';
import { LOOKUP_ROUTE, LookupDeviceService } from './lookup-device.service';
import { PriceLookupApi } from './price-lookup.service';
import { SessionScope } from './session-scope.service';

/** Where the device remembers that it is a Price Checker that hides the other screens. The company's address and `hide: true`: nothing secret and nothing about a person. */
const DEVICE_FLAG_KEY = 'zp.kiosk';
/** A read that failed for want of a connection is asked again this often, while the look-up is open. */
const RETRY_MS = 5_000;
/** The addresses a signed-in Price Checker device may be at besides the look-up: the pages that tell it why it cannot open the look-up, which it must reach to say so. */
const ALLOWED_OFF_LOOKUP = /^\/(upgrade|forbidden|restricted)(?:[/?#]|$)/;

/** What the device remembers. The company's address is what the Price Checker sign-in uses (the venue is not typed on a shelf). */
interface DeviceFlag { readonly slug: string; readonly hide: true }

const readFlag = (): DeviceFlag | null => {
  try {
    if (typeof localStorage === 'undefined') return null;
    const parsed = JSON.parse(localStorage.getItem(DEVICE_FLAG_KEY) ?? 'null') as Partial<DeviceFlag> | null;
    return parsed && parsed.hide === true && typeof parsed.slug === 'string' && parsed.slug ? { slug: parsed.slug, hide: true } : null;
  } catch {
    return null;   // storage blocked or the entry is not ours: the device simply has no flag, and the server's answer decides (a Price Checker that is not hidden is the safe side)
  }
};

/**
 * The Price Checker that hides the other screens (owner's decisions, 2026-12-25), in one place: whether this device is in that mode, what it remembers, how it goes full screen and how it is released.
 *
 * KIOSK MODE applies only when ALL of these hold: the signed-in person is a look-up-only account (LookupDeviceService) with no staff right (the customer view), AND the company's setting says hide
 * (`GET price-lookup/kiosk`, read when the look-up opens) or, while the server cannot be reached or has not answered, the DEVICE FLAG says so. The staff view is never hidden. This is UX only (constitution
 * Article 2): the server refuses every other call to that sign-in anyway, and decides who may bring the screens back.
 *
 * THE DEVICE FLAG (`localStorage`, company address + `hide: true`) is set when a kiosk session starts and survives sign-out, a restart and `SessionScope`'s reset on purpose: it is what makes a SIGNED-OUT
 * device show only the Price Checker sign-in. It is cleared only by a successful restore, or when the server says the company no longer hides the screens. A signed-out flagged device is kept at `/login`
 * (staff code and PIN only), and a signed-in look-up-only one at the look-up.
 *
 * FULL SCREEN is the browser's Fullscreen API, which needs a touch: a big "Tap to start" screen asks for it, and when it is left (Esc) the same screen comes back. A browser that refuses is not argued with:
 * the look-up works without it.
 *
 * Released by `restore`: the server checks ONE pair typed now (staff code and PIN, or e-mail and password) of a person who holds `pricelookup.manage` and never signs them in; this device then clears its flag,
 * leaves full screen and signs ITSELF out. The typed secrets are passed through and kept nowhere.
 */
@Injectable({ providedIn: 'root' })
export class KioskService {
  private readonly auth = inject(AuthService);
  private readonly device = inject(LookupDeviceService);
  private readonly api = inject(PriceLookupApi);
  private readonly onboarding = inject(OnboardingService);
  private readonly scope = inject(SessionScope);
  private readonly router = inject(Router);
  private readonly doc = inject(DOCUMENT);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly flag = signal<DeviceFlag | null>(readFlag());
  /** What the server said for THIS sign-in: null until it has answered (or while it cannot be reached). Forgotten with the sign-in (SessionScope). */
  private readonly answer = signal<boolean | null>(null);
  private readonly fullScreenNow = signal(false);
  /** The browser refused full screen (or has none): the Price Checker goes on without it. */
  private readonly refused = signal(false);

  private reading = 0;
  private retry: ReturnType<typeof setTimeout> | null = null;
  /** True once THIS code put the page in full screen, so that only that is ever left again. */
  private weWentFull = false;
  /** Who brought the screens back, for the one line the normal sign-in shows next. Not a signal and not reset by SessionScope: the sign-out that follows a restore would empty it before it is read. */
  private restoredBy: string | null = null;

  /** The company's address the Price Checker sign-in uses, while the device holds the flag. */
  readonly deviceSlug = computed(() => this.flag()?.slug ?? null);
  /** The device remembers that it is a Price Checker that hides the other screens. */
  readonly flagged = computed(() => this.flag() !== null);
  /** A signed-in look-up-only account with no staff right: the one that can ever be hidden. */
  readonly customerDevice = computed(() => this.device.lookupOnly() && !this.auth.hasPermission(SCREEN_PERMISSIONS.PRICE_LOOKUP_STAFF));
  /** Kiosk mode: this sign-in is on a hidden Price Checker. */
  readonly active = computed(() => this.customerDevice() && (this.answer() ?? this.flagged()));
  /** Full screen is wanted: a kiosk session, or a flagged device at its sign-in. */
  readonly wantsFullScreen = computed(() => this.active() || (this.flagged() && !this.auth.isAuthenticated()));
  readonly isFullScreen = this.fullScreenNow.asReadonly();
  /** The "Tap to start" screen shows: full screen is wanted, the browser can do it, and the page is not in it. */
  readonly needsTap = computed(() => this.wantsFullScreen() && !this.fullScreenNow() && !this.refused() && this.canFullScreen());

  constructor() {
    // The flag belongs to the DEVICE, so it is deliberately not forgotten here; only what the server said for the last sign-in is.
    this.scope.register('KioskService', () => { this.answer.set(null); this.refused.set(false); });
    if (!this.browser) return;
    this.fullScreenNow.set(!!this.doc.fullscreenElement);
    this.doc.addEventListener('fullscreenchange', () => {
      this.fullScreenNow.set(!!this.doc.fullscreenElement);
      if (!this.doc.fullscreenElement) this.weWentFull = false;   // left by the person (Esc): nothing of ours left to end
    });
    // Full screen ends when nobody wants it (a manager signed in to look after the device): only what this code started is ended.
    effect(() => { if (!this.wantsFullScreen() && this.weWentFull) void this.leaveFullScreen(); });
    this.router.events.subscribe((e) => { if (e instanceof NavigationEnd) void this.confine(); });
  }

  // ---- Reading the company's choice ------------------------------------------------------------

  /**
   * Called when the look-up opens: asks the server whether the company hides the screens on a shopper's device, and goes on asking every few seconds while there is no connection. Only a customer-view
   * device asks (a staff view, and anybody with other screens, is never hidden). The answer sets the device flag when it is yes and clears it when it is no.
   */
  begin(): void {
    if (!this.browser || !this.customerDevice()) return;
    const mine = ++this.reading;
    void this.read(mine);
  }

  /** The look-up closed: no more asking. */
  end(): void {
    this.reading++;
    if (this.retry) { clearTimeout(this.retry); this.retry = null; }
  }

  private async read(mine: number): Promise<void> {
    const generation = this.scope.generation;
    let said: PriceCheckerKioskDto;
    try {
      said = await firstValueFrom(this.api.kiosk());
    } catch (err) {
      if (mine !== this.reading || !this.scope.isCurrent(generation)) return;
      const failed = toApiError(err);
      // No connection or a server fault: the device flag stands in for the answer, and the question is asked again. A refusal (the module is off, the right is gone) is not a thing to ask again about:
      // the flag stands, and the restore (which does not depend on the module) is how the device is freed.
      if (failed.status === 0 || failed.status >= 500) this.retry = setTimeout(() => { this.retry = null; if (mine === this.reading) void this.read(mine); }, RETRY_MS);
      else console.warn('Price Checker: the setting for hiding the other screens could not be read, so this device goes by what it remembers.', failed.message);
      return;
    }
    if (mine !== this.reading || !this.scope.isCurrent(generation)) return;
    this.answer.set(said.hideScreens);
    if (said.hideScreens) this.remember(); else this.forget();
  }

  private remember(): void {
    const slug = this.auth.tenant()?.slug;
    if (!slug) return;
    try { localStorage.setItem(DEVICE_FLAG_KEY, JSON.stringify({ slug, hide: true })); } catch { console.warn('Price Checker: this browser would not let the device remember it is a Price Checker.'); }
    this.flag.set({ slug, hide: true });
  }

  private forget(): void {
    try { localStorage.removeItem(DEVICE_FLAG_KEY); } catch { /* storage is blocked: there was nothing stored to remove */ }
    this.flag.set(null);
  }

  // ---- Full screen ---------------------------------------------------------------------------

  private canFullScreen(): boolean {
    return this.browser && !!this.doc.fullscreenEnabled && typeof this.doc.documentElement.requestFullscreen === 'function';
  }

  /** The touch that goes full screen (the browser only allows it from one). A refusal is remembered and the Price Checker goes on without it. */
  async enterFullScreen(): Promise<void> {
    if (!this.canFullScreen()) { this.refused.set(true); return; }
    try {
      await this.doc.documentElement.requestFullscreen();
      this.weWentFull = true;
    } catch (err) {
      this.refused.set(true);
      console.warn('Price Checker: the browser did not allow full screen, so the look-up carries on in the window.', err);
    }
  }

  private async leaveFullScreen(): Promise<void> {
    this.weWentFull = false;
    if (!this.doc.fullscreenElement) return;
    try { await this.doc.exitFullscreen(); } catch (err) { console.warn('Price Checker: full screen could not be left by itself; the Esc key leaves it.', err); }
  }

  // ---- Bringing the screens back ---------------------------------------------------------------

  /**
   * Asks the server to check one pair of details, and when they are good: forgets the flag, leaves full screen and signs this device out (the server never signs the person in), which lands on the normal
   * sign-in. A wrong pair, a lock or a refusal comes back as the server's one plain line and the device stays hidden. What was typed is not kept here.
   */
  async restore(branchId: string, authorizer: PriceCheckerCredentials): Promise<void> {
    const done = await firstValueFrom(this.api.restore(branchId, authorizer));
    this.restoredBy = done.restoredBy;
    this.forget();
    this.answer.set(null);
    await this.leaveFullScreen();
    await this.auth.logout();
  }

  /** The line the normal sign-in shows once after the screens were brought back, or null. */
  takeRestoredNote(): string | null {
    const who = this.restoredBy;
    this.restoredBy = null;
    return who ? `The other screens are back on this device (brought back by ${who}). Sign in to carry on.` : null;
  }

  // ---- The set-up --------------------------------------------------------------------------------

  /** Saves the set-up (who the Price Checker is for, and whether a shopper's device hides the screens), then reads the progress of the set-up again so the wizard and the dashboard show the step as done. */
  async saveSetup(request: PriceCheckerSetupRequest): Promise<PriceCheckerKioskDto> {
    const saved = await firstValueFrom(this.api.saveSetup(request));
    try {
      this.auth.patchOnboarding(await firstValueFrom(this.onboarding.get()));
    } catch (err) {
      console.error('Price Checker: the set-up was saved, but the progress of set-up could not be read again; the list keeps what it showed.', err);
    }
    return saved;
  }

  // ---- Keeping a hidden device where it belongs --------------------------------------------------

  /**
   * A device that holds the flag may reach only two places: its sign-in while nobody is signed in, and the look-up while a Price Checker is (a manager who signs in at that sign-in is an ordinary account and is
   * let be). Everything else, a public page, registration, another sign-in, a typed address, is sent there. Only the address is judged: the server refuses what such a sign-in may not do anyway.
   */
  private async confine(): Promise<void> {
    if (!this.flagged()) return;
    await this.auth.ready();
    if (!this.flagged()) return;
    const path = this.router.url.split('?')[0]!.split('#')[0]!;   // read after the wait: the page may have moved on
    if (!this.auth.isAuthenticated()) {
      if (path !== '/login' && !path.startsWith('/app') && !path.startsWith('/onboarding')) await this.router.navigate(['/login']);
      return;
    }
    if (!this.device.lookupOnly() || path.startsWith('/app') || path === '/login' || ALLOWED_OFF_LOOKUP.test(path)) return;
    await this.router.navigateByUrl(LOOKUP_ROUTE);
  }
}
