import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiEnvelope } from '../models/api.model';
import { PlanSelectionDto, PriceBookDto, PricingCatalogDto, PricingCurrency, QuoteDto } from '../models/pricing.model';
import { SubscriptionDto } from '../models/subscription.model';
import { unwrap } from './api.util';

/**
 * Plans, prices and quotes. A selection goes up and a price comes down: the server works out every figure, so there is no call here that carries a price
 * (Hard stop 2). The two `public` calls are anonymous (the pricing page is read by people who have no account); the jwt interceptor sends them without a token.
 */
@Injectable({ providedIn: 'root' })
export class PricingApi {
  private readonly http = inject(HttpClient);

  /** The live price list in one currency: tiers, the build-your-own rate card, the extras and the yearly deal. Anonymous. */
  catalog(currency: PricingCurrency): Observable<PricingCatalogDto> {
    return this.http.get<ApiEnvelope<PricingCatalogDto>>('/api/v1/public/pricing', { params: new HttpParams().set('currency', currency) }).pipe(unwrap());
  }

  /** What a selection costs, for a visitor. The currency only decides how the prices are shown; sign-up ignores it. Anonymous. */
  publicQuote(selection: PlanSelectionDto, currency: PricingCurrency): Observable<QuoteDto> {
    return this.http.post<ApiEnvelope<QuoteDto>>('/api/v1/public/pricing/quote', selection, { params: new HttpParams().set('currency', currency) }).pipe(unwrap());
  }

  /** What a selection would cost this company, in its own currency, when it would apply, and whether its limits allow it. */
  companyQuote(selection: PlanSelectionDto): Observable<QuoteDto> {
    return this.http.post<ApiEnvelope<QuoteDto>>('/api/v1/subscriptions/quote', selection).pipe(unwrap());
  }

  /** Moves the company to a selection. A fresh key for every attempt makes a replayed request apply once. */
  changeSelection(selection: PlanSelectionDto): Observable<SubscriptionDto> {
    return this.http.post<ApiEnvelope<SubscriptionDto>>('/api/v1/subscriptions/change-selection', { selection, idempotencyKey: `sel-${crypto.randomUUID()}` }).pipe(unwrap());
  }
}

/** The operator's side of pricing: the price book, and one company's agreed price. Both need the billing right; the server checks it and audits every change. */
@Injectable({ providedIn: 'root' })
export class PlatformPricingApi {
  private readonly http = inject(HttpClient);

  priceBook(): Observable<PriceBookDto> {
    return this.http.get<ApiEnvelope<PriceBookDto>>('/api/v1/platform/pricing').pipe(unwrap());
  }

  /** Saves the whole book with the reason for the change. A running subscription keeps the price it agreed; the new prices apply to the next selection a company makes. */
  savePriceBook(book: PriceBookDto): Observable<PriceBookDto> {
    return this.http.put<ApiEnvelope<PriceBookDto>>('/api/v1/platform/pricing', book).pipe(unwrap());
  }

  /** Sets one company's agreed recurring price (minor units), or clears it with null so the computed price returns. */
  setAgreedPrice(tenantId: string, priceMinor: number | null, reason: string): Observable<SubscriptionDto> {
    return this.http.post<ApiEnvelope<SubscriptionDto>>(`/api/v1/platform/tenants/${tenantId}/price`, { priceMinor, reason }).pipe(unwrap());
  }
}
