import { ChangeDetectionStrategy, Component, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { PlatformStepUpKind } from '../../../core/models/platform-security.model';
import { toApiError } from '../../../core/services/api.util';
import { PlatformSecurityApi, PlatformSecurityState, PlatformStepUpService } from '../../../core/services/platform-security.services';
import { DialogComponent } from '../../../shared/ui/feedback';

const KIND_LABEL: Readonly<Record<PlatformStepUpKind, string>> = {
  totp: 'A code from my authenticator app',
  recovery: 'One of my recovery codes',
  password: 'My password'
};

/**
 * The dialog that asks for a RECENT PROOF (operator security programme, design B6). The server answers 403 `step_up_required` to a sensitive change (adding or removing a second step, making new recovery
 * codes, changing the password, adding or changing an operator, unlocking or signing out an operator, exporting the audit trail) when the sign-in has not passed a second step in the last ten minutes;
 * the interceptor opens this dialog through PlatformStepUpService and sends the refused call again once a proof was given. What can be given is read from the server when the dialog opens: an
 * authenticator code, a recovery code (used up by it), and the password only on a relaxed server for an operator who has no authenticator.
 * The box that holds a code or a password is not bound to any field: its text is read when the button is pressed and the box is emptied at that moment, so a secret is never kept by the screen.
 */
@Component({
  selector: 'zp-platform-step-up',
  imports: [DialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <zp-dialog [open]="service.asking()" title="Confirm it is you" (closed)="cancel()">
      @if (service.asking()) {
        <form class="space-y-3 text-sm" data-testid="stepup-dialog" (submit)="verify($event)">
          <p>This change needs a recent proof that you are at the keyboard. Give it once and you can make changes for the next ten minutes.</p>
          @if (loading()) { <p class="text-ink/70" data-testid="stepup-loading">Checking what you can use...</p> }
          @else if (kinds().length === 0) {
            <p class="sys-alert sys-alert-warning" role="alert" data-testid="stepup-none">{{ loadError() ?? 'There is nothing you can use to confirm it is you: set up an authenticator app first, or ask another administrator.' }}</p>
          } @else {
            @if (kinds().length > 1) {
              <fieldset class="space-y-1">
                <legend class="app-label">Confirm with</legend>
                @for (k of kinds(); track k) {
                  <label class="flex items-center gap-2"><input type="radio" name="stepup-kind" [value]="k" [checked]="kind() === k" [attr.data-testid]="'stepup-kind-' + k" (change)="choose(k)" /> {{ label(k) }}</label>
                }
              </fieldset>
            }
            @if (kind() === 'password') {
              <div><label class="app-label" for="stepup-password">Your password</label>
                <input id="stepup-password" type="password" class="app-input" autocomplete="current-password" data-testid="stepup-password" /></div>
            } @else {
              <div><label class="app-label" for="stepup-code">{{ kind() === 'recovery' ? 'A recovery code' : 'The six digits your authenticator app shows' }}</label>
                <input id="stepup-code" class="app-input" autocomplete="one-time-code" [attr.inputmode]="kind() === 'recovery' ? 'text' : 'numeric'" data-testid="stepup-code" /></div>
            }
          }
          @if (error()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="stepup-error">{{ error() }}</p> }
          <div class="flex justify-end gap-2">
            <button type="button" class="btn-ghost" data-testid="stepup-cancel" (click)="cancel()">Cancel</button>
            @if (kinds().length > 0) { <button type="submit" class="btn-primary" data-testid="stepup-submit" [disabled]="busy()">{{ busy() ? 'Checking...' : 'Confirm' }}</button> }
          </div>
        </form>
      }
    </zp-dialog>
  `
})
export class PlatformStepUpComponent {
  protected readonly service = inject(PlatformStepUpService);
  private readonly api = inject(PlatformSecurityApi);
  private readonly state = inject(PlatformSecurityState);

  protected readonly loading = signal(false);
  protected readonly kinds = signal<readonly PlatformStepUpKind[]>([]);
  protected readonly kind = signal<PlatformStepUpKind>('totp');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly loadError = signal<string | null>(null);

  constructor() {
    // Only the dialog being asked for starts the reading. `open()` makes a call, and a call reads the access token inside the interceptor: untracked, so a refreshed token cannot start it again and empty the box while the operator types.
    effect(() => { if (this.service.asking()) untracked(() => void this.open()); });
  }

  protected label(k: PlatformStepUpKind): string { return KIND_LABEL[k]; }

  protected choose(k: PlatformStepUpKind): void { this.kind.set(k); this.error.set(null); }

  private async open(): Promise<void> {
    this.error.set(null);
    this.loadError.set(null);
    this.kinds.set([]);
    this.loading.set(true);
    try {
      const begin = await firstValueFrom(this.api.stepUpBegin());
      const known = (begin.kinds as PlatformStepUpKind[]).filter((k) => k in KIND_LABEL);
      this.kinds.set(known);
      this.kind.set(known[0] ?? 'totp');
    } catch (err) {
      this.loadError.set(toApiError(err).message);
    } finally { this.loading.set(false); }
  }

  protected async verify(event: Event): Promise<void> {
    event.preventDefault();
    if (this.busy() || this.kinds().length === 0) return;
    const form = event.target as HTMLFormElement;
    const box = form.querySelector<HTMLInputElement>(this.kind() === 'password' ? '#stepup-password' : '#stepup-code');
    const typed = box?.value ?? '';
    if (box) box.value = '';
    if (typed.trim() === '') { this.error.set(this.kind() === 'password' ? 'Type your password.' : 'Type the code.'); return; }
    this.busy.set(true);
    this.error.set(null);
    try {
      const kind = this.kind();
      await firstValueFrom(this.api.stepUpVerify(kind === 'password' ? { kind, password: typed } : { kind, code: typed.trim() }));
      void this.state.load();
      this.service.finish(true);
    } catch (err) {
      this.error.set(toApiError(err).message);
    } finally { this.busy.set(false); }
  }

  protected cancel(): void { this.service.finish(false); }
}
