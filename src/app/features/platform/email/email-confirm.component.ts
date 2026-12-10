import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { DialogComponent } from '../../../shared/ui/feedback';

/**
 * Says what a step will do, in words, and asks the operator for their own password again before it does it (the server checks it; five wrong ones lock the account).
 * The password box is not bound to any field of this component: its text is read when the button is pressed, handed to the caller, and the box is emptied at that moment, so the password
 * is never kept by the screen. The box exists only while the dialog is open.
 */
@Component({
  selector: 'zp-email-confirm',
  imports: [DialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <zp-dialog [open]="open()" [title]="title()" (closed)="closed.emit()">
      @if (open()) {
        <form class="space-y-3 text-sm" data-testid="email-confirm" (submit)="confirm($event)">
          @for (line of lines(); track $index) { <p>{{ line }}</p> }
          <ng-content />
          @if (needsPassword()) {
            <div>
              <label class="app-label" for="email-confirm-password">Your password</label>
              <input id="email-confirm-password" type="password" autocomplete="current-password" class="app-input" data-testid="email-confirm-password"
                     [attr.aria-invalid]="passwordError() ? 'true' : null" [attr.aria-describedby]="'email-confirm-password-help'" />
              @if (passwordError()) { <p class="mt-1 text-xs text-danger" role="alert" data-testid="email-confirm-password-error">{{ passwordError() }}</p> }
              <p id="email-confirm-password-help" class="mt-1 text-xs text-ink/70">Typed again to confirm this step. The server checks it; it is not kept.</p>
            </div>
          }
          @if (error()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="email-confirm-error">{{ error() }}</p> }
          <div class="flex justify-end gap-2">
            <button type="button" class="btn-ghost" data-testid="email-confirm-cancel" (click)="closed.emit()">Cancel</button>
            <button type="submit" [class]="danger() ? 'inline-flex items-center rounded-lg bg-danger px-4 py-2 font-semibold text-canvas disabled:opacity-40' : 'btn-primary'" data-testid="email-confirm-ok" [disabled]="busy()">{{ busy() ? 'Working...' : confirmLabel() }}</button>
          </div>
        </form>
      }
    </zp-dialog>
  `
})
export class EmailConfirmComponent {
  readonly open = input.required<boolean>();
  readonly title = input.required<string>();
  readonly lines = input<readonly string[]>([]);
  readonly confirmLabel = input('Confirm');
  readonly danger = input(false);
  readonly needsPassword = input(true);
  readonly busy = input(false);
  readonly error = input<string | null>(null);
  readonly passwordError = input<string | null>(null);

  /** The password as typed (an empty text when the step asks for none). The box is empty again before this is emitted. */
  readonly confirmed = output<string>();
  readonly closed = output<void>();

  protected confirm(event: Event): void {
    event.preventDefault();
    const box = (event.target as HTMLFormElement).querySelector<HTMLInputElement>('input[type="password"]');
    const typed = box?.value ?? '';
    if (box) box.value = '';
    this.confirmed.emit(typed);
  }
}
