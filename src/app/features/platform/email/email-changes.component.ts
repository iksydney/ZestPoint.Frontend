import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ProviderChangeDto } from '../../../core/models/platform-messaging.model';
import { CHANGE_STATUS_TONE, CHANGE_STATUS_WORDS, toneClass, waitingWords } from './email-labels';

export type ChangeAction = { readonly kind: 'approve' | 'reject' | 'cancel'; readonly change: ProviderChangeDto };

/**
 * The changes to where ZestPoint's mail goes that have not taken effect yet, and the last ones that were decided. Why they wait is said here in plain words, because it is the first thing a
 * person who has just pressed "Make primary" wants to know. Approve asks for the person's password (the dialog does); Reject and Cancel do not.
 */
@Component({
  selector: 'zp-email-changes',
  imports: [DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="app-card space-y-3" aria-labelledby="email-changes-title" data-testid="email-changes">
      <h2 id="email-changes-title" class="text-lg font-semibold">Waiting changes</h2>
      <details class="text-sm" data-testid="email-changes-why">
        <summary class="cursor-pointer font-medium">Why a change waits</summary>
        <div class="mt-2 space-y-2 text-ink/80">
          <p>Every sign-in link and invitation ZestPoint sends passes through the provider that carries mail, so whoever controls it could read them. That is why a change of provider is never made by one person alone in one step.</p>
          <p>The first provider you choose, when none is carrying mail yet, takes effect at once. Every later change of which provider carries mail, or of the settings of one that does, needs <strong>another administrator to approve it</strong> with their own password. You cannot approve your own change.</p>
          <p>If you are the only administrator, the change <strong>takes effect after 24 hours</strong> instead. Until then you can cancel it, and every administrator is told by e-mail. A change that nobody decides within seven days is dropped.</p>
        </div>
      </details>

      @if (waiting().length === 0) { <p class="text-sm text-ink/70" data-testid="email-changes-none">Nothing is waiting.</p> }
      <ul class="space-y-2">
        @for (c of waiting(); track c.id) {
          <li class="rounded-lg border border-warning/50 bg-warning/10 p-3" [attr.data-testid]="'email-change-' + c.id" [attr.data-mode]="c.mode">
            <p class="font-medium" [attr.data-testid]="'email-change-summary-' + c.id">{{ c.summary }}</p>
            <p class="text-xs text-ink/70">Asked for by {{ c.requestedBy }} on {{ c.requestedAtUtc | date: 'd MMM, HH:mm' }}.
              @if (c.mode === 'Delay' && c.applyAfterUtc) { It takes effect on <strong [attr.data-testid]="'email-change-when-' + c.id">{{ c.applyAfterUtc | date: 'd MMM, HH:mm' }}</strong> unless it is cancelled first. }
              @else if (c.mode === 'Approval') { <strong [attr.data-testid]="'email-change-needs-' + c.id">It needs another administrator.</strong> }
            </p>
            @if (c.fieldsSet.length || c.fieldsCleared.length) {
              <p class="text-xs text-ink/70">Settings: @if (c.fieldsSet.length) { sets {{ c.fieldsSet.join(', ') }}. } @if (c.fieldsCleared.length) { Puts back the server's value for {{ c.fieldsCleared.join(', ') }}. }</p>
            }
            <p class="mt-1 text-xs">{{ words(c) }}</p>
            @if (canManage()) {
              <div class="mt-2 flex flex-wrap gap-2">
                @if (c.canApprove) { <button type="button" class="btn-primary min-h-[2.75rem]" [attr.data-testid]="'email-change-approve-' + c.id" (click)="act.emit({ kind: 'approve', change: c })">Approve</button> }
                @if (c.canReject) { <button type="button" class="btn-outline min-h-[2.75rem]" [attr.data-testid]="'email-change-reject-' + c.id" (click)="act.emit({ kind: 'reject', change: c })">Refuse it</button> }
                @if (c.canCancel) { <button type="button" class="btn-outline min-h-[2.75rem]" [attr.data-testid]="'email-change-cancel-' + c.id" (click)="act.emit({ kind: 'cancel', change: c })">Cancel my change</button> }
              </div>
            }
          </li>
        }
      </ul>

      @if (decided().length) {
        <div class="overflow-x-auto">
          <table class="app-table" data-testid="email-changes-recent">
            <caption class="sr-only">Changes that were decided</caption>
            <thead><tr><th scope="col">What</th><th scope="col">Asked by</th><th scope="col">How it ended</th><th scope="col">When</th></tr></thead>
            <tbody>
              @for (c of decided(); track c.id) {
                <tr [attr.data-testid]="'email-change-done-' + c.id">
                  <td>{{ c.summary }}</td>
                  <td>{{ c.requestedBy }}</td>
                  <td><span [class]="chip(c)">{{ statusWords(c) }}</span>@if (c.decidedBy) { <span class="ml-1 text-xs text-ink/70">by {{ c.decidedBy }}</span> }@if (c.result) { <span class="block text-xs text-ink/70">{{ c.result }}</span> }</td>
                  <td class="whitespace-nowrap">{{ (c.decidedAtUtc ?? c.requestedAtUtc) | date: 'd MMM, HH:mm' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </section>
  `
})
export class EmailChangesComponent {
  readonly changes = input<readonly ProviderChangeDto[]>([]);
  readonly canManage = input(false);
  readonly act = output<ChangeAction>();

  protected readonly waiting = computed(() => this.changes().filter((c) => c.status === 'Pending'));
  protected readonly decided = computed(() => this.changes().filter((c) => c.status !== 'Pending'));

  protected words(c: ProviderChangeDto): string { return waitingWords(c); }
  protected chip(c: ProviderChangeDto): string { return toneClass(CHANGE_STATUS_TONE[c.status]); }
  protected statusWords(c: ProviderChangeDto): string { return CHANGE_STATUS_WORDS[c.status]; }
}
