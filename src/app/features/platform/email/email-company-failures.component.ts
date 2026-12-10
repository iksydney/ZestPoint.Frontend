import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { CompanyFailuresDto, RequeueErrorClass } from '../../../core/models/platform-messaging.model';
import { PLATFORM_PERMISSIONS } from '../../../core/models/support.model';
import { toApiError } from '../../../core/services/api.util';
import { PlatformMessagingApi } from '../../../core/services/platform-messaging.services';
import { PlatformAuthService } from '../../../core/services/subscription.services';
import { EmailConfirmComponent } from './email-confirm.component';
import { errorClassWords } from './email-labels';

/**
 * The e-mails that companies' own Messages screens could not send, across every company: which company, what for, a masked address and why, never the contents. After a provider incident an
 * administrator can put the ones the providers caused back in the queue, for one company or for all, within a time window. The server asks for the password, puts back at most 500 at a time
 * and never an address that was refused, a message that is too old, or one that held a secret.
 */
@Component({
  selector: 'zp-email-company-failures',
  imports: [DatePipe, FormsModule, EmailConfirmComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="app-card space-y-3" aria-labelledby="email-cf-title" data-testid="email-company-failures">
      <h2 id="email-cf-title" class="text-lg font-semibold">Companies' failed e-mails</h2>
      <p class="text-sm text-ink/70">E-mails that a company's own Messages screen could not send (invitations, orders to suppliers, summaries). Only the company, the kind of message, a hidden address and the reason are shown here, never what was written.</p>
      @if (notice(); as n) { <p class="sys-alert" [class.sys-alert-success]="n.ok" [class.sys-alert-danger]="!n.ok" [attr.role]="n.ok ? 'status' : 'alert'" data-testid="email-cf-notice">{{ n.text }}@if (n.more) { <span class="block font-normal">{{ n.more }}</span> }</p> }
      @if (state() === 'loading') { <p role="status" class="text-sm" data-testid="email-cf-loading">Reading the companies' failed e-mails...</p> }
      @else if (state() === 'failed') { <p class="sys-alert sys-alert-danger" role="alert" data-testid="email-cf-error">{{ error() }} <button type="button" class="btn-outline ml-2 min-h-[2.75rem]" data-testid="email-cf-retry" (click)="load()">Try again</button></p> }
      @else if (data(); as d) {
        @if (d.total === 0) { <p class="text-sm" data-testid="email-cf-empty">No company has a failed e-mail. Good.</p> }
        @else {
          @if (d.truncated) { <p class="sys-alert sys-alert-warning" role="status" data-testid="email-cf-truncated">There are more failed e-mails than are listed here: the newest 2,000 are looked at.</p> }
          <div class="overflow-x-auto">
            <table class="app-table" data-testid="email-cf-groups">
              <caption class="text-left font-semibold">By company and reason ({{ d.total }} in all)</caption>
              <thead><tr><th scope="col">Company</th><th scope="col">Reason</th><th scope="col">How many</th><th scope="col">Oldest</th><th scope="col">Newest</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead>
              <tbody>
                @for (g of d.groups; track g.tenantId + g.errorClass) {
                  <tr [attr.data-testid]="'email-cf-group-' + g.tenantId + '-' + g.errorClass">
                    <td>{{ g.companyName }}</td><td>{{ words(g.errorClass) }}</td><td>{{ g.count }}</td>
                    <td class="whitespace-nowrap">{{ g.oldestUtc | date: 'd MMM, HH:mm' }}</td><td class="whitespace-nowrap">{{ g.newestUtc | date: 'd MMM, HH:mm' }}</td>
                    <td class="text-right">@if (canManage() && requeueable(g.errorClass)) { <button type="button" class="btn-outline min-h-[2.75rem]" [attr.data-testid]="'email-cf-requeue-company-' + g.tenantId" (click)="askRequeue(g.tenantId, g.companyName, g.errorClass)">Put back in the queue</button> }</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <div class="overflow-x-auto">
            <table class="app-table" data-testid="email-cf-items">
              <caption class="text-left font-semibold">The newest ones</caption>
              <thead><tr><th scope="col">When</th><th scope="col">Company</th><th scope="col">What</th><th scope="col">To</th><th scope="col">Why</th><th scope="col">Tries</th></tr></thead>
              <tbody>
                @for (i of d.items; track i.id) {
                  <tr [attr.data-testid]="'email-cf-row-' + i.id">
                    <td class="whitespace-nowrap">{{ (i.failedAtUtc ?? i.createdAtUtc) | date: 'd MMM, HH:mm' }}</td><td>{{ i.companyName }}</td><td>{{ i.template }}</td><td class="break-all">{{ i.to }}</td>
                    <td>{{ words(i.errorClass) }}@if (i.error) { <span class="block max-w-xs text-xs text-ink/70">{{ i.error }}</span> }</td><td>{{ i.attempts }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          @if (canManage()) { <button type="button" class="btn-primary min-h-[2.75rem]" data-testid="email-cf-requeue-all" (click)="askRequeue(null, null, 'provider')">Put the provider failures back in the queue</button> }
        }
      }
    </section>

    @if (asking(); as a) {
      <zp-email-confirm [open]="true" title="Put failed e-mails back in the queue?" [lines]="lines(a)" confirmLabel="Put them back" [busy]="busy()" [error]="requeueError()" [passwordError]="passwordError()"
        (confirmed)="requeue($event)" (closed)="asking.set(null)">
        <div class="grid gap-3 sm:grid-cols-2" data-testid="email-requeue-options">
          <div><label class="app-label" for="rq-class">Which failures</label>
            <select id="rq-class" class="app-input" data-testid="email-requeue-class" [ngModel]="errorClass()" (ngModelChange)="errorClass.set($event)">
              <option value="provider">The mail provider failed</option><option value="not-configured">E-mail was not set up</option></select></div>
          <div><label class="app-label" for="rq-from">Failed since (optional)</label><input id="rq-from" type="datetime-local" class="app-input" data-testid="email-requeue-from" [ngModel]="from()" (ngModelChange)="from.set($event)" /></div>
          <div><label class="app-label" for="rq-to">Failed before (optional)</label><input id="rq-to" type="datetime-local" class="app-input" data-testid="email-requeue-to" [ngModel]="to()" (ngModelChange)="to.set($event)" /></div>
        </div>
      </zp-email-confirm>
    }
  `
})
export class EmailCompanyFailuresComponent implements OnInit {
  private readonly api = inject(PlatformMessagingApi);
  private readonly platform = inject(PlatformAuthService);

  readonly changed = output<void>();

  protected readonly canManage = computed(() => this.platform.can(PLATFORM_PERMISSIONS.EMAIL_MANAGE));
  protected readonly state = signal<'loading' | 'ready' | 'failed'>('loading');
  protected readonly error = signal<string | null>(null);
  protected readonly data = signal<CompanyFailuresDto | null>(null);
  protected readonly notice = signal<{ ok: boolean; text: string; more: string | null } | null>(null);

  protected readonly asking = signal<{ tenantId: string | null; company: string | null } | null>(null);
  protected readonly errorClass = signal<RequeueErrorClass>('provider');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly busy = signal(false);
  protected readonly requeueError = signal<string | null>(null);
  protected readonly passwordError = signal<string | null>(null);

  ngOnInit(): void { void this.load(); }

  protected words(c: string): string { return errorClassWords(c); }
  protected requeueable(c: string): boolean { return c === 'provider' || c === 'not-configured'; }

  protected async load(): Promise<void> {
    this.state.set('loading');
    this.error.set(null);
    try { this.data.set(await firstValueFrom(this.api.companyFailures())); this.state.set('ready'); }
    catch (err) { this.error.set(toApiError(err).message); this.state.set('failed'); }
  }

  protected askRequeue(tenantId: string | null, company: string | null, errorClass: string): void {
    this.errorClass.set(errorClass === 'not-configured' ? 'not-configured' : 'provider');
    this.from.set('');
    this.to.set('');
    this.requeueError.set(null);
    this.passwordError.set(null);
    this.asking.set({ tenantId, company });
  }

  protected lines(a: { tenantId: string | null; company: string | null }): string[] {
    return [
      `${a.company ? `The failed e-mails of ${a.company}` : "The failed e-mails of every company"} that the chosen reason caused go back in the queue and are tried again, at most 500 at a time. An address that was refused, a message that is too old and a message that held a secret are never put back.`,
      'Each company\'s own audit log records it, and so does ZestPoint\'s.'
    ];
  }

  protected async requeue(password: string): Promise<void> {
    const a = this.asking();
    if (!a) return;
    this.busy.set(true);
    this.requeueError.set(null);
    this.passwordError.set(null);
    try {
      const said = await firstValueFrom(this.api.requeue({
        errorClass: this.errorClass(), tenantId: a.tenantId, password,
        fromUtc: this.from() ? new Date(this.from()).toISOString() : null, toUtc: this.to() ? new Date(this.to()).toISOString() : null
      }));
      const r = said.result;
      this.asking.set(null);
      this.notice.set({ ok: true, text: said.message ?? `${r.count} e-mail${r.count === 1 ? ' was' : 's were'} put back in the queue.`, more: r.companies.length ? r.companies.map((c) => `${c.companyName}: ${c.count}`).join('; ') : null });
      await this.load();
      this.changed.emit();
    } catch (err) {
      const e = toApiError(err);
      this.passwordError.set(e.field('password'));
      this.requeueError.set(e.field('password') ? null : e.message);
    } finally { this.busy.set(false); }
  }
}
