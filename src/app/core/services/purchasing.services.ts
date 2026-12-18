import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, throwError } from 'rxjs';
import { ApiEnvelope } from '../models/api.model';
import type { PurchaseOrderStatus } from '../models/ops.model';
import {
  AnalyseDto, AnalyseRequest, BinDto, BinStockRowDto, ClaimSlipDto, DirectBookingAnswer, DirectReceiveRequest, DiscrepancyRequest, EmailOrderResultDto, GoodsReceiptDto, ItemBinDefaultDto, MoveBetweenBinsRequest,
  PagedResult, PurchaseDocumentType, ReceiveWorkstationRequest, ReceivingManifestDto, ReceivingQueueDto, SaveBinRequest, SaveWorkstationOrderRequest, SupplierStandingDto, WaitingBookingDto, WaitingBookingStatus, WorkstationListItemDto, WorkstationOrderDto
} from '../models/purchasing.model';
import type { VoidAuthorizer } from '../models/ops.model';
import { toApiError, unwrap } from './api.util';

const q = (filter: object): HttpParams => {
  let params = new HttpParams();
  for (const [k, v] of Object.entries(filter)) if (v !== undefined && v !== null && v !== '') params = params.set(k, String(v));
  return params;
};

/** Bin locations and stock per bin. */
@Injectable({ providedIn: 'root' })
export class BinApi {
  private readonly http = inject(HttpClient);

  list(filter: { branchId?: string; includeInactive?: boolean }): Observable<BinDto[]> {
    return this.http.get<ApiEnvelope<BinDto[]>>('/api/v1/inventory/bins', { params: q(filter) }).pipe(unwrap());
  }

  save(id: string | null, body: SaveBinRequest): Observable<BinDto> {
    return id
      ? this.http.put<ApiEnvelope<BinDto>>(`/api/v1/inventory/bins/${id}`, body).pipe(unwrap())
      : this.http.post<ApiEnvelope<BinDto>>('/api/v1/inventory/bins', body).pipe(unwrap());
  }

  stock(filter: { branchId: string; binId?: string; itemId?: string; search?: string }): Observable<BinStockRowDto[]> {
    return this.http.get<ApiEnvelope<BinStockRowDto[]>>('/api/v1/inventory/bins/stock', { params: q(filter) }).pipe(unwrap());
  }

  move(body: MoveBetweenBinsRequest): Observable<BinStockRowDto[]> {
    return this.http.post<ApiEnvelope<BinStockRowDto[]>>('/api/v1/inventory/bins/move', body).pipe(unwrap());
  }

  defaults(branchId: string): Observable<ItemBinDefaultDto[]> {
    return this.http.get<ApiEnvelope<ItemBinDefaultDto[]>>('/api/v1/inventory/bins/defaults', { params: q({ branchId }) }).pipe(unwrap());
  }

  setDefault(itemId: string, branchId: string, binId: string | null): Observable<ItemBinDefaultDto> {
    return this.http.put<ApiEnvelope<ItemBinDefaultDto>>(`/api/v1/inventory/bins/defaults/${itemId}`, { branchId, binId }).pipe(unwrap());
  }
}

/** The purchase-order workstation: orders, returns and transfers, from draft to approval. */
@Injectable({ providedIn: 'root' })
export class PurchasingWorkstationApi {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/v1/purchasing';

  standing(supplierId: string): Observable<SupplierStandingDto> {
    return this.http.get<ApiEnvelope<SupplierStandingDto>>(`${this.base}/suppliers/${supplierId}/standing`).pipe(unwrap());
  }

  analyse(body: AnalyseRequest): Observable<AnalyseDto> {
    return this.http.post<ApiEnvelope<AnalyseDto>>(`${this.base}/analysis`, body).pipe(unwrap());
  }

  list(filter: { branchId?: string; status?: PurchaseOrderStatus | ''; type?: PurchaseDocumentType | ''; search?: string; page?: number; pageSize?: number }): Observable<PagedResult<WorkstationListItemDto>> {
    return this.http.get<ApiEnvelope<PagedResult<WorkstationListItemDto>>>(`${this.base}/orders`, { params: q(filter) }).pipe(unwrap());
  }

  get(id: string): Observable<WorkstationOrderDto> {
    return this.http.get<ApiEnvelope<WorkstationOrderDto>>(`${this.base}/orders/${id}`).pipe(unwrap());
  }

  /** For a person who may approve orders but not manage them: the orders waiting for their approval and the ones they approved, read only. */
  listForApproval(filter: { branchId?: string; status?: PurchaseOrderStatus | ''; page?: number; pageSize?: number }): Observable<PagedResult<WorkstationListItemDto>> {
    return this.http.get<ApiEnvelope<PagedResult<WorkstationListItemDto>>>(`${this.base}/orders/for-approval`, { params: q(filter) }).pipe(unwrap());
  }

  /** One of those orders, read only; the supplier's link is not in it. */
  getForApproval(id: string): Observable<WorkstationOrderDto> {
    return this.http.get<ApiEnvelope<WorkstationOrderDto>>(`${this.base}/orders/for-approval/${id}`).pipe(unwrap());
  }

  save(id: string | null, body: SaveWorkstationOrderRequest): Observable<WorkstationOrderDto> {
    return id
      ? this.http.put<ApiEnvelope<WorkstationOrderDto>>(`${this.base}/orders/${id}`, body).pipe(unwrap())
      : this.http.post<ApiEnvelope<WorkstationOrderDto>>(`${this.base}/orders`, body).pipe(unwrap());
  }

  post(id: string, overLimitReason: string | null): Observable<WorkstationOrderDto> {
    return this.http.post<ApiEnvelope<WorkstationOrderDto>>(`${this.base}/orders/${id}/post`, { overLimitReason }).pipe(unwrap());
  }

  approve(id: string): Observable<WorkstationOrderDto> {
    return this.http.post<ApiEnvelope<WorkstationOrderDto>>(`${this.base}/orders/${id}/approve`, {}).pipe(unwrap());
  }

  reject(id: string, reason: string): Observable<WorkstationOrderDto> {
    return this.http.post<ApiEnvelope<WorkstationOrderDto>>(`${this.base}/orders/${id}/reject`, { reason }).pipe(unwrap());
  }

  cancel(id: string): Observable<WorkstationOrderDto> {
    return this.http.post<ApiEnvelope<WorkstationOrderDto>>(`${this.base}/orders/${id}/cancel`, {}).pipe(unwrap());
  }

  closeShort(id: string, reason: string): Observable<WorkstationOrderDto> {
    return this.http.post<ApiEnvelope<WorkstationOrderDto>>(`${this.base}/orders/${id}/close-short`, { reason }).pipe(unwrap());
  }

  /** Makes (once) the order's private web link and returns the order with it. */
  shareLink(id: string): Observable<WorkstationOrderDto> {
    return this.http.post<ApiEnvelope<WorkstationOrderDto>>(`${this.base}/orders/${id}/share-link`, {}).pipe(unwrap());
  }

  /** A purchasing manager switches the order's web link off for good: the supplier's page answers "not valid" and sharing the order makes no new link (the server answers 409). Answers with the order as it now stands. */
  switchOffLink(id: string): Observable<WorkstationOrderDto> {
    return this.http.post<ApiEnvelope<WorkstationOrderDto>>(`${this.base}/orders/${id}/switch-off-link`, {}).pipe(unwrap());
  }

  email(id: string): Observable<EmailOrderResultDto> {
    return this.http.post<ApiEnvelope<EmailOrderResultDto>>(`${this.base}/orders/${id}/email`, {}).pipe(unwrap());
  }
}

/** The dock: verify a delivery, hold lines for the second key, record problems. */
@Injectable({ providedIn: 'root' })
export class ReceivingApi {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/v1/purchasing';

  queue(branchId?: string): Observable<ReceivingQueueDto> {
    return this.http.get<ApiEnvelope<ReceivingQueueDto>>(`${this.base}/receiving`, { params: q({ branchId }) }).pipe(unwrap());
  }

  manifest(orderId: string): Observable<ReceivingManifestDto> {
    return this.http.get<ApiEnvelope<ReceivingManifestDto>>(`${this.base}/orders/${orderId}/receiving`).pipe(unwrap());
  }

  receive(orderId: string, body: ReceiveWorkstationRequest): Observable<GoodsReceiptDto> {
    return this.http.post<ApiEnvelope<GoodsReceiptDto>>(`${this.base}/orders/${orderId}/receive`, body).pipe(unwrap());
  }

  /** Goods without an order: 200 with the receipt when they were booked, 202 with the waiting booking when they are worth more than the company's second-person limit (nothing is booked or moved until another person confirms). */
  direct(body: DirectReceiveRequest): Observable<DirectBookingAnswer> {
    return this.http.post<ApiEnvelope<GoodsReceiptDto | WaitingBookingDto>>(`${this.base}/direct-receipts`, body, { observe: 'response' }).pipe(
      map((r): DirectBookingAnswer => r.status === 202
        ? { kind: 'waiting', booking: r.body!.result as WaitingBookingDto, message: r.body!.message }
        : { kind: 'booked', receipt: r.body!.result as GoodsReceiptDto }),
      catchError((err: unknown) => throwError(() => toApiError(err)))
    );
  }

  // ---- goods booked without an order that wait for a second person (purchasing.receive) ----

  waiting(branchId: string | undefined, status: WaitingBookingStatus): Observable<WaitingBookingDto[]> {
    return this.http.get<ApiEnvelope<WaitingBookingDto[]>>(`${this.base}/direct-receipts/waiting`, { params: q({ branchId, status }) }).pipe(unwrap());
  }

  waitingOne(id: string): Observable<WaitingBookingDto> {
    return this.http.get<ApiEnvelope<WaitingBookingDto>>(`${this.base}/direct-receipts/waiting/${id}`).pipe(unwrap());
  }

  /** The second person books the goods exactly as typed. `authorizer` is another person's own details typed on this screen (never stored); left out, the person signed in confirms. Answers with the receipt. */
  confirmWaiting(id: string, authorizer: VoidAuthorizer | null, note: string | null): Observable<GoodsReceiptDto> {
    return this.http.post<ApiEnvelope<GoodsReceiptDto>>(`${this.base}/direct-receipts/waiting/${id}/confirm`, { ...(authorizer ? { authorizer } : {}), note }).pipe(unwrap());
  }

  refuseWaiting(id: string, reason: string): Observable<WaitingBookingDto> {
    return this.http.post<ApiEnvelope<WaitingBookingDto>>(`${this.base}/direct-receipts/waiting/${id}/refuse`, { reason }).pipe(unwrap());
  }

  /** The maker takes it back. */
  cancelWaiting(id: string): Observable<WaitingBookingDto> {
    return this.http.post<ApiEnvelope<WaitingBookingDto>>(`${this.base}/direct-receipts/waiting/${id}/cancel`, {}).pipe(unwrap());
  }

  receipt(id: string): Observable<GoodsReceiptDto> {
    return this.http.get<ApiEnvelope<GoodsReceiptDto>>(`${this.base}/receipts/${id}`).pipe(unwrap());
  }

  secondKey(id: string, confirm: boolean, note: string | null): Observable<GoodsReceiptDto> {
    return this.http.post<ApiEnvelope<GoodsReceiptDto>>(`${this.base}/receipts/${id}/second-key`, { confirm, note }).pipe(unwrap());
  }

  discrepancy(id: string, body: DiscrepancyRequest): Observable<GoodsReceiptDto> {
    return this.http.post<ApiEnvelope<GoodsReceiptDto>>(`${this.base}/receipts/${id}/discrepancies`, body).pipe(unwrap());
  }

  claim(id: string): Observable<ClaimSlipDto> {
    return this.http.post<ApiEnvelope<ClaimSlipDto>>(`${this.base}/receipts/${id}/claim`, {}).pipe(unwrap());
  }

  uploadPhoto(file: File): Observable<{ id: string }> {
    const form = new FormData();
    form.append('file', file);
    return this.http.post<ApiEnvelope<{ id: string }>>(`${this.base}/photos`, form).pipe(unwrap());
  }

  photo(id: string): Observable<Blob> {
    return this.http.get(`${this.base}/photos/${id}`, { responseType: 'blob' });
  }
}
