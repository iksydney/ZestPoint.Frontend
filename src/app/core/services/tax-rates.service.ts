import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiEnvelope } from '../models/api.model';
import { AddTaxRateBranchVersionRequest, AddTaxRateVersionRequest, CreateTaxRateRequest, TaxRateDto, UpdateTaxRateRequest } from '../models/tax.model';
import { unwrap } from './api.util';

/**
 * The company's tax rates (backend `TaxRatesController`). Reading the list is for any signed-in person (the item card, the settings and the purchase order read it); every
 * change needs `settings.company.manage` and a branch's own percentage also needs the caller to work at that branch. The server decides all of it, and its sentences are what the screens show.
 * Nothing is kept here: a list read a minute ago can be out of date, so every screen reads it when it opens.
 */
@Injectable({ providedIn: 'root' })
export class TaxRatesApi {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/v1/tax-rates';

  list(): Observable<TaxRateDto[]> {
    return this.http.get<ApiEnvelope<TaxRateDto[]>>(this.base).pipe(unwrap());
  }

  create(body: CreateTaxRateRequest): Observable<TaxRateDto> {
    return this.http.post<ApiEnvelope<TaxRateDto>>(this.base, body).pipe(unwrap());
  }

  update(id: string, body: UpdateTaxRateRequest): Observable<TaxRateDto> {
    return this.http.put<ApiEnvelope<TaxRateDto>>(`${this.base}/${id}`, body).pipe(unwrap());
  }

  /** A soft delete of a rate nothing uses. */
  remove(id: string): Observable<boolean> {
    return this.http.delete<ApiEnvelope<boolean>>(`${this.base}/${id}`).pipe(unwrap());
  }

  addVersion(id: string, body: AddTaxRateVersionRequest): Observable<TaxRateDto> {
    return this.http.post<ApiEnvelope<TaxRateDto>>(`${this.base}/${id}/versions`, body).pipe(unwrap());
  }

  cancelVersion(id: string, versionId: string): Observable<TaxRateDto> {
    return this.http.post<ApiEnvelope<TaxRateDto>>(`${this.base}/${id}/versions/${versionId}/cancel`, {}).pipe(unwrap());
  }

  addBranchVersion(id: string, branchId: string, body: AddTaxRateBranchVersionRequest): Observable<TaxRateDto> {
    return this.http.post<ApiEnvelope<TaxRateDto>>(`${this.base}/${id}/branches/${branchId}/versions`, body).pipe(unwrap());
  }

  cancelBranchVersion(id: string, branchId: string, versionId: string): Observable<TaxRateDto> {
    return this.http.post<ApiEnvelope<TaxRateDto>>(`${this.base}/${id}/branches/${branchId}/versions/${versionId}/cancel`, {}).pipe(unwrap());
  }
}
