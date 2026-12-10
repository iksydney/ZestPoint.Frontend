import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { DeliverySummaryDto } from '../../core/models/platform-messaging.model';
import { PLATFORM_PERMISSIONS } from '../../core/models/support.model';
import { toApiError } from '../../core/services/api.util';
import { PlatformMessagingApi } from '../../core/services/platform-messaging.services';
import { PlatformAuthService } from '../../core/services/subscription.services';
import { EmailDeliveryComponent } from './email/email-delivery.component';
import { EmailProvidersComponent } from './email/email-providers.component';

type Tab = 'providers' | 'delivery';

/**
 * E-mail, in the platform console: which mail account or mail service carries ZestPoint's own mail (and who takes over when it fails), and what became of that mail. Administrators only.
 * Reading needs `platform.email.view`; every button that changes something needs `platform.email.manage`; the server checks both again on every call.
 */
@Component({
  selector: 'zp-platform-email',
  imports: [EmailProvidersComponent, EmailDeliveryComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-3">
      <h1 class="text-2xl font-bold" data-testid="email-title">E-mail</h1>
      <p class="text-sm text-ink/70" data-testid="email-help">
        This is where you choose how ZestPoint's own e-mail goes out: the replies to support tickets, the alerts, the notices to companies and the sign-in links. A <strong>provider</strong> is a mail account or a mail service.
        Add one, send yourself a test message, and make it <strong>primary</strong>; a second one can be the <strong>fallback</strong> that takes over when the primary cannot send.
        The passwords and keys you type are sealed and never shown again, only a mask. Changing which provider carries the mail asks for your password again and, after the first one, waits for another administrator.
        A company's own e-mail (its invitations and orders) is on that company's Messages screen.
      </p>
      @if (!canManage()) { <p class="sys-alert sys-alert-info mt-2" role="status" data-testid="email-readonly">You can look at this screen but not change anything: changing e-mail is for administrators.</p> }
    </div>

    <div class="mb-3 flex flex-wrap gap-1 border-b border-ink/15" role="tablist" aria-label="E-mail">
      <button type="button" role="tab" id="email-tab-providers" class="min-h-[2.75rem] rounded-t-lg px-4 py-2 font-medium" [class]="tab() === 'providers' ? 'border-b-2 border-primary bg-primary/10' : 'text-ink/80 hover:bg-ink/10'"
              [attr.aria-selected]="tab() === 'providers'" aria-controls="email-panel" data-testid="email-tab-providers" (click)="tab.set('providers')">Providers</button>
      <button type="button" role="tab" id="email-tab-delivery" class="min-h-[2.75rem] rounded-t-lg px-4 py-2 font-medium" [class]="tab() === 'delivery' ? 'border-b-2 border-primary bg-primary/10' : 'text-ink/80 hover:bg-ink/10'"
              [attr.aria-selected]="tab() === 'delivery'" aria-controls="email-panel" data-testid="email-tab-delivery" (click)="tab.set('delivery')">Delivery
        @if (deadTotal() > 0) { <span class="app-badge border border-danger/60 bg-danger/15 text-ink ml-1" data-testid="email-dead-badge" [attr.aria-label]="deadTotal() + ' messages gave up'">{{ deadTotal() }}</span> }</button>
    </div>

    <div id="email-panel" role="tabpanel" [attr.aria-labelledby]="'email-tab-' + tab()" class="space-y-4">
      @if (tab() === 'providers') { <zp-email-providers /> }
      @else { <zp-email-delivery [summary]="summary()" [loading]="summaryLoading()" [error]="summaryError()" (refresh)="loadSummary()" /> }
    </div>
  `
})
export class PlatformEmailComponent implements OnInit {
  private readonly api = inject(PlatformMessagingApi);
  private readonly platform = inject(PlatformAuthService);

  protected readonly canManage = computed(() => this.platform.can(PLATFORM_PERMISSIONS.EMAIL_MANAGE));
  protected readonly tab = signal<Tab>('providers');
  protected readonly summary = signal<DeliverySummaryDto | null>(null);
  protected readonly summaryLoading = signal(false);
  protected readonly summaryError = signal<string | null>(null);
  protected readonly deadTotal = computed(() => this.summary()?.deadLetters.total ?? 0);

  ngOnInit(): void { void this.loadSummary(); }

  protected async loadSummary(): Promise<void> {
    this.summaryLoading.set(true);
    this.summaryError.set(null);
    try { this.summary.set(await firstValueFrom(this.api.summary())); }
    catch (err) { this.summaryError.set(toApiError(err).message); }
    finally { this.summaryLoading.set(false); }
  }
}
