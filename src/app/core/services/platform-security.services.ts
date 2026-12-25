import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, firstValueFrom, map, tap } from 'rxjs';
import { ApiEnvelope } from '../models/api.model';
import type {
  PlatformAuditFiltersDto, PlatformAuditPageDto, PlatformAuditQuery, PlatformEmailBeginDto, PlatformSecurityChangeDto, PlatformSecurityDto, PlatformStepUpBeginDto, PlatformStepUpResultDto,
  PlatformStepUpVerifyRequest, PlatformTotpBeginDto
} from '../models/platform-security.model';
import { Said, unwrap, unwrapWithMessage } from './api.util';
import { PlatformAuthService } from './subscription.services';

const q = (filter: object): HttpParams => {
  let params = new HttpParams();
  for (const [k, v] of Object.entries(filter)) if (v !== undefined && v !== null && v !== '' && v !== false) params = params.set(k, String(v));
  return params;
};

/**
 * The operator's own account security (`/api/v1/platform/security`, backend architecture.md section 90). Every route is about the signed-in operator: nothing here names another operator.
 * A change to the operator's own credentials ends every access token made before it, so the answer carries a fresh one for this same sign-in, which is adopted here.
 */
@Injectable({ providedIn: 'root' })
export class PlatformSecurityApi {
  private readonly http = inject(HttpClient);
  private readonly platform = inject(PlatformAuthService);

  get(): Observable<PlatformSecurityDto> {
    return this.http.get<ApiEnvelope<PlatformSecurityDto>>('/api/v1/platform/security').pipe(unwrap());
  }

  /** What a recent proof can be given with now. */
  stepUpBegin(): Observable<PlatformStepUpBeginDto> {
    return this.http.post<ApiEnvelope<PlatformStepUpBeginDto>>('/api/v1/platform/security/step-up/begin', {}).pipe(unwrap());
  }

  /** Gives the recent proof (a code of the authenticator app, a recovery code, or on a relaxed server for an operator with no authenticator the password). A wrong one is counted and locks like at sign-in. */
  stepUpVerify(body: PlatformStepUpVerifyRequest): Observable<PlatformStepUpResultDto> {
    return this.http.post<ApiEnvelope<PlatformStepUpResultDto>>('/api/v1/platform/security/step-up/verify', body).pipe(unwrap());
  }

  /** Starts setting up another authenticator app (needs a recent proof). */
  totpBegin(): Observable<PlatformTotpBeginDto> {
    return this.http.post<ApiEnvelope<PlatformTotpBeginDto>>('/api/v1/platform/security/totp/begin', {}).pipe(unwrap());
  }

  /** Confirms the app with a code it shows. The first authenticator that works also makes the ten recovery codes (in the answer, once). */
  totpConfirm(ticket: string, code: string, label: string): Observable<PlatformSecurityChangeDto> {
    return this.http.post<ApiEnvelope<PlatformSecurityChangeDto>>('/api/v1/platform/security/totp/confirm', { ticket, code, label }).pipe(unwrap(), tap((c) => this.platform.adoptToken(c.accessToken, c.accessTokenExpiresAtUtc)));
  }

  /**
   * Starts setting up the e-mailed code (needs a recent proof): the server e-mails a six-digit code to the operator's own address. The answer holds the one-use ticket (kept in memory and sent back with
   * the code), the address with most of it hidden, and when the code stops working; the server's sentence ("A code is on its way.") comes with it.
   */
  emailBegin(): Observable<Said<PlatformEmailBeginDto>> {
    return this.http.post<ApiEnvelope<PlatformEmailBeginDto>>('/api/v1/platform/security/email/begin', {}).pipe(unwrapWithMessage());
  }

  /** Finishes it with the code from the e-mail. The e-mailed code is an extra second step: it adds no recovery codes. */
  emailConfirm(ticket: string, code: string): Observable<PlatformSecurityChangeDto> {
    return this.http.post<ApiEnvelope<PlatformSecurityChangeDto>>('/api/v1/platform/security/email/confirm', { ticket, code }).pipe(unwrap(), tap((c) => this.platform.adoptToken(c.accessToken, c.accessTokenExpiresAtUtc)));
  }

  removeFactor(id: string): Observable<PlatformSecurityChangeDto> {
    return this.http.delete<ApiEnvelope<PlatformSecurityChangeDto>>(`/api/v1/platform/security/factors/${id}`).pipe(unwrap(), tap((c) => this.platform.adoptToken(c.accessToken, c.accessTokenExpiresAtUtc)));
  }

  /** Retires the unused recovery codes and makes ten new ones (in the answer, once). */
  newRecoveryCodes(): Observable<PlatformSecurityChangeDto> {
    return this.http.post<ApiEnvelope<PlatformSecurityChangeDto>>('/api/v1/platform/security/recovery-codes', {}).pipe(unwrap(), tap((c) => this.platform.adoptToken(c.accessToken, c.accessTokenExpiresAtUtc)));
  }

  changePassword(current: string, newPassword: string): Observable<PlatformSecurityChangeDto> {
    return this.http.post<ApiEnvelope<PlatformSecurityChangeDto>>('/api/v1/platform/security/password', { current, new: newPassword }).pipe(unwrap(), tap((c) => this.platform.adoptToken(c.accessToken, c.accessTokenExpiresAtUtc)));
  }

  /** Ends one of the operator's own sign-ins. Ending the one in use is a sign-out (the server also removes the refresh cookie). */
  revokeSession(id: string): Observable<void> {
    return this.http.delete<ApiEnvelope<unknown>>(`/api/v1/platform/security/sessions/${id}`).pipe(unwrap(), map(() => undefined));
  }

  /** Ends every sign-in of the operator but the one in use. */
  signOutOthers(): Observable<void> {
    return this.http.post<ApiEnvelope<unknown>>('/api/v1/platform/security/sessions/sign-out-others', {}).pipe(unwrap(), map(() => undefined));
  }
}

/** The audit trail of what operators did (`/api/v1/platform/audit`; the right `platform.audit.view`). */
@Injectable({ providedIn: 'root' })
export class PlatformAuditApi {
  private readonly http = inject(HttpClient);

  list(query: PlatformAuditQuery): Observable<PlatformAuditPageDto> {
    return this.http.get<ApiEnvelope<PlatformAuditPageDto>>('/api/v1/platform/audit', { params: q(query) }).pipe(unwrap());
  }

  /** What the filter boxes offer for a range of dates. */
  filters(from?: string, to?: string): Observable<PlatformAuditFiltersDto> {
    return this.http.get<ApiEnvelope<PlatformAuditFiltersDto>>('/api/v1/platform/audit/filters', { params: q({ from, to }) }).pipe(unwrap());
  }

  /** The same rows as a CSV file (needs a recent proof; the console asks for it). The paging cursor is not part of an export. */
  exportCsv(query: PlatformAuditQuery): Observable<{ blob: Blob; fileName: string }> {
    const { cursor: _cursor, ...filter } = query;
    return this.http.get('/api/v1/platform/audit/export.csv', { params: q(filter), observe: 'response', responseType: 'blob' }).pipe(
      map((r: HttpResponse<Blob>) => ({ blob: r.body as Blob, fileName: fileNameOf(r) ?? 'operator-audit.csv' }))
    );
  }
}

function fileNameOf(r: HttpResponse<unknown>): string | null {
  const header = r.headers.get('content-disposition') ?? '';
  const star = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (star) { try { return decodeURIComponent(star[1]!.trim()); } catch { /* fall through to the plain form */ } }
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain ? plain[1]!.trim() : null;
}

/**
 * The operator's own security as the console's frame shows it (the banners): read once when the console opens and again after the Security screen changes something. A failure to read it is not
 * an error the frame shows: the banners are an extra, and the screen that needs the numbers reads them itself.
 */
@Injectable({ providedIn: 'root' })
export class PlatformSecurityState {
  private readonly api = inject(PlatformSecurityApi);
  private readonly _snapshot = signal<PlatformSecurityDto | null>(null);

  readonly snapshot = this._snapshot.asReadonly();

  async load(): Promise<void> {
    try { this._snapshot.set(await firstValueFrom(this.api.get())); } catch { /* the banners are an extra */ }
  }

  /** The Security screen has just read (or changed) the same numbers: the frame shows them too. */
  adopt(snapshot: PlatformSecurityDto): void { this._snapshot.set(snapshot); }

  clear(): void { this._snapshot.set(null); }
}

/**
 * Asks the operator for a RECENT PROOF when the server says a change needs one (HTTP 403 `step_up_required`): the console shows its dialog, the operator gives a code (or, on a relaxed server for an
 * operator with no authenticator, the password), and the call that was refused is sent again. One dialog serves every call that is waiting for it: two refusals at once ask once.
 */
@Injectable({ providedIn: 'root' })
export class PlatformStepUpService {
  private pending: { promise: Promise<boolean>; settle: (ok: boolean) => void } | null = null;
  private readonly _asking = signal(false);

  /** True while the dialog should be on screen. */
  readonly asking = this._asking.asReadonly();

  /** Opens the dialog (or joins the one that is open). Resolves true once a proof was given, false when the operator gave up. */
  ask(): Promise<boolean> {
    if (this.pending) return this.pending.promise;
    let settle!: (ok: boolean) => void;
    const promise = new Promise<boolean>((resolve) => { settle = resolve; });
    this.pending = { promise, settle };
    this._asking.set(true);
    return promise;
  }

  /** Called by the dialog: the proof was given (true) or the operator gave up (false). */
  finish(ok: boolean): void {
    const pending = this.pending;
    this.pending = null;
    this._asking.set(false);
    pending?.settle(ok);
  }
}
