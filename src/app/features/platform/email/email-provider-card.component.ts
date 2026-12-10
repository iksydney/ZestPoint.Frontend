import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ProviderDto, ProviderTestResultDto } from '../../../core/models/platform-messaging.model';
import { ROLE_TONE, ROLE_WORDS, SOURCE_TONE, SOURCE_WORDS, STATE_TONE, STATE_WORDS, testWords, toneClass } from './email-labels';

export type ProviderAction = 'test' | 'edit' | 'activate' | 'fallback' | 'disable' | 'enable' | 'delete';

/**
 * One mail provider: its name, whether it carries mail now, whether it has passed a test with its present settings, what it is allowed to send today, each of its settings with the place it
 * comes from (a secret shows only its mask), and the buttons. A button that changes anything is drawn only for an operator who may manage e-mail; the server decides again on every call.
 */
@Component({
  selector: 'zp-email-provider-card',
  imports: [DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let p = provider();
    <article class="app-card space-y-3" [attr.data-testid]="'email-provider-' + p.slug" [attr.data-role]="p.role" [attr.data-state]="p.state" [attr.aria-label]="p.name">
      <header class="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 class="text-base font-semibold" [attr.data-testid]="'email-name-' + p.slug">{{ p.name }}</h3>
          <p class="text-xs text-ink/70">{{ p.kindLabel }}@if (p.origin === 'Host') { &middot; made from the server's own settings }</p>
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          <span [class]="roleChip()" [attr.data-testid]="'email-role-' + p.slug">{{ roleWords() }}</span>
          <span [class]="stateChip()" [attr.data-testid]="'email-state-' + p.slug">{{ stateText() }}</span>
          @if (!p.isReal) { <span class="app-badge bg-ink/10 text-ink" [attr.data-testid]="'email-notreal-' + p.slug">Keeps mail on this server</span> }
          @if (p.hasPendingChange) { <span class="app-badge border border-warning/60 bg-warning/15 text-ink" [attr.data-testid]="'email-pending-' + p.slug">A change is waiting</span> }
        </div>
      </header>

      <p class="text-sm" [attr.data-testid]="'email-usage-' + p.slug">
        Today {{ p.acceptedToday }}@if (p.dailyCap !== null) { of {{ p.dailyCap }} } @else { (no daily limit) }
        &middot; up to {{ p.ratePerMinute }} a minute@if (p.limitsAreDefault) { <span class="text-ink/70"> (the kind's usual limits)</span> }
      </p>
      @if (p.lastTestAtUtc) { <p class="text-xs text-ink/70" [attr.data-testid]="'email-lasttest-' + p.slug">Last test {{ p.lastTestAtUtc | date: 'd MMM, HH:mm' }}@if (p.lastTestOutcome) { : {{ p.lastTestOutcome }} }</p> }
      @if (p.lastFailureAtUtc) { <p class="text-xs text-ink/70" [attr.data-testid]="'email-lastfailure-' + p.slug">Last failure {{ p.lastFailureAtUtc | date: 'd MMM, HH:mm' }}@if (p.lastFailureCode) { ({{ p.lastFailureCode }}) }@if (p.lastFailureDetail) { : {{ p.lastFailureDetail }} }</p> }
      @if (p.missingFields.length) { <p class="sys-alert sys-alert-warning" role="status" [attr.data-testid]="'email-missing-' + p.slug">Missing: {{ p.missingFields.join(', ') }}. It cannot carry mail until they have a value.</p> }
      @if (p.unopenableFields.length) { <p class="sys-alert sys-alert-danger" role="status" [attr.data-testid]="'email-unopenable-' + p.slug">What was saved for {{ p.unopenableFields.join(', ') }} cannot be opened with the keys this server has. Type it again (Edit).</p> }

      @if (p.fields.length) {
        <div class="overflow-x-auto">
          <table class="app-table" [attr.data-testid]="'email-fields-' + p.slug">
            <caption class="sr-only">Settings of {{ p.name }}</caption>
            <thead><tr><th scope="col">Setting</th><th scope="col">Value</th><th scope="col">Comes from</th></tr></thead>
            <tbody>
              @for (f of p.fields; track f.key) {
                <tr [attr.data-testid]="'email-field-' + p.slug + '-' + f.key">
                  <th scope="row" class="font-medium">{{ f.label }}</th>
                  <td class="break-all" [attr.data-testid]="'email-value-' + p.slug + '-' + f.key">
                    @if (!f.isSet) { <span class="text-ink/60">Not set</span> }
                    @else if (f.secret) { <span aria-label="A saved secret, hidden">{{ f.mask }}</span> }
                    @else { {{ f.value }} }
                  </td>
                  <td><span [class]="sourceChip(f.source)" [attr.data-source]="f.source" [attr.data-testid]="'email-source-' + p.slug + '-' + f.key">{{ sourceWords(f.source) }}</span></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else { <p class="text-sm text-ink/70">This kind of provider has no settings.</p> }

      @if (result(); as r) {
        <p class="sys-alert" [class.sys-alert-success]="r.ok" [class.sys-alert-danger]="!r.ok" role="status" [attr.data-testid]="'email-test-result-' + p.slug" [attr.data-ok]="r.ok">
          <strong>{{ r.ok ? 'The test went.' : 'The test did not go.' }}</strong> {{ words(r) }}
          @if (r.detail) { <span class="mt-1 block text-xs font-normal">{{ r.detail }}@if (r.errorCode) { ({{ r.errorCode }}) }</span> }
          <span class="mt-1 block text-xs font-normal">@if (r.ok) { It went to {{ r.sentTo }} only, in {{ r.durationMs }} ms. } @else { It was addressed to {{ r.sentTo }} only. }</span>
        </p>
      }

      @if (canManage()) {
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" class="btn-outline min-h-[2.75rem]" [attr.data-testid]="'email-test-' + p.slug" [disabled]="busy()" (click)="act.emit('test')">{{ busy() ? 'Sending a test...' : 'Send test to me' }}</button>
          <button type="button" class="btn-outline min-h-[2.75rem]" [attr.data-testid]="'email-edit-' + p.slug" (click)="act.emit('edit')">Edit</button>
          @if (p.role !== 'Primary' && p.enabled) {
            <button type="button" class="btn-primary min-h-[2.75rem]" [attr.data-testid]="'email-activate-' + p.slug" [disabled]="!canChoose()" [attr.aria-describedby]="canChoose() ? null : 'email-choose-hint-' + p.slug" (click)="act.emit('activate')">Make primary</button>
          }
          @if (p.role === 'None' && p.enabled) {
            <button type="button" class="btn-outline min-h-[2.75rem]" [attr.data-testid]="'email-fallback-' + p.slug" [disabled]="!canChoose()" [attr.aria-describedby]="canChoose() ? null : 'email-choose-hint-' + p.slug" (click)="act.emit('fallback')">Make fallback</button>
          }
          @if (p.enabled && p.role !== 'Primary') { <button type="button" class="btn-ghost min-h-[2.75rem]" [attr.data-testid]="'email-disable-' + p.slug" (click)="act.emit('disable')">Switch off</button> }
          @if (!p.enabled) { <button type="button" class="btn-ghost min-h-[2.75rem]" [attr.data-testid]="'email-enable-' + p.slug" (click)="act.emit('enable')">Switch on</button> }
          @if (p.role === 'None') { <button type="button" class="btn-ghost min-h-[2.75rem] text-danger" [attr.data-testid]="'email-delete-' + p.slug" (click)="act.emit('delete')">Delete</button> }
        </div>
        @if (!canChoose() && p.role !== 'Primary' && p.enabled) {
          <p class="text-xs text-ink/70" [id]="'email-choose-hint-' + p.slug" [attr.data-testid]="'email-choose-hint-' + p.slug">{{ chooseHint() }}</p>
        }
        @if (p.role === 'Primary') { <p class="text-xs text-ink/70">It carries the mail now, so it cannot be switched off or deleted. Make another provider primary first.</p> }
        @if (p.role === 'Fallback') { <p class="text-xs text-ink/70">It takes over when the primary cannot send. To delete it, switch it off first.</p> }
      }
    </article>
  `
})
export class EmailProviderCardComponent {
  readonly provider = input.required<ProviderDto>();
  readonly canManage = input(false);
  readonly busy = input(false);
  readonly result = input<ProviderTestResultDto | null>(null);
  readonly act = output<ProviderAction>();

  protected readonly canChoose = computed(() => this.provider().state === 'Verified' && this.provider().enabled);
  protected readonly roleChip = computed(() => toneClass(ROLE_TONE[this.provider().role]));
  protected readonly roleWords = computed(() => ROLE_WORDS[this.provider().role]);
  protected readonly stateChip = computed(() => toneClass(STATE_TONE[this.provider().state]));
  protected readonly stateText = computed(() => {
    const p = this.provider();
    const at = (iso: string | null): string => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
    if (p.state === 'Failing' && p.failingUntilUtc) return `Failing, paused until ${new Date(p.failingUntilUtc).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
    if (p.state === 'Verified' && p.verifiedAtUtc) return `Tested ${at(p.verifiedAtUtc)}`;
    return STATE_WORDS[p.state];
  });

  protected chooseHint(): string {
    const p = this.provider();
    return p.state === 'Untested' ? 'Send a test message to yourself first. A provider is made primary or fallback only after a passing test of its present settings.'
      : p.state === 'Incomplete' ? 'A setting is missing. Edit it, then send a test.'
      : p.state === 'Unusable' ? 'What was saved cannot be opened. Edit it and type the secrets again, then send a test.'
      : p.state === 'Failing' ? 'It is paused after repeated failures. Send a test to see whether it works again.'
      : 'It cannot be chosen yet.';
  }

  protected words(r: ProviderTestResultDto): string { return testWords(r, this.provider().isReal); }
  protected sourceChip(s: 'Screen' | 'Host' | 'Default' | 'None'): string { return toneClass(SOURCE_TONE[s]); }
  protected sourceWords(s: 'Screen' | 'Host' | 'Default' | 'None'): string { return SOURCE_WORDS[s]; }
}
