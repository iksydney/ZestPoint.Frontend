import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import type { PlatformSecondFactorKind, PlatformSignInAnswer, PlatformSignInStepDto } from '../../core/models/platform-security.model';
import { ApiError, toApiError } from '../../core/services/api.util';
import { PlatformAuthService } from '../../core/services/subscription.services';
import { PlatformRecoveryCodesComponent } from './security/platform-recovery-codes.component';
import { PlatformTotpSetupComponent, TotpSetupStart } from './security/platform-totp-setup.component';

type Stage = 'password' | 'change_password' | 'enrol_factor' | 'recovery_codes' | 'second_factor';

/**
 * Sign-in for the people who run ZestPoint itself. It is not a company login: operators have no company, venue or staff code.
 *
 * It is a short run of steps in one place (operator security programme, work package 2; design B4): the e-mail and password, then, only when the server asks for it, a new password of the operator's
 * own, the set-up of an authenticator app with the ten recovery codes (shown once), and the second step (a code from the app, or one recovery code). Which steps come is the server's decision: this
 * screen takes the `step` of each answer and draws that one. A step carries a one-use ticket in memory only (ten minutes, one go, never in the address or in storage); a ticket that has run out sends the
 * operator back to the first step with the server's words. A server set to relaxed answers `signed_in` after the password alone for an operator with no second step, as it always did.
 */
@Component({
    selector: 'zp-platform-login',
    imports: [FormsModule, PlatformTotpSetupComponent, PlatformRecoveryCodesComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <main class="grid min-h-screen place-items-center bg-canvas p-6 text-ink">
      <div class="app-card w-full max-w-md space-y-4">
        <div><h1 class="text-xl font-bold">ZestPoint platform</h1><p class="text-sm text-ink/80">For ZestPoint operators only. Company staff sign in from the normal sign-in page.</p></div>

        @switch (stage()) {
          @case ('password') {
            <form class="space-y-4" (submit)="$event.preventDefault(); submit()" aria-label="Platform sign in">
              <div><label class="app-label" for="pl-email">Email</label><input id="pl-email" type="email" class="app-input" autocomplete="username" data-testid="platform-email" [ngModel]="email()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="email.set($event)" /></div>
              <div><label class="app-label" for="pl-pass">Password</label><input id="pl-pass" type="password" class="app-input" autocomplete="current-password" data-testid="platform-password" [ngModel]="password()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="password.set($event)" /></div>
              @if (error()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="platform-error">{{ error() }}</p> }
              <button type="submit" class="btn-primary w-full" data-testid="platform-submit" [disabled]="busy() || !email() || !password()">{{ busy() ? 'Signing in...' : 'Sign in' }}</button>
            </form>
          }

          @case ('change_password') {
            <form class="space-y-3" (submit)="$event.preventDefault(); submitNewPassword()" aria-label="Choose a new password" data-testid="signin-change-password">
              <div><h2 class="text-lg font-semibold">Choose your own password</h2>
                <p class="text-sm text-ink/80">The password you were given was meant for your first sign-in only. Choose one that only you know: at least 12 characters, not the one you have now, and not containing your e-mail name.</p></div>
              <div><label class="app-label" for="pl-new">New password</label><input id="pl-new" type="password" class="app-input" autocomplete="new-password" data-testid="platform-new-password" [ngModel]="newPassword()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="newPassword.set($event)" /></div>
              <div><label class="app-label" for="pl-new2">New password again</label><input id="pl-new2" type="password" class="app-input" autocomplete="new-password" data-testid="platform-new-password2" [ngModel]="newPassword2()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="newPassword2.set($event)" /></div>
              @if (error()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="platform-error">{{ error() }}</p> }
              <button type="submit" class="btn-primary w-full" data-testid="platform-change-submit" [disabled]="busy() || newPassword().length < 12 || newPassword() !== newPassword2()">{{ busy() ? 'Saving...' : 'Save my new password' }}</button>
              @if (newPassword().length > 0 && newPassword().length < 12) { <p class="text-xs text-ink/70" data-testid="platform-password-hint">{{ newPassword().length }} of at least 12 characters.</p> }
              @else if (newPassword2().length > 0 && newPassword() !== newPassword2()) { <p class="text-xs text-ink/70" data-testid="platform-password-hint">The two passwords are not the same yet.</p> }
            </form>
          }

          @case ('enrol_factor') {
            <div class="space-y-3" data-testid="signin-enrol">
              <div><h2 class="text-lg font-semibold">Protect your account</h2>
                <p class="text-sm text-ink/80">Signing in to the platform needs a second step: a code from an authenticator app on your phone. Set it up now; it takes a minute.</p></div>
              <zp-platform-totp-setup [begin]="beginTotp" [confirm]="confirmTotp" />
            </div>
          }

          @case ('recovery_codes') {
            <div class="space-y-3" data-testid="signin-recovery">
              <div><h2 class="text-lg font-semibold">Your recovery codes</h2></div>
              <zp-platform-recovery-codes [codes]="recoveryCodes()" continueLabel="Finish signing in" [busy]="busy()" (acknowledged)="acknowledge()" />
              @if (error()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="platform-error">{{ error() }}</p> }
            </div>
          }

          @case ('second_factor') {
            <form class="space-y-3" (submit)="$event.preventDefault(); submitSecondFactor()" aria-label="Second step" data-testid="signin-second">
              <div><h2 class="text-lg font-semibold">{{ useRecovery() ? 'Use a recovery code' : 'Your second step' }}</h2>
                @if (useRecovery()) { <p class="text-sm text-ink/80">Type one of your recovery codes. Each works once. After using one, add a new authenticator app on the Security screen.</p> }
                @else { <p class="text-sm text-ink/80">Open your authenticator app{{ deviceNames() }} and type the six digits it shows for ZestPoint platform.</p> }</div>
              <div><label class="app-label" for="pl-code">{{ useRecovery() ? 'Recovery code' : 'Six-digit code' }}</label>
                <input id="pl-code" class="app-input" autocomplete="one-time-code" [attr.inputmode]="useRecovery() ? 'text' : 'numeric'" data-testid="platform-second-code" [ngModel]="code()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="code.set($event)" /></div>
              @if (error()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="platform-error">{{ error() }}</p> }
              <button type="submit" class="btn-primary w-full" data-testid="platform-second-submit" [disabled]="busy() || code().trim().length < 6">{{ busy() ? 'Checking...' : 'Sign in' }}</button>
              <p class="text-center text-sm">
                @if (useRecovery()) { <button type="button" class="underline" data-testid="platform-use-app" (click)="switchKind(false)">Use my authenticator app instead</button> }
                @else { <button type="button" class="underline" data-testid="platform-use-recovery" (click)="switchKind(true)">Use a recovery code instead</button> }
              </p>
            </form>
          }
        }

        @if (stage() !== 'password') {
          <p class="text-center text-sm"><button type="button" class="underline" data-testid="platform-start-over" (click)="startOver(null)">Start again</button></p>
        }
      </div>
    </main>
  `
})
export class PlatformLoginComponent implements OnInit {
  private readonly platform = inject(PlatformAuthService);
  private readonly router = inject(Router);

  /** An operator who is already signed in (their cookie restores it) has no use for this form. */
  async ngOnInit(): Promise<void> {
    await this.platform.ready();
    if (this.platform.isSignedIn()) await this.router.navigate(['/platform/overview']);
  }

  protected readonly stage = signal<Stage>('password');
  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly newPassword = signal('');
  protected readonly newPassword2 = signal('');
  protected readonly code = signal('');
  protected readonly useRecovery = signal(false);
  protected readonly recoveryCodes = signal<readonly string[]>([]);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  /** The one-use ticket of the step on show. Memory only: it is not written to the address, to storage or to the page. */
  private ticket = '';
  private factors: readonly { kind: string; label: string }[] = [];

  protected deviceNames(): string {
    const names = this.factors.map((f) => f.label).filter((l) => l.length > 0);
    return names.length > 0 ? ` (${names.join(', ')})` : '';
  }

  /** Takes the answer of any step: the session (on to the console), or the next step to draw. */
  private async take(answer: PlatformSignInAnswer): Promise<void> {
    if (answer.kind === 'signed_in') {
      this.password.set('');
      await this.router.navigate(['/platform/overview']);
      return;
    }
    this.show(answer.next);
  }

  private show(next: PlatformSignInStepDto): void {
    this.ticket = next.ticket;
    this.factors = next.factors ?? [];
    this.error.set(null);
    this.password.set('');   // the password has done its work; only the ticket carries the sign-in on
    this.code.set('');
    this.newPassword.set('');
    this.newPassword2.set('');
    if (next.step === 'recovery_codes') this.recoveryCodes.set(next.recoveryCodes ?? []);
    this.stage.set(next.step);
  }

  /** Back to the first step, with the server's words when there are some (a ticket that ran out, five wrong codes, a locked account). */
  protected startOver(message: string | null): void {
    this.ticket = '';
    this.factors = [];
    this.recoveryCodes.set([]);
    this.useRecovery.set(false);
    this.code.set('');
    this.newPassword.set('');
    this.newPassword2.set('');
    this.error.set(message);
    this.stage.set('password');
  }

  /**
   * A refusal at a later step. The server says "That code is not right." for a wrong code (the ticket still works, so the person tries again); every other refusal of a ticket (it ran out, it was used,
   * five wrong codes ended it) means the sign-in has to begin again, with the server's words on the first step.
   */
  private refused(err: ApiError): void {
    if (err.status === 401 && !/not right/i.test(err.message)) this.startOver(err.message);
    else this.error.set(err.message);
  }

  protected async submit(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.take(await firstValueFrom(this.platform.login(this.email().trim(), this.password())));
    } catch (err) {
      this.error.set(toApiError(err).message);
    } finally { this.busy.set(false); }
  }

  protected async submitNewPassword(): Promise<void> {
    if (this.newPassword().length < 12 || this.newPassword() !== this.newPassword2()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.take(await firstValueFrom(this.platform.changePassword(this.ticket, this.newPassword())));
    } catch (err) {
      const e = toApiError(err);
      // A password the server does not accept (too common, the old one, holds the e-mail name) is a 400 with the reason: the ticket is still good, so say it and let them try another.
      if (e.status === 400) this.error.set(e.message); else this.refused(e);
    } finally { this.busy.set(false); }
  }

  /** The set-up component's two calls. Each takes its ticket from here, because a ticket is used up by every call that succeeds. */
  protected readonly beginTotp = async (): Promise<TotpSetupStart> => {
    try {
      const answer = await firstValueFrom(this.platform.beginTotp(this.ticket));
      if (answer.kind !== 'step' || !answer.next.secret || !answer.next.otpauthUri) throw new ApiError('The server did not start the set-up. Try again.', 0, null, {});
      this.ticket = answer.next.ticket;
      return { secret: answer.next.secret, otpauthUri: answer.next.otpauthUri };
    } catch (err) {
      const e = toApiError(err);
      if (e.status === 401) { this.startOver(e.message); throw new ApiError('', 401, null, {}); }
      throw e;
    }
  };

  protected readonly confirmTotp = async (code: string, label: string): Promise<void> => {
    try {
      await this.take(await firstValueFrom(this.platform.confirmTotp(this.ticket, code, label)));
    } catch (err) {
      const e = toApiError(err);
      if (e.status === 401 && !/not right/i.test(e.message)) { this.startOver(e.message); return; }
      throw e;
    }
  };

  protected async acknowledge(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.take(await firstValueFrom(this.platform.acknowledgeRecoveryCodes(this.ticket)));
    } catch (err) {
      this.refused(toApiError(err));
    } finally { this.busy.set(false); }
  }

  protected switchKind(recovery: boolean): void {
    this.useRecovery.set(recovery);
    this.code.set('');
    this.error.set(null);
  }

  protected async submitSecondFactor(): Promise<void> {
    const kind: PlatformSecondFactorKind = this.useRecovery() ? 'recovery' : 'totp';
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.take(await firstValueFrom(this.platform.verifySecondFactor(this.ticket, kind, this.code().replace(/\s+/g, ''))));
    } catch (err) {
      const e = toApiError(err);
      this.code.set('');
      // A locked account or address (423) keeps its words on this step too; the start-again link is below.
      this.refused(e);
    } finally { this.busy.set(false); }
  }
}
