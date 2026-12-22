import { HttpClient, HttpHeaders } from '@angular/common/http';
import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, firstValueFrom, tap } from 'rxjs';
import {
  AccessMode, ApiEnvelope, AuthSessionDto, BrandingDto, OnboardingProgressDto, PasswordLoginRequest, PinLoginRequest
} from '../models/api.model';
import { FeatureCode } from '../models/rbac.model';
import { toApiError, unwrap } from './api.util';
import { SessionScope } from './session-scope.service';

export const CSRF_HEADERS = { 'X-Requested-With': 'ZestPoint' } as const;

/** Who a session belongs to: the company and the person. Two people of one company, and one person of two companies, are different. */
const identityOf = (session: AuthSessionDto): string => `${session.tenant.id}:${session.membership?.id ?? ''}`;

/**
 * Session, RBAC and entitlement state held in signals.
 *
 *  - The ACCESS token lives only in memory (never web storage), so a script injected into the page cannot read it.
 *  - The REFRESH token is an httpOnly cookie the browser sends to /api/v1/auth only; a reload calls restore() to trade it
 *    for a fresh access token.
 *  - Permissions and entitlements are a UX snapshot taken at sign-in/refresh. The API re-validates every request from
 *    live state, so a stale snapshot can only mislead the UI, never grant access.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly scope = inject(SessionScope);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly _session = signal<AuthSessionDto | null>(null);
  private readonly _token = signal<string | null>(null);
  private readonly _restored = signal(false);
  private restorePromise: Promise<void> | null = null;
  private refreshPromise: Promise<boolean> | null = null;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  /** The screen a person was on when their session ended on its own, and who that person was (FND-201). Held here, never in the sign-in address. */
  private resume: { readonly identity: string; readonly url: string } | null = null;
  /** Who the last session belonged to, kept after it ended on its own so that the request that finds it gone (the next one after a failed renewal on the timer) still knows whose screen it was. */
  private endedIdentity: string | null = null;

  readonly session = this._session.asReadonly();
  readonly restored = this._restored.asReadonly();
  readonly isAuthenticated = computed(() => this._session() !== null);
  readonly token = this._token.asReadonly();
  readonly tenant = computed(() => this._session()?.tenant ?? null);
  readonly tenantId = computed(() => this._session()?.tenant.id ?? null);
  readonly membership = computed(() => this._session()?.membership ?? null);
  readonly branding = computed(() => this._session()?.branding ?? null);
  readonly onboarding = computed(() => this._session()?.onboarding ?? null);
  readonly subscription = computed(() => this._session()?.subscription ?? null);

  /** True while the whole workspace is locked except subscription and payment. */
  readonly locked = computed(() => this._session()?.subscription?.locked ?? false);
  private readonly permissionSet = computed(() => new Set(this._session()?.permissions ?? []));

  // ---- Sign-in / sign-out --------------------------------------------------------------------

  loginWithPassword(request: PasswordLoginRequest): Observable<AuthSessionDto> {
    return this.http.post<ApiEnvelope<AuthSessionDto>>('/api/v1/auth/login', request).pipe(unwrap(), tap((s) => this.adopt(s)));
  }

  loginWithPin(request: PinLoginRequest): Observable<AuthSessionDto> {
    return this.http.post<ApiEnvelope<AuthSessionDto>>('/api/v1/auth/pin-login', request).pipe(unwrap(), tap((s) => this.adopt(s)));
  }

  /**
   * The person this tab is signed in as (`<company>:<person>`), or, when the session has just ended on its own (a renewal that failed on its timer), the person it was.
   * Null when nobody is signed in and the last session was ended on purpose, or there never was one.
   */
  sessionOwner(): string | null {
    const session = this._session();
    return session ? identityOf(session) : this.endedIdentity;
  }

  /**
   * A request was refused and the session could not be renewed: remember the screen the person was on, for that person only. The sign-in page then takes the same person
   * back to it, and anyone else starts at the beginning. It is kept in memory and not put in the sign-in address, which the next person would be shown (FND-201).
   */
  rememberScreen(identity: string, url: string): void {
    this.resume = { identity, url };
  }

  /** The screen to go back to after `session` signed in: the one kept for this same person, once. Whoever else signs in gets nothing, and the kept screen is dropped. */
  screenToResume(session: AuthSessionDto): string | null {
    const kept = this.resume;
    this.resume = null;
    return kept && kept.identity === identityOf(session) ? kept.url : null;
  }

  /** Called after registration, which signs the new owner in. */
  adopt(session: AuthSessionDto): void {
    // Every store lets go of the last person's data BEFORE this session becomes visible; the same person (a token renewal) changes nothing.
    this.scope.switchTo(identityOf(session));
    this._session.set(session);
    this._token.set(session.accessToken);
    this.endedIdentity = null;
    this.scheduleRefresh(session.accessTokenExpiresAtUtc);
  }

  async logout(navigate = true): Promise<void> {
    try {
      await firstValueFrom(this.http.post('/api/v1/auth/logout', null, { headers: new HttpHeaders(CSRF_HEADERS) }));
    } catch {
      /* the local session is cleared regardless */
    }
    this.clear();
    this.resume = null;   // a person who signs out on purpose is not taken back to where an earlier session of theirs ended
    this.endedIdentity = null;
    if (navigate) await this.router.navigate(['/login']);
  }

  /** Drops local state without calling the server (the server already considers the session dead). */
  clear(): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    const ending = this._session();
    if (ending) this.endedIdentity = identityOf(ending);
    this.scope.switchTo(null);
    this._session.set(null);
    this._token.set(null);
  }

  // ---- Restore / refresh ---------------------------------------------------------------------

  /** Resolves once the first restore attempt (cookie -> access token) has finished. Guards await this. */
  ready(): Promise<void> {
    return (this.restorePromise ??= this.restore());
  }

  private async restore(): Promise<void> {
    try {
      // While the public pages are prerendered at build time there is no browser, no cookie and nobody signed in: nothing is asked of the server.
      if (this.browser) await this.refresh();
    } finally {
      this._restored.set(true);
    }
  }

  /** Trades the refresh cookie for a new access token. Concurrent callers share one request. */
  refresh(): Promise<boolean> {
    return (this.refreshPromise ??= (async () => {
      try {
        const session = await firstValueFrom(
          this.http
            .post<ApiEnvelope<AuthSessionDto>>('/api/v1/auth/refresh', null, { headers: new HttpHeaders(CSRF_HEADERS) })
            .pipe(unwrap())
        );
        // The cookie is shared by every tab of the browser: if another person signed in in another tab, this renewal is THEIR session. This tab was
        // open for someone else and shows that person's data, so it is not handed over: it ends here (FND-193, owner's decision 2026-11-24).
        const current = this._session();
        if (current && identityOf(session) !== identityOf(current)) {
          this.clear();   // not `logout`: that would end the other person's session on the server too
          void this.router.navigate(['/login']);
          return false;
        }
        this.adopt(session);
        return true;
      } catch (err) {
        // No connection is not a sign-out: keep the signed-in session so the POS keeps working offline, and try again shortly.
        if (toApiError(err).status === 0 && this._session()) {
          if (this.refreshTimer) clearTimeout(this.refreshTimer);
          this.refreshTimer = setTimeout(() => void this.refresh(), 30_000);
          return false;
        }
        this.clear();
        return false;
      } finally {
        this.refreshPromise = null;
      }
    })());
  }

  /** Re-reads permissions, entitlements, branding and onboarding without touching the tokens. */
  async reload(): Promise<void> {
    const fresh = await firstValueFrom(this.http.get<ApiEnvelope<AuthSessionDto>>('/api/v1/auth/me').pipe(unwrap()));
    const current = this._session();
    if (current) this._session.set({ ...fresh, accessToken: current.accessToken, accessTokenExpiresAtUtc: current.accessTokenExpiresAtUtc });
  }

  patchBranding(branding: BrandingDto): void {
    const s = this._session();
    if (s) this._session.set({ ...s, branding });
  }

  patchOnboarding(onboarding: OnboardingProgressDto): void {
    const s = this._session();
    if (s) this._session.set({ ...s, onboarding });
  }

  private scheduleRefresh(expiresAtUtc: string): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    const expires = Date.parse(expiresAtUtc);
    if (Number.isNaN(expires)) return;
    const delay = Math.max(15_000, expires - Date.now() - 60_000); // refresh a minute before expiry
    this.refreshTimer = setTimeout(() => void this.refresh(), Math.min(delay, 2 ** 31 - 1));
  }

  // ---- Authorisation snapshot (UX only) -------------------------------------------------------

  hasPermission(code: string): boolean {
    return this.permissionSet().has(code);
  }

  hasAnyPermission(codes: readonly string[]): boolean {
    return codes.some((c) => this.hasPermission(c));
  }

  accessModeFor(feature: FeatureCode): AccessMode {
    return this._session()?.entitlements[feature] ?? 'locked';
  }

  static messageFor(err: unknown): string {
    return toApiError(err).message;
  }
}
