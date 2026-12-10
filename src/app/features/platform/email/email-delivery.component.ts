import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { DeliverySummaryDto } from '../../../core/models/platform-messaging.model';
import { EmailCompanyFailuresComponent } from './email-company-failures.component';
import { ROLE_TONE, ROLE_WORDS, toneClass, waitedWords } from './email-labels';
import { EmailNoticesComponent } from './email-notices.component';
import { EmailQueueComponent } from './email-queue.component';

/**
 * The Delivery tab of the E-mail screen: how much mail is waiting, sent and lost today, how much each provider has used of its day, ZestPoint's own queue, the companies' failed e-mails and the
 * notices that gave up. The counts come from the page (so the tab's badge and these tiles agree); each list reads and shows its own loading, empty and error states.
 */
@Component({
  selector: 'zp-email-delivery',
  imports: [DatePipe, EmailQueueComponent, EmailCompanyFailuresComponent, EmailNoticesComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (loading() && !summary()) { <p class="app-card text-sm" role="status" data-testid="email-summary-loading">Reading the counts...</p> }
    @else if (error()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="email-summary-error">{{ error() }} <button type="button" class="btn-outline ml-2 min-h-[2.75rem]" data-testid="email-summary-retry" (click)="refresh.emit()">Try again</button></p> }
    @else if (summary(); as s) {
      @if (!s.delivers) { <p class="sys-alert sys-alert-warning" role="status" data-testid="email-summary-not-delivering">This server cannot send mail right now, so what is waiting stays waiting. See the Providers tab.</p> }
      <section class="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Today in numbers" data-testid="email-tiles">
        <div class="app-card" data-testid="email-tile-waiting"><p class="text-xs font-medium uppercase tracking-wide text-ink/70">Waiting</p><p class="mt-1 text-2xl font-bold" data-testid="email-tile-waiting-count">{{ s.queue.queued }}</p>
          <p class="mt-1 text-xs text-ink/70" data-testid="email-tile-waiting-oldest">{{ s.queue.oldestDueAgeSeconds === null ? 'Nothing is waiting' : 'The oldest has waited ' + waited(s.queue.oldestDueAgeSeconds) }}</p></div>
        <div class="app-card" data-testid="email-tile-sent"><p class="text-xs font-medium uppercase tracking-wide text-ink/70">Accepted today</p><p class="mt-1 text-2xl font-bold" data-testid="email-tile-sent-count">{{ s.queue.sentToday }}</p>
          <p class="mt-1 text-xs text-ink/70">Messages a provider took</p></div>
        <div class="app-card" data-testid="email-tile-failed"><p class="text-xs font-medium uppercase tracking-wide text-ink/70">Refused or lost tries today</p><p class="mt-1 text-2xl font-bold" data-testid="email-tile-failed-count">{{ s.queue.failedAttemptsToday }}</p>
          <p class="mt-1 text-xs text-ink/70">Tries, not messages</p></div>
        <div class="app-card" data-testid="email-tile-dead"><p class="text-xs font-medium uppercase tracking-wide text-ink/70">Gave up</p><p class="mt-1 text-2xl font-bold" data-testid="email-tile-dead-count">{{ s.deadLetters.total }}</p>
          <p class="mt-1 text-xs text-ink/70">ZestPoint's {{ s.deadLetters.platformMessages }}, companies' {{ s.deadLetters.companyMessages }}, notices {{ s.deadLetters.notices }}</p></div>
      </section>

      @if (s.providers.length) {
        <section class="app-card" aria-label="Each provider today" data-testid="email-usage">
          <h2 class="mb-2 text-lg font-semibold">Each provider today</h2>
          <ul class="space-y-1 text-sm">
            @for (p of s.providers; track p.providerId) {
              <li [attr.data-testid]="'email-usage-' + p.slug" class="flex flex-wrap items-center gap-2">
                <strong>{{ p.name }}</strong> <span [class]="roleChip(p.role)">{{ roleWords(p.role) }}</span>
                <span>{{ p.acceptedToday }}@if (p.dailyCap !== null) { of {{ p.dailyCap }} }</span>
                <span class="text-ink/70">up to {{ p.ratePerMinute }} a minute</span>
                @if (p.circuitOpenUntilUtc) { <span class="app-badge border border-danger/60 bg-danger/15 text-ink">Paused until {{ p.circuitOpenUntilUtc | date: 'HH:mm' }}</span> }
              </li>
            }
          </ul>
        </section>
      }
    }

    <zp-email-queue (changed)="refresh.emit()" />
    <zp-email-company-failures (changed)="refresh.emit()" />
    <zp-email-notices (changed)="refresh.emit()" />
  `
})
export class EmailDeliveryComponent {
  readonly summary = input<DeliverySummaryDto | null>(null);
  readonly loading = input(false);
  readonly error = input<string | null>(null);
  readonly refresh = output<void>();

  protected waited(seconds: number): string { return waitedWords(seconds); }
  protected roleChip(r: 'None' | 'Primary' | 'Fallback'): string { return toneClass(ROLE_TONE[r]); }
  protected roleWords(r: 'None' | 'Primary' | 'Fallback'): string { return ROLE_WORDS[r]; }
}
