import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, firstValueFrom, map, tap } from 'rxjs';
import {
  AccessCatalogDto, AccessGrantResultDto, AccessTreeDto, BulkAccessRequest, BulkAccessResultDto, ExpiringGrantDto, SetAccessRuleRequest
} from '../models/access.model';
import { ApiEnvelope } from '../models/api.model';
import type { PlatformEmailCodeSentDto, PlatformSecondFactorKind, PlatformSignInAnswer, PlatformSignInStepDto } from '../models/platform-security.model';
import {
  BillingEventDto, EntitlementStateDto, FeatureModuleDto, ItemDefault, LedgerEntryDto, ModeName, NotificationDto, NotificationSummaryDto, PagedResult, PlanDto, PlatformOverviewDto,
  PlatformSessionDto, PlatformTenantDetailDto, PlatformTenantListItemDto, SavePlanRequest, SubscriptionDto, SubscriptionStatus
} from '../models/subscription.model';
import { Said, toApiError, unwrap, unwrapWithMessage } from './api.util';
import { CSRF_HEADERS } from './auth.service';

const q = (filter: object): HttpParams => {
  let params = new HttpParams();
  for (const [k, v] of Object.entries(filter)) if (v !== undefined && v !== null && v !== '') params = params.set(k, String(v));
  return params;
};

@Injectable({ providedIn: 'root' })
export class SubscriptionApi {
  private readonly http = inject(HttpClient);

  get(): Observable<SubscriptionDto> {
    return this.http.get<ApiEnvelope<SubscriptionDto>>('/api/v1/subscriptions').pipe(unwrap());
  }

  state(): Observable<EntitlementStateDto> {
    return this.http.get<ApiEnvelope<EntitlementStateDto>>('/api/v1/entitlements').pipe(unwrap());
  }

  plans(): Observable<PlanDto[]> {
    return this.http.get<ApiEnvelope<PlanDto[]>>('/api/v1/subscriptions/plans').pipe(unwrap());
  }

  modules(): Observable<FeatureModuleDto[]> {
    return this.http.get<ApiEnvelope<FeatureModuleDto[]>>('/api/v1/subscriptions/modules').pipe(unwrap());
  }

  billing(page = 1, pageSize = 25): Observable<PagedResult<BillingEventDto>> {
    return this.http.get<ApiEnvelope<PagedResult<BillingEventDto>>>('/api/v1/subscriptions/billing', { params: q({ page, pageSize }) }).pipe(unwrap());
  }

  ledger(page = 1, pageSize = 25): Observable<PagedResult<LedgerEntryDto>> {
    return this.http.get<ApiEnvelope<PagedResult<LedgerEntryDto>>>('/api/v1/subscriptions/ledger', { params: q({ page, pageSize }) }).pipe(unwrap());
  }

  changePlan(planCode: string): Observable<SubscriptionDto> {
    return this.http.post<ApiEnvelope<SubscriptionDto>>('/api/v1/subscriptions/change-plan', { planCode, idempotencyKey: `plan-${crypto.randomUUID()}` }).pipe(unwrap());
  }

  cancel(): Observable<SubscriptionDto> {
    return this.http.post<ApiEnvelope<SubscriptionDto>>('/api/v1/subscriptions/cancel', null).pipe(unwrap());
  }

  resume(): Observable<SubscriptionDto> {
    return this.http.post<ApiEnvelope<SubscriptionDto>>('/api/v1/subscriptions/resume', null).pipe(unwrap());
  }

  setPaymentMethod(token: string): Observable<SubscriptionDto> {
    return this.http.put<ApiEnvelope<SubscriptionDto>>('/api/v1/subscriptions/payment-method', { token }).pipe(unwrap());
  }

  payNow(): Observable<SubscriptionDto> {
    return this.http.post<ApiEnvelope<SubscriptionDto>>('/api/v1/subscriptions/pay', { idempotencyKey: `pay-${crypto.randomUUID()}` }).pipe(unwrap());
  }

  notifications(unreadOnly = false): Observable<NotificationDto[]> {
    return this.http.get<ApiEnvelope<NotificationDto[]>>('/api/v1/notifications', { params: q({ unreadOnly }) }).pipe(unwrap());
  }

  noticeSummary(): Observable<NotificationSummaryDto> {
    return this.http.get<ApiEnvelope<NotificationSummaryDto>>('/api/v1/notifications/summary').pipe(unwrap());
  }

  markRead(id: string): Observable<boolean> {
    return this.http.post<ApiEnvelope<boolean>>(`/api/v1/notifications/${id}/read`, null).pipe(unwrap());
  }

  markAllRead(): Observable<boolean> {
    return this.http.post<ApiEnvelope<boolean>>('/api/v1/notifications/read-all', null).pipe(unwrap());
  }
}

/** Tells the other tabs of this browser that the operator signed out, so none of them keeps working on a session that has just been ended. */
const SIGN_OUT_CHANNEL = 'zp-platform-signout';

/**
 * The platform operator's session. Separate from a company's sign-in: its own token which the interceptor attaches to /api/v1/platform
 * calls and to nothing else.
 *
 *  - The ACCESS token lives only in memory (never web storage).
 *  - The REFRESH token is an httpOnly cookie (`zp_prt`) the browser sends to /api/v1/platform/auth only, so a reload, a new tab or a
 *    browser restart calls restore() to trade it for a fresh access token, and the operator is not asked to sign in again.
 *  - Permissions are a UX snapshot taken at sign-in and at each refresh. The API checks every request from live state.
 */
@Injectable({ providedIn: 'root' })
export class PlatformAuthService {
  private readonly http = inject(HttpClient);
  private readonly _session = signal<PlatformSessionDto | null>(null);
  private restorePromise: Promise<void> | null = null;
  private refreshPromise: Promise<boolean> | null = null;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private channel: BroadcastChannel | null = null;

  readonly session = this._session.asReadonly();
  readonly isSignedIn = computed(() => this._session() !== null);
  readonly token = computed(() => this._session()?.accessToken ?? null);
  readonly permissions = computed(() => new Set(this._session()?.permissions ?? []));

  /**
   * The server's own words when it refused to restore a sign-in because of the ADDRESS the browser comes from (HTTP 403 `address_not_allowed`; the host keeps a list of addresses the console may be
   * used from). It is not a sign-out and not an expired session: the cookie is still good from a listed address, so the sign-in screen says this and nothing else. Null when there is nothing to say.
   */
  readonly addressRefusal = signal<string | null>(null);

  constructor() {
    try {
      this.channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(SIGN_OUT_CHANNEL);
      // Another tab signed out: drop this tab's token too (the server already ended the session) and go to the sign-in.
      if (this.channel) this.channel.onmessage = () => { this.clear(); this.onRemoteSignOut?.(); };
    } catch {
      this.channel = null; // cross-tab sign-out is a convenience; the cookie is already gone, so a reload signs out regardless
    }
  }

  /** Set by the shell so a sign-out in another tab also moves this tab to the sign-in screen. */
  onRemoteSignOut: (() => void) | null = null;

  can(permission: string): boolean {
    return this.permissions().has(permission);
  }

  /**
   * The first step of the sign-in: e-mail and password. The answer is either the finished session (adopted here, as it always was) or the step to take next, with the one-use ticket that the next
   * call carries in its body. The steps after this one are the methods below; each answers the same way.
   */
  login(email: string, password: string): Observable<PlatformSignInAnswer> {
    return this.step('login', { email, password });
  }

  /** The step "change_password": the operator's own new password (at least 12 characters). */
  changePassword(ticket: string, newPassword: string): Observable<PlatformSignInAnswer> {
    return this.step('change-password', { ticket, newPassword });
  }

  /** The step "enrol_factor", part one: a new authenticator secret (and the address for the QR picture) for this sign-in. */
  beginTotp(ticket: string): Observable<PlatformSignInAnswer> {
    return this.step('enrol/totp/begin', { ticket });
  }

  /** The step "enrol_factor", part two: the first code the app shows proves it is set up; the answer shows the recovery codes once. */
  confirmTotp(ticket: string, code: string, label: string): Observable<PlatformSignInAnswer> {
    return this.step('enrol/totp/confirm', { ticket, code, label });
  }

  /** The step "recovery_codes": the operator says the codes are kept, and the sign-in finishes. */
  acknowledgeRecoveryCodes(ticket: string): Observable<PlatformSignInAnswer> {
    return this.step('enrol/acknowledge', { ticket });
  }

  /** The step "second_factor": the six digits of the authenticator app, one recovery code, or the six digits sent to the operator's e-mail address. */
  verifySecondFactor(ticket: string, kind: PlatformSecondFactorKind, code: string): Observable<PlatformSignInAnswer> {
    return this.step('second-factor/verify', { ticket, kind, code });
  }

  /**
   * The step "enrolment_code": the one-time code an administrator gave the person after resetting their second step (eight characters; the server accepts it in lower case and with dashes or
   * spaces too). The answer is the next step, `enrol_factor`.
   */
  submitEnrolmentCode(ticket: string, code: string): Observable<PlatformSignInAnswer> {
    return this.step('enrolment-code', { ticket, code });
  }

  /**
   * The step "second_factor", for the e-mailed code: asks the server to send one. The ticket is NOT used up by this call (the code is checked by `verifySecondFactor` with kind `email`). The answer
   * says where it went (the address hidden), when it stops working and from when another may be asked for.
   */
  beginEmailCode(ticket: string): Observable<Said<PlatformEmailCodeSentDto>> {
    return this.http.post<ApiEnvelope<PlatformEmailCodeSentDto>>('/api/v1/platform/auth/second-factor/begin', { ticket, kind: 'email' }).pipe(unwrapWithMessage());
  }

  /** "Forgot your password?": asks for a link to be sent. The server answers the same, in the same words, whether or not the address belongs to an operator; the answer's sentence is returned as it is. */
  forgot(email: string): Observable<string | null> {
    return this.http.post<ApiEnvelope<unknown>>('/api/v1/platform/auth/forgot', { email }).pipe(unwrapWithMessage(), map((said) => said.message));
  }

  /**
   * Chooses the new password with the one-use token of the e-mailed link. It does NOT sign anyone in: the person signs in with the new password, and the sign-in asks for the second step as always.
   * A password the server refuses (400, with the reason) leaves the link good; a link that has expired or was used (401) does not.
   */
  reset(token: string, newPassword: string): Observable<void> {
    return this.http.post<ApiEnvelope<unknown>>('/api/v1/platform/auth/reset', { token, newPassword }).pipe(unwrap(), map(() => undefined));
  }

  /** Every step of the sign-in answers with `{ step, ... }`: the last one carries the session itself (and sets the refresh cookie), the others the next ticket. */
  private step(route: string, body: object): Observable<PlatformSignInAnswer> {
    return this.http.post<ApiEnvelope<PlatformSignInStepDto | (PlatformSessionDto & { step: 'signed_in' })>>(`/api/v1/platform/auth/${route}`, body).pipe(
      unwrap(),
      map((result): PlatformSignInAnswer => {
        if (result.step === 'signed_in') {
          const { step: _done, ...session } = result;
          return { kind: 'signed_in', session };
        }
        return { kind: 'step', next: result };
      }),
      tap((answer) => { if (answer.kind === 'signed_in') this.adopt(answer.session); })
    );
  }

  /**
   * A change the operator made to their own credentials (a new password, a second step added or removed, new recovery codes) ended every access token made before it, and the answer carries a fresh
   * one for this same sign-in: keep working with that, and it is renewed from the cookie as always.
   */
  adoptToken(accessToken: string, accessTokenExpiresAtUtc: string): void {
    const now = this._session();
    if (!now) return;
    this._session.set({ ...now, accessToken, accessTokenExpiresAtUtc });
    this.scheduleRefresh(accessTokenExpiresAtUtc);
  }

  /** Ends this operator's sign-in on this browser: the server revokes the session and removes the cookie, and every open tab is signed out. */
  async logout(): Promise<void> {
    const token = this.token();
    try {
      await firstValueFrom(this.http.post('/api/v1/platform/auth/logout', null, {
        headers: new HttpHeaders(token ? { ...CSRF_HEADERS, Authorization: `Bearer ${token}` } : { ...CSRF_HEADERS })
      }));
    } catch {
      /* the local session is cleared regardless; an unreachable server cannot be asked to forget it */
    }
    this.clear();
    try { this.channel?.postMessage('signed-out'); } catch { /* ignore */ }
  }

  /** Drops local state without calling the server (the server already considers the session dead). */
  clear(): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this._session.set(null);
  }

  private adopt(session: PlatformSessionDto): void {
    this.addressRefusal.set(null);
    this._session.set(session);
    this.scheduleRefresh(session.accessTokenExpiresAtUtc);
  }

  /** Resolves once the first restore attempt (cookie -> access token) has finished. The platform guards await this. */
  ready(): Promise<void> {
    return (this.restorePromise ??= this.restore());
  }

  private async restore(): Promise<void> {
    await this.refresh();
  }

  /** Trades the refresh cookie for a new access token. Concurrent callers share one request. */
  refresh(): Promise<boolean> {
    return (this.refreshPromise ??= (async () => {
      try {
        const session = await firstValueFrom(
          this.http.post<ApiEnvelope<PlatformSessionDto>>('/api/v1/platform/auth/refresh', null, { headers: new HttpHeaders(CSRF_HEADERS) }).pipe(unwrap())
        );
        this.adopt(session);
        return true;
      } catch (err) {
        const e = toApiError(err);
        // No connection is not a sign-out: keep what we have and try again shortly.
        if (e.status === 0 && this._session()) {
          if (this.refreshTimer) clearTimeout(this.refreshTimer);
          this.refreshTimer = setTimeout(() => void this.refresh(), 30_000);
          return false;
        }
        // The address the browser comes from is not on the host's list. The server ends nothing (the cookie is still good from a listed address), so neither does this: it only keeps the server's
        // words for the sign-in screen, and it does not try again by itself (a refusal that repeats every minute would be a loop).
        if (e.status === 403 && e.code === 'address_not_allowed') {
          this.addressRefusal.set(e.message);
          return false;
        }
        this.clear();
        return false;
      } finally {
        this.refreshPromise = null;
      }
    })());
  }

  private scheduleRefresh(expiresAtUtc: string): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    const expires = Date.parse(expiresAtUtc);
    if (Number.isNaN(expires)) return;
    const delay = Math.max(15_000, expires - Date.now() - 60_000); // a minute before the access token runs out
    this.refreshTimer = setTimeout(() => void this.refresh(), Math.min(delay, 2 ** 31 - 1));
  }
}

@Injectable({ providedIn: 'root' })
export class PlatformApi {
  private readonly http = inject(HttpClient);

  overview(): Observable<PlatformOverviewDto> {
    return this.http.get<ApiEnvelope<PlatformOverviewDto>>('/api/v1/platform/overview').pipe(unwrap());
  }

  tenants(filter: { search?: string; status?: SubscriptionStatus | ''; plan?: string; page?: number; pageSize?: number }): Observable<PagedResult<PlatformTenantListItemDto>> {
    return this.http.get<ApiEnvelope<PagedResult<PlatformTenantListItemDto>>>('/api/v1/platform/tenants', { params: q(filter) }).pipe(unwrap());
  }

  tenant(id: string): Observable<PlatformTenantDetailDto> {
    return this.http.get<ApiEnvelope<PlatformTenantDetailDto>>(`/api/v1/platform/tenants/${id}`).pipe(unwrap());
  }

  plans(): Observable<PlanDto[]> {
    return this.http.get<ApiEnvelope<PlanDto[]>>('/api/v1/platform/plans').pipe(unwrap());
  }

  savePlan(id: string | null, body: SavePlanRequest): Observable<PlanDto> {
    return id
      ? this.http.put<ApiEnvelope<PlanDto>>(`/api/v1/platform/plans/${id}`, body).pipe(unwrap())
      : this.http.post<ApiEnvelope<PlanDto>>('/api/v1/platform/plans', body).pipe(unwrap());
  }

  setPlan(tenantId: string, planCode: string, reason: string): Observable<SubscriptionDto> {
    return this.http.post<ApiEnvelope<SubscriptionDto>>(`/api/v1/platform/tenants/${tenantId}/plan`, { planCode, reason }).pipe(unwrap());
  }

  extend(tenantId: string, days: number, reason: string): Observable<SubscriptionDto> {
    return this.http.post<ApiEnvelope<SubscriptionDto>>(`/api/v1/platform/tenants/${tenantId}/extend`, { days, reason }).pipe(unwrap());
  }

  reconcile(tenantId: string, reason: string): Observable<SubscriptionDto> {
    return this.http.post<ApiEnvelope<SubscriptionDto>>(`/api/v1/platform/tenants/${tenantId}/reconcile`, { reason }).pipe(unwrap());
  }

  restrict(tenantId: string, reason: string): Observable<SubscriptionDto> {
    return this.http.post<ApiEnvelope<SubscriptionDto>>(`/api/v1/platform/tenants/${tenantId}/restrict`, { reason }).pipe(unwrap());
  }

  setOverride(tenantId: string, featureKey: string, mode: ModeName, validUntilUtc: string | null, reason: string, itemDefault: ItemDefault = 'All'): Observable<EntitlementStateDto> {
    return this.http.put<ApiEnvelope<EntitlementStateDto>>(`/api/v1/platform/tenants/${tenantId}/overrides`, { featureKey, mode, itemDefault, validUntilUtc, reason }).pipe(unwrap());
  }

  clearOverride(tenantId: string, featureKey: string, reason: string): Observable<EntitlementStateDto> {
    return this.http.delete<ApiEnvelope<EntitlementStateDto>>(`/api/v1/platform/tenants/${tenantId}/overrides/${featureKey}`, { body: { reason } }).pipe(unwrap());
  }

  // ---- Access below the plan: modules, screens, actions, one-click grants, bulk --------------------------------

  accessCatalog(): Observable<AccessCatalogDto> {
    return this.http.get<ApiEnvelope<AccessCatalogDto>>('/api/v1/platform/access/catalog').pipe(unwrap());
  }

  accessTree(tenantId: string, branchId: string | null = null): Observable<AccessTreeDto> {
    return this.http.get<ApiEnvelope<AccessTreeDto>>(`/api/v1/platform/tenants/${tenantId}/access`, { params: q({ branchId }) }).pipe(unwrap());
  }

  setAccessRule(tenantId: string, body: SetAccessRuleRequest): Observable<AccessTreeDto> {
    return this.http.put<ApiEnvelope<AccessTreeDto>>(`/api/v1/platform/tenants/${tenantId}/access/rules`, body).pipe(unwrap());
  }

  revokeAccessRule(tenantId: string, ruleId: string, reason: string): Observable<AccessTreeDto> {
    return this.http.delete<ApiEnvelope<AccessTreeDto>>(`/api/v1/platform/tenants/${tenantId}/access/rules/${ruleId}`, { body: { reason } }).pipe(unwrap());
  }

  grantModule(tenantId: string, moduleKey: string, validUntilUtc: string | null, reason: string): Observable<AccessGrantResultDto> {
    return this.http.post<ApiEnvelope<AccessGrantResultDto>>(`/api/v1/platform/tenants/${tenantId}/access/grant-module`, { moduleKey, validUntilUtc, reason }).pipe(unwrap());
  }

  revertModule(tenantId: string, moduleKey: string, reason: string): Observable<AccessGrantResultDto> {
    return this.http.post<ApiEnvelope<AccessGrantResultDto>>(`/api/v1/platform/tenants/${tenantId}/access/revert-module`, { moduleKey, reason }).pipe(unwrap());
  }

  grantApplication(tenantId: string, validUntilUtc: string, reason: string): Observable<AccessGrantResultDto> {
    return this.http.post<ApiEnvelope<AccessGrantResultDto>>(`/api/v1/platform/tenants/${tenantId}/access/grant-application`, { validUntilUtc, reason }).pipe(unwrap());
  }

  revertApplication(tenantId: string, reason: string): Observable<AccessGrantResultDto> {
    return this.http.post<ApiEnvelope<AccessGrantResultDto>>(`/api/v1/platform/tenants/${tenantId}/access/revert-application`, { reason }).pipe(unwrap());
  }

  bulkAccess(body: BulkAccessRequest): Observable<BulkAccessResultDto> {
    return this.http.post<ApiEnvelope<BulkAccessResultDto>>('/api/v1/platform/access/bulk', body).pipe(unwrap());
  }

  expiringGrants(days = 7): Observable<ExpiringGrantDto[]> {
    return this.http.get<ApiEnvelope<ExpiringGrantDto[]>>('/api/v1/platform/access/expiring', { params: q({ days }) }).pipe(unwrap());
  }
}
