import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiEnvelope } from '../../core/models/api.model';
import { RefundSlipDto } from '../../core/models/ops.model';
import { toApiError, unwrap } from '../../core/services/api.util';
import { SlipShareComponent, SlipViewComponent } from '../../shared/ui/refund-slip.components';

/**
 * A customer's refund slip (credit note), opened from its web link (QR code, WhatsApp, e-mail, SMS) without signing in, the way a receipt is (`/r/{token}`). The long random part of the
 * address is the only key: it opens this one slip, read-only, for as long as a manager has not switched the link off. The server leaves the reason typed at the till out of what it sends here.
 * Nothing else of the business is reachable from here.
 */
@Component({
    selector: 'zp-public-refund-slip',
    imports: [SlipViewComponent, SlipShareComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <main class="zp-paper min-h-screen bg-slate-100 px-4 py-8 text-slate-900" data-testid="public-refund-slip">
      <div class="mx-auto max-w-sm space-y-4">
        @if (slip(); as s) {
          <h1 class="text-center text-lg font-bold">Your refund slip from {{ s.companyName }}</h1>
          <div class="rounded-lg shadow"><zp-slip-view [slip]="s" /></div>
          <div class="rounded-lg bg-white p-3 shadow print:hidden">
            <zp-slip-share [slip]="s" />
          </div>
        } @else if (error()) {
          <p class="rounded-lg bg-white p-4 text-center shadow" role="alert" data-testid="public-refund-slip-error">{{ error() }}</p>
        } @else {
          <p class="text-center" role="status">Loading your refund slip...</p>
        }
      </div>
    </main>
  `
})
export class PublicRefundSlipPageComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);

  protected readonly slip = signal<RefundSlipDto | null>(null);
  protected readonly error = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    const token = this.route.snapshot.paramMap.get('token') ?? '';
    try {
      const s = await firstValueFrom(this.http.get<ApiEnvelope<RefundSlipDto>>(`/api/v1/public/refund-slips/${encodeURIComponent(token)}`).pipe(unwrap()));
      this.slip.set({ ...s, shareToken: token });
    } catch (err) {
      const e = toApiError(err);
      this.error.set(e.status === 404 ? 'This refund slip link is not valid. It may have been switched off by the shop. Ask the shop for a copy.' : e.status === 0 ? 'No connection. Try again when you are online.' : e.message);
    }
  }
}
