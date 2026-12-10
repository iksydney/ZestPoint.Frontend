import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiEnvelope } from '../models/api.model';
import {
  AddProviderRequest, CompanyFailuresDto, DeadLettersDto, DeliveryMessageDetailDto, DeliveryMessageDto, DeliverySummaryDto, EditProviderRequest, MessagingKindsDto, NoticeDeadLetterDto,
  PagedResult, PlatformMessageStatus, ProviderActionResultDto, ProviderChangeDto, ProviderDto, ProviderTestResultDto, ProvidersDto, RequeueRequest, RequeueResultDto, ResealResultDto,
  StepUpRequest, TestProviderRequest, VaultStatusDto
} from '../models/platform-messaging.model';
import { Said, unwrap, unwrapWithMessage } from './api.util';

const BASE = '/api/v1/platform/messaging';

const query = (filter: object): HttpParams => {
  let params = new HttpParams();
  for (const [k, v] of Object.entries(filter)) if (v !== undefined && v !== null && v !== '') params = params.set(k, String(v));
  return params;
};

/**
 * The operator side of e-mail (the E-mail screen of the platform console): providers, switching, the credential key, ZestPoint's own mail queue and what gave up. Every call is refused by the
 * server unless the signed-in operator holds `platform.email.view` (read) or `platform.email.manage` (change); the screen only hides what the operator cannot use.
 * A password typed to confirm a step, and a secret typed into a setting, are passed through to the request and are never kept here, logged or put in a URL.
 */
@Injectable({ providedIn: 'root' })
export class PlatformMessagingApi {
  private readonly http = inject(HttpClient);

  // ---- providers ----------------------------------------------------------------------------------------------

  kinds(): Observable<MessagingKindsDto> {
    return this.http.get<ApiEnvelope<MessagingKindsDto>>(`${BASE}/kinds`).pipe(unwrap());
  }

  providers(): Observable<ProvidersDto> {
    return this.http.get<ApiEnvelope<ProvidersDto>>(`${BASE}/providers`).pipe(unwrap());
  }

  add(body: AddProviderRequest): Observable<Said<ProviderDto>> {
    return this.http.post<ApiEnvelope<ProviderDto>>(`${BASE}/providers`, body).pipe(unwrapWithMessage());
  }

  edit(id: string, body: EditProviderRequest): Observable<Said<ProviderActionResultDto>> {
    return this.http.put<ApiEnvelope<ProviderActionResultDto>>(`${BASE}/providers/${id}`, body).pipe(unwrapWithMessage());
  }

  /** One test message through this provider only, to the signed-in operator's own address. With values given it tries them without saving. */
  test(id: string, body: TestProviderRequest = {}): Observable<ProviderTestResultDto> {
    return this.http.post<ApiEnvelope<ProviderTestResultDto>>(`${BASE}/providers/${id}/test`, body).pipe(unwrap());
  }

  activate(id: string, body: StepUpRequest): Observable<Said<ProviderActionResultDto>> {
    return this.http.post<ApiEnvelope<ProviderActionResultDto>>(`${BASE}/providers/${id}/activate`, body).pipe(unwrapWithMessage());
  }

  makeFallback(id: string, body: StepUpRequest): Observable<Said<ProviderActionResultDto>> {
    return this.http.post<ApiEnvelope<ProviderActionResultDto>>(`${BASE}/providers/${id}/make-fallback`, body).pipe(unwrapWithMessage());
  }

  swap(body: StepUpRequest): Observable<Said<ProviderActionResultDto>> {
    return this.http.post<ApiEnvelope<ProviderActionResultDto>>(`${BASE}/providers/swap`, body).pipe(unwrapWithMessage());
  }

  disable(id: string, body: StepUpRequest): Observable<Said<ProviderActionResultDto>> {
    return this.http.post<ApiEnvelope<ProviderActionResultDto>>(`${BASE}/providers/${id}/disable`, body).pipe(unwrapWithMessage());
  }

  enable(id: string): Observable<Said<ProviderActionResultDto>> {
    return this.http.post<ApiEnvelope<ProviderActionResultDto>>(`${BASE}/providers/${id}/enable`, {}).pipe(unwrapWithMessage());
  }

  /** The password goes in the body of the DELETE: it is not a query. */
  remove(id: string, body: StepUpRequest): Observable<Said<ProviderActionResultDto>> {
    return this.http.delete<ApiEnvelope<ProviderActionResultDto>>(`${BASE}/providers/${id}`, { body }).pipe(unwrapWithMessage());
  }

  // ---- the key ring ---------------------------------------------------------------------------------------------

  secretsStatus(): Observable<VaultStatusDto> {
    return this.http.get<ApiEnvelope<VaultStatusDto>>(`${BASE}/secrets/status`).pipe(unwrap());
  }

  reseal(body: StepUpRequest): Observable<Said<ResealResultDto>> {
    return this.http.post<ApiEnvelope<ResealResultDto>>(`${BASE}/secrets/reseal`, body).pipe(unwrapWithMessage());
  }

  // ---- ZestPoint's own mail queue and what gave up --------------------------------------------------------------

  summary(): Observable<DeliverySummaryDto> {
    return this.http.get<ApiEnvelope<DeliverySummaryDto>>(`${BASE}/delivery/summary`).pipe(unwrap());
  }

  messages(filter: { status?: PlatformMessageStatus | ''; kind?: string; page?: number; pageSize?: number }): Observable<PagedResult<DeliveryMessageDto>> {
    return this.http.get<ApiEnvelope<PagedResult<DeliveryMessageDto>>>(`${BASE}/delivery/messages`, { params: query(filter) }).pipe(unwrap());
  }

  message(id: string): Observable<DeliveryMessageDetailDto> {
    return this.http.get<ApiEnvelope<DeliveryMessageDetailDto>>(`${BASE}/delivery/messages/${id}`).pipe(unwrap());
  }

  resend(id: string): Observable<Said<DeliveryMessageDto>> {
    return this.http.post<ApiEnvelope<DeliveryMessageDto>>(`${BASE}/delivery/messages/${id}/resend`, {}).pipe(unwrapWithMessage());
  }

  cancelMessage(id: string): Observable<Said<DeliveryMessageDto>> {
    return this.http.post<ApiEnvelope<DeliveryMessageDto>>(`${BASE}/delivery/messages/${id}/cancel`, {}).pipe(unwrapWithMessage());
  }

  companyFailures(filter: { tenantId?: string; errorClass?: string; page?: number; pageSize?: number } = {}): Observable<CompanyFailuresDto> {
    return this.http.get<ApiEnvelope<CompanyFailuresDto>>(`${BASE}/delivery/company-failures`, { params: query(filter) }).pipe(unwrap());
  }

  requeue(body: RequeueRequest): Observable<Said<RequeueResultDto>> {
    return this.http.post<ApiEnvelope<RequeueResultDto>>(`${BASE}/delivery/company-failures/requeue`, body).pipe(unwrapWithMessage());
  }

  noticeDeadLetters(): Observable<NoticeDeadLetterDto[]> {
    return this.http.get<ApiEnvelope<NoticeDeadLetterDto[]>>(`${BASE}/delivery/notice-dead-letters`).pipe(unwrap());
  }

  retryNotice(id: string): Observable<Said<DeadLettersDto>> {
    return this.http.post<ApiEnvelope<DeadLettersDto>>(`${BASE}/delivery/notice-dead-letters/${id}/retry`, {}).pipe(unwrapWithMessage());
  }

  dismissNotice(id: string): Observable<Said<DeadLettersDto>> {
    return this.http.post<ApiEnvelope<DeadLettersDto>>(`${BASE}/delivery/notice-dead-letters/${id}/dismiss`, {}).pipe(unwrapWithMessage());
  }

  // ---- changes that wait for a second administrator or for their wait to end ------------------------------------------

  changes(): Observable<ProviderChangeDto[]> {
    return this.http.get<ApiEnvelope<ProviderChangeDto[]>>(`${BASE}/changes`).pipe(unwrap());
  }

  approve(id: string, body: StepUpRequest): Observable<Said<ProviderChangeDto>> {
    return this.http.post<ApiEnvelope<ProviderChangeDto>>(`${BASE}/changes/${id}/approve`, body).pipe(unwrapWithMessage());
  }

  reject(id: string): Observable<Said<ProviderChangeDto>> {
    return this.http.post<ApiEnvelope<ProviderChangeDto>>(`${BASE}/changes/${id}/reject`, {}).pipe(unwrapWithMessage());
  }

  cancelChange(id: string): Observable<Said<ProviderChangeDto>> {
    return this.http.post<ApiEnvelope<ProviderChangeDto>>(`${BASE}/changes/${id}/cancel`, {}).pipe(unwrapWithMessage());
  }
}
