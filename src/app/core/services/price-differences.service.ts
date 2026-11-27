import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiEnvelope } from '../models/api.model';
import { OrderDto } from '../models/ops.model';
import { unwrapWithMessage } from './api.util';

/**
 * The one call the Offline Price Differences screen makes besides reading its report (the report itself goes through `ReportApi`): a manager clears an open difference with a reason.
 * Mirrors `PriceDifferencesController` (`POST api/v1/orders/price-differences/{id}/clear`, `{ reason }`, right `pos.void.approve`). The server decides who may clear which kind and says so in
 * its own words when it refuses (403); the screen shows that sentence as it comes.
 */
@Injectable({ providedIn: 'root' })
export class PriceDifferencesApi {
  private readonly http = inject(HttpClient);

  /** Clears one open difference and answers the bill and the server's sentence ("Recorded as paid back to the customer."). A second clearing of the same one is a 409. */
  clear(id: string, reason: string): Observable<{ readonly order: OrderDto; readonly message: string | null }> {
    return this.http.post<ApiEnvelope<OrderDto>>(`/api/v1/orders/price-differences/${id}/clear`, { reason }).pipe(
      unwrapWithMessage(),
      map((r) => ({ order: r.result, message: r.message }))
    );
  }
}
