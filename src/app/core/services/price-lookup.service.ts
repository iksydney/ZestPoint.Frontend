import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiEnvelope } from '../models/api.model';
import { PriceLookupCategoryDto, PriceLookupItemDto, PriceLookupStaffDto } from '../models/price-lookup.model';
import { PagedResult } from '../models/staff.model';
import { unwrap } from './api.util';

/**
 * The price look-up's four reads and the picture. Every call names the branch in `?branchId=` (a price depends on it, and the server refuses a branch the person does not work at); the server
 * decides what each person may see (the staff view is a route that answers only a person holding `pricelookup.staff`), so this only asks. Nothing here keeps anything: the screen holds what it is showing.
 */
@Injectable({ providedIn: 'root' })
export class PriceLookupApi {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/v1/price-lookup';

  /** The item whose barcode (the single's or a pack's) or part number is exactly `code`. A 404 means no item has it. */
  scan(code: string, branchId: string): Observable<PriceLookupItemDto> {
    return this.http.get<ApiEnvelope<PriceLookupItemDto>>(`${this.base}/scan`, { params: new HttpParams().set('code', code).set('branchId', branchId) }).pipe(unwrap());
  }

  /** Items by words and/or category, a page at a time (the server allows at most 40 a page). */
  search(filter: { q: string | null; categoryId: string | null; page: number; pageSize: number }, branchId: string): Observable<PagedResult<PriceLookupItemDto>> {
    let params = new HttpParams().set('branchId', branchId).set('page', filter.page).set('pageSize', filter.pageSize);
    if (filter.q) params = params.set('q', filter.q);
    if (filter.categoryId) params = params.set('categoryId', filter.categoryId);
    return this.http.get<ApiEnvelope<PagedResult<PriceLookupItemDto>>>(`${this.base}/search`, { params }).pipe(unwrap());
  }

  /** One item, customer fields only. */
  item(id: string, branchId: string): Observable<PriceLookupItemDto> {
    return this.http.get<ApiEnvelope<PriceLookupItemDto>>(`${this.base}/items/${id}`, { params: new HttpParams().set('branchId', branchId) }).pipe(unwrap());
  }

  /** The staff view of one item (quantity on hand, bins, other branches, cost). Needs `pricelookup.staff`: ask only when the session holds it; the server answers 403 to anyone else. */
  staff(id: string, branchId: string): Observable<PriceLookupStaffDto> {
    return this.http.get<ApiEnvelope<PriceLookupStaffDto>>(`${this.base}/items/${id}/staff`, { params: new HttpParams().set('branchId', branchId) }).pipe(unwrap());
  }

  /** The categories that have items sold at this branch. */
  categories(branchId: string): Observable<PriceLookupCategoryDto[]> {
    return this.http.get<ApiEnvelope<PriceLookupCategoryDto[]>>(`${this.base}/categories`, { params: new HttpParams().set('branchId', branchId) }).pipe(unwrap());
  }

  /** The item's picture as a blob: the request carries the session, so an img tag cannot fetch it by itself and the token never goes into an address. A 404 means it has none. */
  picture(id: string, branchId: string): Observable<Blob> {
    return this.http.get(`${this.base}/items/${id}/picture`, { params: new HttpParams().set('branchId', branchId), responseType: 'blob' });
  }
}
