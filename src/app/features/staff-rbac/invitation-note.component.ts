import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { FEATURES, SCREEN_PERMISSIONS } from '../../core/models/rbac.model';
import { InvitationDto, InvitationState } from '../../core/models/staff.model';
import { MessageLogDto } from '../../core/models/messaging.model';
import { toApiError } from '../../core/services/api.util';
import { AuthService } from '../../core/services/auth.service';
import { MessagesApi } from '../../core/services/messages.service';

/** What the staff screens keep of the answer to "add a person" or "Resend invite": the server's sentence, and how the e-mail went (null when the server said nothing about it). */
export interface InvitationNote {
  readonly text: string;
  readonly state: InvitationState | null;
  readonly messageId: string | null;
}

/** The note of an answer: the server's sentence as it came, with the state and the message when the server sent them (its words are read case-blind). */
export function invitationNote(text: string, invitation: InvitationDto | null | undefined): InvitationNote {
  const wanted = (invitation?.state ?? '').toLowerCase();
  const state = (['sent', 'queued', 'failed', 'notSetUp'] as const).find((s) => s.toLowerCase() === wanted) ?? null;
  return { text, state, messageId: state && invitation?.messageId ? invitation.messageId : null };
}

/**
 * The sentence the server wrote about an invitation e-mail, coloured by how the e-mail went (green sent, amber waiting for another try or not set up on this server, red failed), with what a person
 * may do about it: a failed e-mail has Try again, and whoever holds the Messages right is shown the message on Messages (where a waiting one says when it will be tried again). The sentence itself stays
 * as the server wrote it; after Try again it says what that try did, in the words of the message's own state. A person without the Messages right sees the sentence only: the buttons would be refused.
 */
@Component({
    selector: 'zp-invitation-note',
    imports: [RouterLink],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="space-y-2" data-testid="invite-note" [attr.data-state]="now().state ?? 'unknown'">
      <p class="sys-alert text-sm" [class]="tone()" role="status" data-testid="invite-result">{{ now().text }}</p>
      @if (retryProblem(); as why) { <p class="sys-alert sys-alert-danger text-sm" role="alert" data-testid="invite-retry-problem">{{ why }}</p> }
      @if (mayOpenMessages() && now().messageId) {
        <p class="flex flex-wrap items-center gap-2 text-sm" data-testid="invite-actions">
          @if (now().state === 'failed') { <button type="button" class="btn-outline px-2 py-1" data-testid="invite-retry" [disabled]="busy()" (click)="retry()">{{ busy() ? 'Trying...' : 'Try again' }}</button> }
          <a routerLink="/app/messages" class="underline" data-testid="invite-messages-link">See it on Messages</a>
        </p>
      }
    </div>
  `
})
export class InvitationNoteComponent {
  private readonly auth = inject(AuthService);
  private readonly messages = inject(MessagesApi);

  readonly note = input.required<InvitationNote>();

  /** What is shown: the note given, until a Try again changes it. */
  protected readonly now = linkedSignal<InvitationNote>(() => this.note());
  protected readonly busy = signal(false);
  protected readonly retryProblem = signal<string | null>(null);

  protected readonly tone = computed(() => {
    switch (this.now().state) {
      case 'sent': return 'sys-alert-success';
      case 'failed': return 'sys-alert-danger';
      case 'queued':
      case 'notSetUp': return 'sys-alert-warning';
      default: return 'sys-alert-info';
    }
  });

  /** The Messages screen, and so Try again, belongs to whoever holds the Messages right in a company whose plan has it. */
  protected readonly mayOpenMessages = computed(() => this.auth.hasPermission(SCREEN_PERMISSIONS.MESSAGING_MANAGE) && this.auth.accessModeFor(FEATURES.MESSAGING) === 'full');

  protected async retry(): Promise<void> {
    const id = this.now().messageId;
    if (!id || this.busy()) return;
    this.busy.set(true);
    this.retryProblem.set(null);
    try {
      const row = await firstValueFrom(this.messages.retry(id));
      this.now.set({ text: this.sentence(row), state: row.status === 'Sent' ? 'sent' : row.status === 'Queued' ? 'queued' : 'failed', messageId: id });
    } catch (err) {
      this.retryProblem.set(toApiError(err).message);
    } finally {
      this.busy.set(false);
    }
  }

  /** What the try did, from the message's own state (the server's answer to Try again is the message, not a sentence). */
  private sentence(row: MessageLogDto): string {
    if (row.status === 'Sent') return 'The invitation e-mail was sent.';
    if (row.status === 'Queued') return 'The invitation e-mail could not be sent yet; it is queued and will be tried again.';
    return `The invitation e-mail could not be sent${row.error ? ` (${row.error})` : ''}. It is on the Messages screen.`;
  }
}
