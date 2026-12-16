import { DatePipe, DecimalPipe, formatDate } from '@angular/common';
import { ChangeDetectionStrategy, Component, LOCALE_ID, OnInit, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { MessageChannel, MessageChannelStateDto, MessageLogDto, MessageStatus, MessageUsageDto, PushPhoneDto } from '../../core/models/messaging.model';
import { toApiError } from '../../core/services/api.util';
import { MessagesApi } from '../../core/services/messages.service';
import { NoticesStore } from '../../core/services/notices.store';
import { StatusBadgeComponent } from '../../shared/ui/ui-kit.components';

const PAGE = 25;

/**
 * Messages (the Messaging module): what the system has sent to people and how each message went, which ways of sending work on this server today, what is
 * left of the plan's paid messages (SMS and WhatsApp), a test to yourself on any channel, and another try for a message that failed. Nothing here is
 * pretended: a channel that is not set up says so, and a message that cannot go stays in the list with its reason.
 */
@Component({
    selector: 'zp-messages',
    imports: [DatePipe, DecimalPipe, StatusBadgeComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="mb-3">
      <h1 class="text-2xl font-bold" data-testid="msg-title">Messages</h1>
      <p class="mt-1 max-w-3xl text-sm text-ink/80">What the system has sent to your people, in the app and by e-mail, SMS or WhatsApp, and whether it arrived. A message that could not be sent stays here with the reason.</p>
    </div>

    @if (error()) {
      <div class="sys-alert sys-alert-danger mb-3 flex flex-wrap items-center justify-between gap-2" role="alert" data-testid="msg-error"><span>{{ error() }}</span><button type="button" class="btn-outline px-2 py-1 text-sm" (click)="reload()">Try again</button></div>
    }

    @if (usage(); as u) {
      <section class="app-card mb-4" aria-label="Paid messages" data-testid="msg-usage">
        <h2 class="mb-1 text-base font-semibold">Paid messages this month</h2>
        @if (u.allowance !== null) {
          <p class="text-sm" data-testid="msg-usage-text"><strong>{{ u.used | number }}</strong> of {{ u.allowance | number }} SMS and WhatsApp messages used, <strong>{{ u.remaining | number }}</strong> left. Beyond that they go by e-mail, and you are told once.</p>
          <div class="mt-2 h-2 max-w-md rounded bg-ink/10" aria-hidden="true"><div class="h-2 rounded bg-primary" [style.width.%]="usedPercent()"></div></div>
        } @else {
          <p class="text-sm" data-testid="msg-usage-text">Your plan includes no SMS or WhatsApp messages, so anything meant for them goes by e-mail instead. Ask your ZestPoint contact if you want them.</p>
        }
      </section>

      <section class="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Ways of sending" data-testid="msg-channels">
        @for (c of u.channels; track c.channel) {
          <div class="app-card" [attr.data-testid]="'msg-channel-' + c.label">
            <div class="flex items-start justify-between gap-2">
              <h3 class="text-sm font-semibold">{{ c.label }}</h3>
              <zp-status-badge [tone]="c.configured ? 'success' : 'warning'">{{ c.configured ? 'Ready' : 'Not set up' }}</zp-status-badge>
            </div>
            <p class="mt-1 min-h-[2.5rem] text-xs text-ink/70">{{ c.configured ? (c.paid ? 'Counts against the paid messages of your plan.' : 'Free with your plan.') : c.note }}</p>
            <button type="button" class="btn-outline mt-2 w-full px-2 py-1 text-sm" [attr.data-testid]="'msg-test-' + c.channel" [disabled]="testing() !== null" (click)="test(c)">{{ testing() === c.channel ? 'Sending...' : 'Send a test to me' }}</button>
          </div>
        }
      </section>
    }

    <section class="app-card mb-4" aria-label="Phones that can receive notifications" data-testid="msg-phones">
      <h2 class="text-lg font-semibold">Phones that can receive notifications</h2>
      <p class="mb-2 text-sm text-ink/70">Every phone that is signed in to the ZestPoint app. A phone that cannot receive notifications has not given the server its notification address: the person said no in the phone's settings, the phone has no Google services, or it had no signal when they signed in. Opening the bell in the app on that phone tries again. Nothing here shows the phone's notification address.</p>
      @if (phonesError()) { <p class="text-sm text-ink/70" data-testid="msg-phones-error">{{ phonesError() }}</p> }
      @else if (phones().length === 0) { <p class="text-sm" data-testid="msg-phones-empty">No phone is signed in to the app.</p> }
      @else {
        <div class="overflow-x-auto">
          <table class="app-table" data-testid="msg-phones-table">
            <caption class="sr-only">Phones signed in to the app</caption>
            <thead><tr><th scope="col">Person</th><th scope="col">Phone</th><th scope="col">App</th><th scope="col">Notifications</th><th scope="col">Last used</th></tr></thead>
            <tbody>
              @for (ph of phones(); track $index) {
                <tr [attr.data-testid]="'msg-phone-' + ph.person + '-' + ph.phone" [attr.data-can-receive]="ph.canReceive">
                  <td>{{ ph.person }}</td>
                  <td>{{ ph.phone }}<span class="block text-xs text-ink/70">{{ ph.platform }}</span></td>
                  <td>{{ ph.appVersion ?? '-' }}</td>
                  <td><zp-status-badge [tone]="ph.canReceive ? 'success' : 'warning'">{{ ph.canReceive ? 'On' : 'Off' }}</zp-status-badge></td>
                  <td>{{ ph.lastUsedAtUtc | date: 'medium' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </section>

    @if (result(); as r) {
      <p class="sys-alert mb-4" [class.sys-alert-info]="r.status !== 'Failed'" [class.sys-alert-danger]="r.status === 'Failed'" role="status" data-testid="msg-test-result">
        <strong>{{ r.status === 'Failed' ? 'The test did not go: ' : r.status === 'Queued' ? 'The test is on its way. ' : 'The test went. ' }}</strong>{{ r.error ?? r.note ?? (r.channel === 'InApp' ? 'Look in the notices bell at the top.' : r.channel === 'Push' ? 'Look at the phone you are signed in on.' : 'Check the inbox of the address on file.') }}
      </p>
    }

    <form class="app-card mb-3 flex flex-wrap items-end gap-3" (submit)="$event.preventDefault(); reload(1)" aria-label="Filter messages">
      <div><label class="app-label" for="msg-channel">Way of sending</label>
        <select id="msg-channel" class="app-input" data-testid="msg-filter-channel" (change)="channel.set($any($event.target).value)">
          <option value="" [selected]="!channel()">All</option><option value="InApp" [selected]="channel() === 'InApp'">In the app</option><option value="Email" [selected]="channel() === 'Email'">E-mail</option>
          <option value="Sms" [selected]="channel() === 'Sms'">SMS</option><option value="WhatsApp" [selected]="channel() === 'WhatsApp'">WhatsApp</option><option value="Push" [selected]="channel() === 'Push'">Push to phones</option></select></div>
      <div><label class="app-label" for="msg-status">How it went</label>
        <select id="msg-status" class="app-input" data-testid="msg-filter-status" (change)="status.set($any($event.target).value)">
          <option value="" [selected]="!status()">All</option><option value="Sent" [selected]="status() === 'Sent'">Sent</option><option value="Queued" [selected]="status() === 'Queued'">Waiting to be sent</option>
          <option value="Failed" [selected]="status() === 'Failed'">Failed</option></select></div>
      <button type="submit" class="btn-primary" data-testid="msg-apply" [disabled]="loading()">Apply</button>
    </form>

    <div class="app-card overflow-x-auto p-0">
      <table class="app-table" data-testid="msg-table">
        <caption class="sr-only">Messages</caption>
        <thead><tr><th>When</th><th>Way</th><th>To</th><th>About</th><th>How it went</th><th></th></tr></thead>
        <tbody>
          @for (m of rows(); track m.id) {
            <tr [attr.data-testid]="'msg-row-' + m.subject" [attr.data-status]="m.status">
              <td class="whitespace-nowrap text-sm">{{ m.createdAtUtc | date: 'd MMM, HH:mm' }}</td>
              <td class="text-sm">{{ label(m.channel) }}@if (m.paid) { <span class="app-badge app-badge-primary ml-1">paid</span> }</td>
              <td class="text-sm">{{ m.toName ?? '' }}@if (m.to) { <span class="block text-xs text-ink/60">{{ m.to }}</span> }</td>
              <td class="text-sm">{{ m.subject }}</td>
              <td class="text-sm">
                <zp-status-badge [tone]="m.status === 'Sent' ? 'success' : m.status === 'Failed' ? 'danger' : 'warning'">{{ m.status === 'Queued' ? 'Waiting' : m.status }}</zp-status-badge>
                @if (m.error) { <span class="mt-1 block max-w-xs text-xs text-ink/80" data-testid="msg-error-text">{{ m.error }}</span> }
                @if (m.note) { <span class="mt-1 block max-w-xs text-xs text-ink/70">{{ m.note }}</span> }
                @if (m.status === 'Queued' && m.channel === 'Email' && m.attempts > 0) { <span class="mt-1 block max-w-xs text-xs text-ink/80" data-testid="msg-tries-note">Tried {{ m.attempts === 1 ? 'once' : m.attempts + ' times' }}. @if (nextTry(m); as when) { {{ when }}, and a little later each time after that. } @else { It is tried again by itself, a little later each time. } If it still cannot go, it stops and waits here with Try again.</span> }
              </td>
              <td class="text-right">@if (m.status === 'Failed' && (m.to || m.channel === 'Push')) { <button type="button" class="btn-outline px-2 py-1 text-sm" [attr.data-testid]="'msg-retry-' + m.subject" [disabled]="retrying() === m.id" (click)="retry(m)">Try again</button> }</td>
            </tr>
          } @empty { <tr><td colspan="6" class="py-8 text-center text-ink/70" data-testid="msg-empty">{{ loading() ? 'Loading...' : 'No messages yet.' }}</td></tr> }
        </tbody>
      </table>
    </div>
    <div class="mt-3 flex items-center justify-between text-sm text-ink/80">
      <span data-testid="msg-count">{{ total() === 0 ? '' : 'Showing ' + first() + '-' + last() + ' of ' + total() }}</span>
      <span class="flex gap-2"><button type="button" class="btn-outline px-2 py-1" [disabled]="page() <= 1 || loading()" (click)="reload(page() - 1)">Previous</button><button type="button" class="btn-outline px-2 py-1" [disabled]="last() >= total() || loading()" (click)="reload(page() + 1)">Next</button></span>
    </div>
  `
})
export class MessagesComponent implements OnInit {
  private readonly api = inject(MessagesApi);
  private readonly notices = inject(NoticesStore);
  private readonly locale = inject(LOCALE_ID);

  protected readonly usage = signal<MessageUsageDto | null>(null);
  protected readonly rows = signal<readonly MessageLogDto[]>([]);
  protected readonly total = signal(0);
  protected readonly page = signal(1);
  protected readonly channel = signal<MessageChannel | ''>('');
  protected readonly status = signal<MessageStatus | ''>('');
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly testing = signal<MessageChannel | null>(null);
  protected readonly retrying = signal<string | null>(null);
  protected readonly result = signal<MessageLogDto | null>(null);
  protected readonly phones = signal<readonly PushPhoneDto[]>([]);
  protected readonly phonesError = signal<string | null>(null);

  protected readonly first = computed(() => (this.total() === 0 ? 0 : (this.page() - 1) * PAGE + 1));
  protected readonly last = computed(() => Math.min(this.total(), this.page() * PAGE));
  protected readonly usedPercent = computed(() => {
    const u = this.usage();
    return u?.allowance ? Math.min(100, Math.round((u.used / u.allowance) * 100)) : 0;
  });

  ngOnInit(): void { void this.reload(1); }

  /**
   * When a waiting message that has been tried will be tried again, in the person's own time: "Will try again at 14:35", with the day when it is not today, and "It is due to be tried again any moment now"
   * when that time has come and the server has not yet run it. Null when the server sent no time (an older server, or a message that was never tried): the note then promises none.
   */
  protected nextTry(m: MessageLogDto): string | null {
    if (!m.nextTryAtUtc) return null;
    const at = new Date(m.nextTryAtUtc);
    if (Number.isNaN(at.getTime())) return null;
    if (at.getTime() <= Date.now()) return 'It is due to be tried again any moment now';
    const today = new Date();
    const sameDay = at.getFullYear() === today.getFullYear() && at.getMonth() === today.getMonth() && at.getDate() === today.getDate();
    return `Will try again at ${formatDate(at, sameDay ? 'HH:mm' : 'd MMM, HH:mm', this.locale)}`;
  }

  protected label(c: MessageChannel): string { return c === 'InApp' ? 'In the app' : c === 'Email' ? 'E-mail' : c === 'Sms' ? 'SMS' : c === 'Push' ? 'Push to phones' : 'WhatsApp'; }

  protected async reload(page = this.page()): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const [usage, list] = await Promise.all([
        firstValueFrom(this.api.usage()),
        firstValueFrom(this.api.list({ channel: this.channel(), status: this.status(), page, pageSize: PAGE }))
      ]);
      this.usage.set(usage);
      this.rows.set(list.items);
      this.total.set(list.total);
      this.page.set(list.page);
    } catch (err) {
      this.error.set(toApiError(err).message);
    } finally {
      this.loading.set(false);
    }
    await this.loadPhones();
  }

  /** The list of phones is read on its own: if it cannot be, the rest of the screen still works and this part says so. */
  private async loadPhones(): Promise<void> {
    try {
      this.phones.set(await firstValueFrom(this.api.pushPhones()));
      this.phonesError.set(null);
    } catch (err) {
      this.phonesError.set(toApiError(err).message);
    }
  }

  protected async test(c: MessageChannelStateDto): Promise<void> {
    this.testing.set(c.channel);
    this.result.set(null);
    try {
      this.result.set(await firstValueFrom(this.api.test(c.channel)));
      void this.notices.refresh();
    } catch (err) {
      this.error.set(toApiError(err).message);
    } finally {
      this.testing.set(null);
    }
    await this.reload(1);
  }

  protected async retry(m: MessageLogDto): Promise<void> {
    this.retrying.set(m.id);
    try {
      this.result.set(await firstValueFrom(this.api.retry(m.id)));
    } catch (err) {
      this.error.set(toApiError(err).message);
    } finally {
      this.retrying.set(null);
    }
    await this.reload();
  }
}
