import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import type { PlatformSecondFactorKind, PlatformSignInAnswer, PlatformSignInStepDto } from '../../core/models/platform-security.model';
import { ApiError, toApiError } from '../../core/services/api.util';
import { PlatformAuthService } from '../../core/services/subscription.services';
import { PlatformRecoveryCodesComponent } from './security/platform-recovery-codes.component';
import { PlatformTotpSetupComponent, TotpSetupStart } from './security/platform-totp-setup.component';

type Stage = 'password' | 'change_password' | 'enrolment_code' | 'enrol_factor' | 'recovery_codes' | 'second_factor';

/** What the server says (HTTP 400) when the e-mailed code is no longer on offer for this sign-in: the person goes back to the app or a recovery code. */
const EMAIL_NOT_AVAILABLE = /not available/i;

/**
 * Sign-in for the people who run ZestPoint itself. It is not a company login: operators have no company, venue or staff code.
 *
 * It is a short run of steps in one place (operator security programme, work package 2; design B4): the e-mail and password, then, only when the server asks for it, a new password of the operator's
 * own, the set-up of an authenticator app with the ten recovery codes (shown once), and the second step (a code from the app, or one recovery code). Which steps come is the server's decision: this
 * screen takes the `step` of each answer and draws that one. A step carries a one-use ticket in memory only (ten minutes, one go, never in the address or in storage); a ticket that has run out sends the
 * operator back to the first step with the server's words. A server set to relaxed answers `signed_in` after the password alone for an operator with no second step, as it always did.
 *
 * Operator security programme, batch C: after a person's second step was reset by an administrator the sign-in first asks for the one-time set-up code the administrator gave them (`enrolment_code`),
 * and the second step may also be a code sent to their e-mail address (asked for with a button; the six digits are then typed like the app's). The server may refuse the whole sign-in because of the
 * ADDRESS it comes from (HTTP 403 `address_not_allowed`): that is shown in the server's words and is not a wrong password or an expired sign-in.
 */
@Component({
    selector: 'zp-platform-login',
    imports: [FormsModule, RouterLink, PlatformTotpSetupComponent, PlatformRecoveryCodesComponent],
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
              @else if (addressRefusal()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="platform-address-refused">{{ addressRefusal() }}</p> }
              <button type="submit" class="btn-primary w-full" data-testid="platform-submit" [disabled]="busy() || !email() || !password()">{{ busy() ? 'Signing in...' : 'Sign in' }}</button>
              <p class="text-center text-sm"><a routerLink="/platform/forgot" class="underline" data-testid="platform-forgot">Forgot your password?</a></p>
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

          @case ('enrolment_code') {
            <form class="space-y-3" (submit)="$event.preventDefault(); submitEnrolmentCode()" aria-label="Set-up code" data-testid="signin-enrolment-code">
              <div><h2 class="text-lg font-semibold">Type the set-up code</h2>
                <p class="text-sm text-ink/80">An administrator reset your second step, so you set up a new one. They gave you a code of eight letters and numbers, in person or by phone. Type it here. It is not the code in an e-mail, and it works once.</p></div>
              <div><label class="app-label" for="pl-enrol">Set-up code</label>
                <input id="pl-enrol" class="app-input uppercase" autocomplete="off" autocapitalize="characters" spellcheck="false" data-testid="platform-enrolment-code" [disabled]="enrolmentUsedUp()" [ngModel]="code()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="code.set($event)" /></div>
              @if (error()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="platform-error">{{ error() }}</p> }
              <button type="submit" class="btn-primary w-full" data-testid="platform-enrolment-submit" [disabled]="busy() || enrolmentUsedUp() || enrolmentLength() < 8">{{ busy() ? 'Checking...' : 'Continue' }}</button>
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
              <div><h2 class="text-lg font-semibold">{{ kind() === 'recovery' ? 'Use a recovery code' : kind() === 'email' ? 'Use the code from your e-mail' : 'Your second step' }}</h2>
                @switch (kind()) {
                  @case ('recovery') { <p class="text-sm text-ink/80">Type one of your recovery codes. Each works once. After using one, add a new authenticator app on the Security screen.</p> }
                  @case ('email') {
                    @if (emailNote()) { <p class="text-sm font-medium" role="status" data-testid="platform-email-sent">{{ emailNote() }}</p> }
                    <p class="text-sm text-ink/80">A six-digit code was sent to {{ emailHint() || 'your e-mail address' }}{{ emailExpiry() ? ' and stops working at ' + emailExpiry() : '' }}. Type it here. If it does not arrive in a minute or two, look in the junk folder, then ask for another.</p>
                  }
                  @default { <p class="text-sm text-ink/80">Open your authenticator app{{ deviceNames() }} and type the six digits it shows for ZestPoint platform.</p> }
                }</div>
              <div><label class="app-label" for="pl-code">{{ kind() === 'recovery' ? 'Recovery code' : 'Six-digit code' }}</label>
                <input id="pl-code" class="app-input" autocomplete="one-time-code" [attr.inputmode]="kind() === 'recovery' ? 'text' : 'numeric'" data-testid="platform-second-code" [ngModel]="code()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="code.set($event)" /></div>
              @if (error()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="platform-error">{{ error() }}</p> }
              <button type="submit" class="btn-primary w-full" data-testid="platform-second-submit" [disabled]="busy() || code().trim().length < 6">{{ busy() ? 'Checking...' : 'Sign in' }}</button>
              @if (kind() === 'email') {
                <p class="text-center text-sm">
                  <button type="button" class="underline disabled:no-underline disabled:opacity-60" data-testid="platform-email-resend" [disabled]="busy() || resendLeft() > 0" (click)="sendEmailCode()">Send again</button>
                  @if (resendLeft() > 0) { <span class="text-ink/70" data-testid="platform-email-wait"> (you can ask again in {{ resendLeft() }} seconds)</span> }
                </p>
              }
              <p class="text-center text-sm space-x-3">
                @if (kind() !== 'totp') { <button type="button" class="underline" data-testid="platform-use-app" (click)="switchKind('totp')">Use my authenticator app instead</button> }
                @if (kind() !== 'recovery') { <button type="button" class="underline" data-testid="platform-use-recovery" (click)="switchKind('recovery')">Use a recovery code instead</button> }
                @if (emailOffered() && kind() !== 'email') { <button type="button" class="underline" data-testid="platform-use-email" [disabled]="busy()" (click)="chooseEmail()">Send a code to my e-mail instead</button> }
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
export class PlatformLoginComponent implements OnInit, OnDestroy {
  private readonly platform = inject(PlatformAuthService);
  private readonly router = inject(Router);

  /** The server's words when it refused to restore a sign-in because of the address (see PlatformAuthService.addressRefusal). */
  protected readonly addressRefusal = this.platform.addressRefusal;

  ngOnDestroy(): void { this.stopResendCountdown(); }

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
  /** What the second step is being asked with now. */
  protected readonly kind = signal<PlatformSecondFactorKind>('totp');
  /** True when the server lists the e-mailed code for this sign-in (it is set up AND this server offers it as a second step). */
  protected readonly emailOffered = signal(false);
  /** The e-mail address with most of it hidden, as the server sends it. */
  protected readonly emailHint = signal('');
  /** The server's sentence after a code was sent ("A code is on its way."). */
  protected readonly emailNote = signal<string | null>(null);
  /** When the last code stops working, as a time of day on the person's own clock; empty when not known. */
  protected readonly emailExpiry = signal('');
  /** Seconds until another e-mailed code may be asked for (0: now). */
  protected readonly resendLeft = signal(0);
  /** The set-up code was refused as used up: this step goes on being asked until an administrator gives a new one. */
  protected readonly enrolmentUsedUp = signal(false);
  protected readonly enrolmentLength = computed(() => this.code().replace(/[\s-]/g, '').length);
  protected readonly recoveryCodes = signal<readonly string[]>([]);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  /** The one-use ticket of the step on show. Memory only: it is not written to the address, to storage or to the page. */
  private ticket = '';
  private factors: readonly { kind: string; label: string }[] = [];
  private resendTimer: ReturnType<typeof setInterval> | null = null;

  /** The names of the authenticator apps only (the e-mailed code has no device to name). */
  protected deviceNames(): string {
    const names = this.factors.filter((f) => f.kind === 'totp').map((f) => f.label).filter((l) => l.length > 0);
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
    const emailFactor = (next.factors ?? []).find((f) => f.kind === 'email');
    this.emailOffered.set(next.step === 'second_factor' && !!emailFactor && (next.allowedKinds ?? []).includes('email'));
    this.emailHint.set(emailFactor?.emailHint ?? '');
    this.forgetEmailCode();
    this.kind.set('totp');
    this.enrolmentUsedUp.set(false);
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
    this.emailOffered.set(false);
    this.emailHint.set('');
    this.forgetEmailCode();
    this.kind.set('totp');
    this.enrolmentUsedUp.set(false);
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

  /** The authenticator app or a recovery code (the e-mailed code is chosen with chooseEmail, which asks the server to send it). */
  protected switchKind(kind: PlatformSecondFactorKind): void {
    this.kind.set(kind);
    this.stopResendCountdown();
    this.code.set('');
    this.error.set(null);
  }

  /** The set-up code an administrator gave the person, typed as they like (lower case, dashes, spaces: the server reads it). The code is emptied from the box the moment it is sent. */
  protected async submitEnrolmentCode(): Promise<void> {
    if (this.enrolmentLength() < 8 || this.enrolmentUsedUp()) return;
    const typed = this.code().trim();
    this.busy.set(true);
    this.error.set(null);
    this.code.set('');
    try {
      await this.take(await firstValueFrom(this.platform.submitEnrolmentCode(this.ticket, typed)));
    } catch (err) {
      const e = toApiError(err);
      if (e.status === 401 && /used up/i.test(e.message)) { this.enrolmentUsedUp.set(true); this.error.set(e.message); }
      else this.refused(e);
    } finally { this.busy.set(false); }
  }

  /** "Send a code to my e-mail instead": asks the server to send one and shows the box for its six digits. */
  protected async chooseEmail(): Promise<void> {
    await this.sendEmailCode(true);
  }

  /**
   * Asks the server for an e-mailed code (the ticket stays good, so the app and the recovery codes still work). Words the server may answer with are shown as given: a code was sent a moment ago, too many
   * were asked for. "That second step is not available." takes the person back to the other two; a ticket that has run out starts the sign-in again.
   */
  protected async sendEmailCode(first = false): Promise<void> {
    if (this.busy() || (!first && this.resendLeft() > 0)) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const said = await firstValueFrom(this.platform.beginEmailCode(this.ticket));
      this.kind.set('email');
      this.code.set('');
      this.emailHint.set(said.result.emailHint || this.emailHint());
      this.emailNote.set(said.message ?? 'A code is on its way.');
      this.emailExpiry.set(timeOfDay(said.result.expiresAtUtc));
      this.startResendCountdown(secondsUntil(said.result.resendAfterUtc));
    } catch (err) {
      const e = toApiError(err);
      if (e.status === 400 && EMAIL_NOT_AVAILABLE.test(e.message)) {
        this.emailOffered.set(false);
        this.switchKind('totp');
        this.error.set(e.message);
      } else if (e.status === 400) {
        // "Wait a minute" or "too many codes": a code may well have been sent before, so the box for it is shown with the server's words, and another may be asked for in a minute.
        this.kind.set('email');
        this.emailNote.set(null);
        this.startResendCountdown(60);
        this.error.set(e.message);
      } else this.refused(e);
    } finally { this.busy.set(false); }
  }

  private startResendCountdown(seconds: number): void {
    this.stopResendCountdown();
    this.resendLeft.set(Math.max(0, Math.ceil(seconds)));
    if (this.resendLeft() <= 0) return;
    this.resendTimer = setInterval(() => {
      const left = this.resendLeft() - 1;
      this.resendLeft.set(Math.max(0, left));
      if (left <= 0) this.stopResendCountdown();
    }, 1000);
  }

  private stopResendCountdown(): void {
    if (this.resendTimer) clearInterval(this.resendTimer);
    this.resendTimer = null;
  }

  private forgetEmailCode(): void {
    this.stopResendCountdown();
    this.resendLeft.set(0);
    this.emailNote.set(null);
    this.emailExpiry.set('');
  }

  protected async submitSecondFactor(): Promise<void> {
    const kind: PlatformSecondFactorKind = this.kind();
    const typed = this.code().replace(/\s+/g, '');
    this.busy.set(true);
    this.error.set(null);
    this.code.set(''); // the code has done its work as soon as it is sent
    try {
      await this.take(await firstValueFrom(this.platform.verifySecondFactor(this.ticket, kind, typed)));
    } catch (err) {
      const e = toApiError(err);
      // A locked account or address (423) keeps its words on this step too; the start-again link is below.
      this.refused(e);
    } finally { this.busy.set(false); }
  }
}

/** A time of day on the person's own clock (an instant, so the clock of the server does not matter); empty when the server sent none. */
function timeOfDay(utc: string | null | undefined): string {
  const t = Date.parse(utc ?? '');
  return Number.isNaN(t) ? '' : new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * How long to wait before another e-mailed code may be asked for: the server's moment, but never longer than a minute from now (the server lets one go out a minute after the last), so that a clock
 * that is wrong cannot keep the button off for long. When the clock is wrong the other way the server still says "wait a minute" and that is shown as it is.
 */
function secondsUntil(utc: string | null | undefined): number {
  const t = Date.parse(utc ?? '');
  if (Number.isNaN(t)) return 60;
  return Math.min(60, Math.max(0, (t - Date.now()) / 1000));
}
