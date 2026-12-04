import { DOCUMENT, Injectable, inject, signal } from '@angular/core';
import { CurrencyCode, detectCurrency, isCurrencyCode } from './currency';

const KEY = 'zp-public-currency';

/**
 * The currency of the public site's sample screens. Worked out from the browser's own time zone and language (nothing leaves the
 * device) until the visitor picks one; only that pick is remembered, so someone who travels is detected again on the next visit.
 */
@Injectable({ providedIn: 'root' })
export class PublicCurrencyService {
  private readonly document = inject(DOCUMENT);
  private readonly _code = signal<CurrencyCode>(this.initial());

  readonly code = this._code.asReadonly();

  set(code: CurrencyCode): void {
    this._code.set(code);
    try {
      localStorage.setItem(KEY, code);
    } catch {
      /* storage unavailable: keep the in-memory choice */
    }
  }

  private initial(): CurrencyCode {
    try {
      const saved = localStorage.getItem(KEY);
      if (isCurrencyCode(saved)) return saved;
    } catch {
      /* ignore */
    }
    const navigator = this.document.defaultView?.navigator;
    const languages = navigator?.languages?.length ? navigator.languages : navigator?.language ? [navigator.language] : [];
    return detectCurrency(Intl.DateTimeFormat().resolvedOptions().timeZone, languages);
  }
}
