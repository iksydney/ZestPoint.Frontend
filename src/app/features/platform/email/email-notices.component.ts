import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, output, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { NoticeDeadLetterDto } from '../../../core/models/platform-messaging.model';
import { PLATFORM_PERMISSIONS } from '../../../core/models/support.model';
import { toApiError } from '../../../core/services/api.util';
import { PlatformMessagingApi } from '../../../core/services/platform-messaging.services';
import { PlatformAuthService } from '../../../core/services/subscription.services';
import { ConfirmService } from '../../../shared/ui/feedback';

/**
 * The notices to companies (a plan about to run out, a payment overdue) that used up all their tries and were never delivered. They used to stop in silence. Retry gives one more round of tries;
 * Dismiss says it is no longer needed and hides it (the audit trail keeps who did it).
 */
@Component({
  selector: 'zp-email-notices',
  imports: [DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="app-card space-y-3" aria-labelledby="email-notices-title" data-testid="email-notices">
      <h2 id="email-notices-title" class="text-lg font-semibold">Notices that gave up</h2>
      <p class="text-sm text-ink/70">Notices to companies (about their plan or their payments) that were tried the most times allowed and never went. Try again gives them another round; Dismiss hides one that is no longer needed.</p>
      @if (notice(); as n) { <p class="sys-alert" [class.sys-alert-success]="n.ok" [class.sys-alert-danger]="!n.ok" [attr.role]="n.ok ? 'status' : 'alert'" data-testid="email-notices-notice">{{ n.text }}</p> }
      @if (state() === 'loading') { <p role="status" class="text-sm" data-testid="email-notices-loading">Reading the notices...</p> }
      @else if (state() === 'failed') { <p class="sys-alert sys-alert-danger" role="alert" data-testid="email-notices-error">{{ error() }} <button type="button" class="btn-outline ml-2 min-h-[2.75rem]" data-testid="email-notices-retry" (click)="load()">Try again</button></p> }
      @else if (rows().length === 0) { <p class="text-sm" data-testid="email-notices-empty">No notice has given up.</p> }
      @else {
        <div class="overflow-x-auto">
          <table class="app-table" data-testid="email-notices-table">
            <caption class="sr-only">Notices that gave up</caption>
            <thead><tr><th scope="col">Company</th><th scope="col">Notice</th><th scope="col">Tries</th><th scope="col">Last problem</th><th scope="col">Written</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead>
            <tbody>
              @for (n of rows(); track n.id) {
                <tr [attr.data-testid]="'email-notice-row-' + n.id">
                  <td>{{ n.companyName }}</td><td>{{ n.title ?? n.type }}<span class="block text-xs text-ink/70">{{ n.type }}</span></td><td>{{ n.attempts }}</td>
                  <td class="max-w-xs text-xs">{{ n.lastError ?? 'No reason was kept.' }}</td><td class="whitespace-nowrap">{{ n.createdAtUtc | date: 'd MMM, HH:mm' }}</td>
                  <td class="whitespace-nowrap text-right">
                    @if (canManage()) {
                      <button type="button" class="btn-outline min-h-[2.75rem]" [attr.data-testid]="'email-notice-retry-' + n.id" [disabled]="acting() === n.id" (click)="retry(n)">Try again</button>
                      <button type="button" class="btn-ghost min-h-[2.75rem]" [attr.data-testid]="'email-notice-dismiss-' + n.id" [disabled]="acting() === n.id" (click)="dismiss(n)">Dismiss</button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </section>
  `
})
export class EmailNoticesComponent implements OnInit {
  private readonly api = inject(PlatformMessagingApi);
  private readonly platform = inject(PlatformAuthService);
  private readonly confirm = inject(ConfirmService);

  readonly changed = output<void>();

  protected readonly canManage = computed(() => this.platform.can(PLATFORM_PERMISSIONS.EMAIL_MANAGE));
  protected readonly state = signal<'loading' | 'ready' | 'failed'>('loading');
  protected readonly error = signal<string | null>(null);
  protected readonly rows = signal<readonly NoticeDeadLetterDto[]>([]);
  protected readonly acting = signal<string | null>(null);
  protected readonly notice = signal<{ ok: boolean; text: string } | null>(null);

  ngOnInit(): void { void this.load(); }

  protected async load(): Promise<void> {
    this.state.set('loading');
    this.error.set(null);
    try { this.rows.set(await firstValueFrom(this.api.noticeDeadLetters())); this.state.set('ready'); }
    catch (err) { this.error.set(toApiError(err).message); this.state.set('failed'); }
  }

  protected async retry(n: NoticeDeadLetterDto): Promise<void> {
    await this.run(n, () => this.api.retryNotice(n.id), `The notice to ${n.companyName} will be tried again.`);
  }

  protected async dismiss(n: NoticeDeadLetterDto): Promise<void> {
    if (!(await this.confirm.ask({ title: 'Dismiss this notice?', message: `${n.title ?? n.type} for ${n.companyName} is hidden and will not be tried again.`, confirmLabel: 'Dismiss it' }))) return;
    await this.run(n, () => this.api.dismissNotice(n.id), `The notice to ${n.companyName} was dismissed.`);
  }

  private async run(n: NoticeDeadLetterDto, call: () => ReturnType<PlatformMessagingApi['retryNotice']>, done: string): Promise<void> {
    this.acting.set(n.id);
    this.notice.set(null);
    try { const said = await firstValueFrom(call()); this.notice.set({ ok: true, text: said.message ?? done }); }
    catch (err) { this.notice.set({ ok: false, text: toApiError(err).message }); }
    finally { this.acting.set(null); }
    await this.load();
    this.changed.emit();
  }
}
