import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { SyncAgentService } from '../../core/services/sync-agent.service';

/**
 * What the server said, when it applied a queued operation, that the person at the till must read: the sentence it sends back when cash taken offline differs from what it works the bill out to
 * ("The server works this bill out as 1,234.55; 1,234.57 was taken. A manager has been told."). It sits under the other banners on every signed-in screen and stays until the person says they have
 * read it, so a till that moves on to the next customer does not lose it. It holds nothing of its own (`SyncAgentService` does, and empties it when anyone else signs in).
 */
@Component({
  selector: 'zp-sync-notices',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (n of sync.notices(); track n.id) {
      <section class="sys-alert sys-alert-warning mt-3 flex flex-wrap items-center justify-between gap-3" role="status" data-testid="sync-notice">
        <p class="min-w-0 flex-1" data-testid="sync-notice-text">@if (n.billNumber) { <span class="font-bold">Bill {{ n.billNumber }}.</span> } {{ n.text }}</p>
        <button type="button" class="touch-target inline-flex items-center justify-center rounded-lg border border-amber-700 bg-white px-4 py-2 text-sm font-semibold text-amber-950 transition hover:bg-amber-100 app-focus" data-testid="sync-notice-dismiss" (click)="sync.dismissNotice(n.id)">I have read this</button>
      </section>
    }
  `
})
export class SyncNoticesComponent {
  protected readonly sync = inject(SyncAgentService);
}
