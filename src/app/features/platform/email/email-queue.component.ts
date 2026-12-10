import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { DeliveryMessageDetailDto, DeliveryMessageDto, PlatformMessageStatus } from '../../../core/models/platform-messaging.model';
import { PLATFORM_PERMISSIONS } from '../../../core/models/support.model';
import { toApiError } from '../../../core/services/api.util';
import { PlatformMessagingApi } from '../../../core/services/platform-messaging.services';
import { PlatformAuthService } from '../../../core/services/subscription.services';
import { ConfirmService, DialogComponent } from '../../../shared/ui/feedback';
import { MAIL_KINDS, MESSAGE_STATUS_TONE, MESSAGE_STATUS_WORDS, OUTCOME_WORDS, mailKindWords, toneClass } from './email-labels';

const PAGE_SIZE = 25;

/**
 * ZestPoint's own mail queue (replies to tickets, alerts, sign-in links, notices to companies): what is waiting, what was sent and what gave up, with the addresses masked. A row opens to every try
 * that was made. Resend and Cancel are for an operator who may manage e-mail; a message that held a secret (a link or a PIN) shows no contents and cannot be sent again.
 */
@Component({
  selector: 'zp-email-queue',
  imports: [DatePipe, FormsModule, DialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="app-card space-y-3" aria-labelledby="email-queue-title" data-testid="email-queue">
      <h2 id="email-queue-title" class="text-lg font-semibold">ZestPoint's own mail</h2>
      <p class="text-sm text-ink/70">Replies to support tickets, alerts and the other mail ZestPoint sends for itself. A company's own mail (invitations, purchase orders) is on that company's Messages screen and is listed further down only when it failed.</p>
      @if (notice(); as n) { <p class="sys-alert" [class.sys-alert-success]="n.ok" [class.sys-alert-danger]="!n.ok" [attr.role]="n.ok ? 'status' : 'alert'" data-testid="email-queue-notice">{{ n.text }}</p> }
      <div class="flex flex-wrap items-end gap-3">
        <div><label class="app-label" for="eq-status">How it went</label>
          <select id="eq-status" class="app-input w-auto" data-testid="email-queue-status" [ngModel]="status()" (ngModelChange)="status.set($event); reload(1)">
            <option value="">Any</option><option value="Queued">Waiting</option><option value="Sent">Sent</option><option value="Failed">Gave up</option><option value="Cancelled">Cancelled</option></select></div>
        <div><label class="app-label" for="eq-kind">What it was</label>
          <select id="eq-kind" class="app-input w-auto" data-testid="email-queue-kind" [ngModel]="kind()" (ngModelChange)="kind.set($event); reload(1)">
            <option value="">Anything</option>@for (k of kinds; track k) { <option [value]="k">{{ kindWords(k) }}</option> }</select></div>
        <button type="button" class="btn-outline min-h-[2.75rem]" data-testid="email-queue-refresh" [disabled]="loading()" (click)="reload(page())">Refresh</button>
      </div>

      @if (error()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="email-queue-error">{{ error() }} <button type="button" class="btn-outline ml-2 min-h-[2.75rem]" data-testid="email-queue-retry" (click)="reload(page())">Try again</button></p> }
      <div class="overflow-x-auto">
        <table class="app-table" data-testid="email-queue-table">
          <caption class="sr-only">ZestPoint's own mail</caption>
          <thead><tr><th scope="col">When</th><th scope="col">What</th><th scope="col">To</th><th scope="col">How it went</th><th scope="col">Tries</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead>
          <tbody>
            @for (m of rows(); track m.id) {
              <tr [attr.data-testid]="'email-queue-row-' + m.id" [attr.data-status]="m.status" [attr.data-kind]="m.kind">
                <td class="whitespace-nowrap">{{ m.createdAtUtc | date: 'd MMM, HH:mm' }}</td>
                <td>{{ kindWords(m.kind) }}@if (m.companyName) { <span class="block text-xs text-ink/70">{{ m.companyName }}</span> }</td>
                <td class="break-all">{{ m.to }}</td>
                <td><span [class]="chip(m)" [attr.data-testid]="'email-queue-status-' + m.id">{{ statusWords(m) }}</span>
                  @if (m.status === 'Sent' && m.providerName) { <span class="block text-xs text-ink/70">through {{ m.providerName }}</span> }
                  @if (m.lastError && m.status !== 'Sent') { <span class="mt-1 block max-w-xs text-xs text-ink/80">{{ m.lastError }}</span> }
                  @if (m.status === 'Queued' && m.attempts > 0) { <span class="mt-1 block text-xs text-ink/70">Next try about {{ m.availableAtUtc | date: 'HH:mm' }}</span> }</td>
                <td>{{ m.attempts }}</td>
                <td class="whitespace-nowrap text-right">
                  <button type="button" class="btn-ghost min-h-[2.75rem]" [attr.data-testid]="'email-queue-open-' + m.id" (click)="open(m)">Details</button>
                  @if (canManage() && m.canResend) { <button type="button" class="btn-outline min-h-[2.75rem]" [attr.data-testid]="'email-queue-resend-' + m.id" [disabled]="acting() === m.id" (click)="resend(m)">Send again</button> }
                  @if (canManage() && m.canCancel) { <button type="button" class="btn-ghost min-h-[2.75rem]" [attr.data-testid]="'email-queue-cancel-' + m.id" [disabled]="acting() === m.id" (click)="cancel(m)">Cancel</button> }
                </td>
              </tr>
            } @empty {
              <tr><td colspan="6" class="py-8 text-center text-ink/70" data-testid="email-queue-empty">{{ loading() ? 'Reading the queue...' : 'Nothing matches. ZestPoint has not sent any mail of its own that fits this.' }}</td></tr>
            }
          </tbody>
        </table>
      </div>
      <div class="flex items-center justify-between text-sm text-ink/80">
        <span data-testid="email-queue-count">{{ total() === 0 ? '' : 'Showing ' + first() + '-' + last() + ' of ' + total() }}</span>
        <span class="flex gap-2">
          <button type="button" class="btn-outline min-h-[2.75rem] px-3" [disabled]="page() <= 1 || loading()" (click)="reload(page() - 1)">Previous</button>
          <button type="button" class="btn-outline min-h-[2.75rem] px-3" [disabled]="last() >= total() || loading()" (click)="reload(page() + 1)">Next</button>
        </span>
      </div>
    </section>

    <zp-dialog [open]="!!detail() || detailLoading() || !!detailError()" title="Message details" [wide]="true" (closed)="closeDetail()">
      <div class="space-y-3 text-sm" data-testid="email-queue-detail">
        @if (detailLoading()) { <p role="status">Reading the message...</p> }
        @if (detailError()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="email-queue-detail-error">{{ detailError() }}</p> }
        @if (detail(); as d) {
          <dl class="grid gap-x-4 gap-y-1 sm:grid-cols-[10rem_1fr]">
            <dt class="text-ink/70">What it was</dt><dd>{{ kindWords(d.message.kind) }}</dd>
            <dt class="text-ink/70">To</dt><dd class="break-all">{{ d.message.to }}@if (d.message.companyName) { <span class="text-ink/70"> ({{ d.message.companyName }})</span> }</dd>
            <dt class="text-ink/70">How it went</dt><dd><span [class]="chip(d.message)">{{ statusWords(d.message) }}</span>@if (d.message.providerName) { <span class="ml-1 text-ink/70">through {{ d.message.providerName }}</span> }</dd>
            <dt class="text-ink/70">Written</dt><dd>{{ d.message.createdAtUtc | date: 'd MMM yyyy, HH:mm' }}</dd>
            @if (d.message.sentAtUtc) { <dt class="text-ink/70">Accepted by the provider</dt><dd>{{ d.message.sentAtUtc | date: 'd MMM yyyy, HH:mm' }}</dd> }
            @if (d.message.expiresAtUtc) { <dt class="text-ink/70">Too old to send after</dt><dd>{{ d.message.expiresAtUtc | date: 'd MMM yyyy, HH:mm' }}</dd> }
            <dt class="text-ink/70">Tries</dt><dd>{{ d.message.attempts }}@if (d.message.inFlight) { (being sent now) }</dd>
            <dt class="text-ink/70">Priority</dt><dd>{{ d.message.priority }}</dd>
            @if (d.message.lastError) { <dt class="text-ink/70">Last problem</dt><dd data-testid="email-queue-detail-error-text">{{ d.message.lastError }}</dd> }
          </dl>
          @if (d.message.sensitive) { <p class="sys-alert sys-alert-info" role="status" data-testid="email-queue-detail-sensitive">It held a secret (a link or a PIN), so its contents are not kept or shown and it cannot be sent again. Ask the person to start again.</p> }
          @else if (d.body !== null) {
            <div><p class="app-label">Subject</p><p data-testid="email-queue-detail-subject">{{ d.subject }}</p></div>
            <div><p class="app-label">Contents (shown as plain text)</p><pre class="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-ink/5 p-2 text-xs" data-testid="email-queue-detail-body">{{ d.body }}</pre></div>
          }
          <div class="overflow-x-auto">
            <table class="app-table" data-testid="email-queue-attempts">
              <caption class="text-left font-semibold">Every try</caption>
              <thead><tr><th scope="col">When</th><th scope="col">Provider</th><th scope="col">Result</th><th scope="col">What it said</th><th scope="col">Took</th></tr></thead>
              <tbody>
                @for (a of d.attempts; track $index) {
                  <tr [attr.data-testid]="'email-queue-attempt-' + $index">
                    <td class="whitespace-nowrap">{{ a.atUtc | date: 'd MMM, HH:mm:ss' }}</td><td>{{ a.providerName ?? '-' }}</td><td>{{ outcomeWords(a.outcome) }}</td>
                    <td>{{ a.detail ?? '' }}@if (a.errorCode) { <span class="text-xs text-ink/70"> ({{ a.errorCode }})</span> }</td><td>{{ a.durationMs }} ms</td>
                  </tr>
                } @empty { <tr><td colspan="5" class="py-3 text-center text-ink/70">No try has been made yet.</td></tr> }
              </tbody>
            </table>
          </div>
        }
      </div>
    </zp-dialog>
  `
})
export class EmailQueueComponent implements OnInit {
  private readonly api = inject(PlatformMessagingApi);
  private readonly platform = inject(PlatformAuthService);
  private readonly confirm = inject(ConfirmService);

  /** Something changed here (a message was sent again or cancelled): the page asks for its counts again. */
  readonly changed = output<void>();

  protected readonly kinds = MAIL_KINDS;
  protected readonly canManage = computed(() => this.platform.can(PLATFORM_PERMISSIONS.EMAIL_MANAGE));
  protected readonly status = signal<PlatformMessageStatus | ''>('');
  protected readonly kind = signal('');
  protected readonly rows = signal<readonly DeliveryMessageDto[]>([]);
  protected readonly total = signal(0);
  protected readonly page = signal(1);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly acting = signal<string | null>(null);
  protected readonly notice = signal<{ ok: boolean; text: string } | null>(null);
  protected readonly detail = signal<DeliveryMessageDetailDto | null>(null);
  protected readonly detailLoading = signal(false);
  protected readonly detailError = signal<string | null>(null);

  protected readonly first = computed(() => (this.page() - 1) * PAGE_SIZE + 1);
  protected readonly last = computed(() => Math.min(this.page() * PAGE_SIZE, this.total()));

  ngOnInit(): void { void this.reload(1); }

  protected kindWords(k: string): string { return mailKindWords(k); }
  protected statusWords(m: DeliveryMessageDto): string { return MESSAGE_STATUS_WORDS[m.status]; }
  protected chip(m: DeliveryMessageDto): string { return toneClass(MESSAGE_STATUS_TONE[m.status]); }
  protected outcomeWords(o: keyof typeof OUTCOME_WORDS): string { return OUTCOME_WORDS[o]; }

  protected async reload(page: number): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const r = await firstValueFrom(this.api.messages({ status: this.status(), kind: this.kind(), page, pageSize: PAGE_SIZE }));
      this.rows.set(r.items);
      this.total.set(r.total);
      this.page.set(r.page);
    } catch (err) { this.error.set(toApiError(err).message); } finally { this.loading.set(false); }
  }

  protected async open(m: DeliveryMessageDto): Promise<void> {
    this.detail.set(null);
    this.detailError.set(null);
    this.detailLoading.set(true);
    try { this.detail.set(await firstValueFrom(this.api.message(m.id))); } catch (err) { this.detailError.set(toApiError(err).message); } finally { this.detailLoading.set(false); }
  }

  protected closeDetail(): void { this.detail.set(null); this.detailError.set(null); this.detailLoading.set(false); }

  protected async resend(m: DeliveryMessageDto): Promise<void> {
    this.acting.set(m.id);
    this.notice.set(null);
    try {
      const said = await firstValueFrom(this.api.resend(m.id));
      this.notice.set({ ok: true, text: said.message ?? 'The message is back in the queue.' });
    } catch (err) { this.notice.set({ ok: false, text: toApiError(err).message }); } finally { this.acting.set(null); }
    await this.reload(this.page());
    this.changed.emit();
  }

  protected async cancel(m: DeliveryMessageDto): Promise<void> {
    if (!(await this.confirm.ask({ title: 'Cancel this message?', message: `It will not be sent.\n\n${this.kindWords(m.kind)} to ${m.to}.`, confirmLabel: 'Cancel the message', danger: true }))) return;
    this.acting.set(m.id);
    this.notice.set(null);
    try {
      const said = await firstValueFrom(this.api.cancelMessage(m.id));
      this.notice.set({ ok: true, text: said.message ?? 'The message was cancelled.' });
    } catch (err) { this.notice.set({ ok: false, text: toApiError(err).message }); } finally { this.acting.set(null); }
    await this.reload(this.page());
    this.changed.emit();
  }
}
