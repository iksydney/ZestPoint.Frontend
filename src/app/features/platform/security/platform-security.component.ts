import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import type { PlatformAllowListDto, PlatformOwnFactorDto, PlatformOwnSessionDto, PlatformSecurityDto } from '../../../core/models/platform-security.model';
import { ApiError, toApiError } from '../../../core/services/api.util';
import { PlatformSecurityApi, PlatformSecurityState } from '../../../core/services/platform-security.services';
import { ConfirmService, DialogComponent, ToastService } from '../../../shared/ui/feedback';
import { PlatformRecoveryCodesComponent } from './platform-recovery-codes.component';
import { PlatformTotpSetupComponent, TotpSetupStart } from './platform-totp-setup.component';

const CLOSE_CODES = { title: 'Close without storing the codes?', message: 'The recovery codes are shown only once. If you close this now they are gone, and you would have to make new ones.', confirmLabel: 'Close it', danger: true } as const;

/** How a sign-in proved who it was, in words (`amr` of the server's list of the operator's own sign-ins). */
export function methodWords(amr: string | null): string {
  switch (amr) {
    case 'pwd': return 'Password only';
    case 'pwd,otp': return 'Password and authenticator app';
    case 'pwd,rec': return 'Password and a recovery code';
    case 'pwd,mail': return 'Password and an e-mailed code';
    default: return 'Signed in before second steps existed';
  }
}

/** A browser and system out of the text the browser sent, in a few words (nothing is promised beyond what the text says). */
export function browserWords(userAgent: string | null): string {
  if (!userAgent) return 'Unknown browser';
  const browser = /Edg\//.test(userAgent) ? 'Edge' : /OPR\/|Opera/.test(userAgent) ? 'Opera' : /Firefox\//.test(userAgent) ? 'Firefox' : /Chrome\//.test(userAgent) ? 'Chrome' : /Safari\//.test(userAgent) ? 'Safari' : 'A browser';
  const system = /Windows/.test(userAgent) ? 'Windows' : /Android/.test(userAgent) ? 'Android' : /iPhone|iPad|iOS/.test(userAgent) ? 'iPhone or iPad' : /Mac OS X|Macintosh/.test(userAgent) ? 'Mac' : /Linux/.test(userAgent) ? 'Linux' : '';
  return system ? `${browser} on ${system}` : browser;
}

/**
 * The operator's own account security (/platform/security; operator security programme, work package 9, design B14): the second steps they have and the way to add or remove one, the
 * recovery codes, their password, and where they are signed in. Every action is about the signed-in operator and nothing else; the server asks for a recent proof for the sensitive ones
 * and the console's step-up dialog gives it (core/interceptors/jwt.interceptor.ts), so a button here is pressed once and the proof, if needed, is asked for in the middle.
 */
@Component({
  selector: 'zp-platform-security',
  imports: [DatePipe, FormsModule, DialogComponent, PlatformTotpSetupComponent, PlatformRecoveryCodesComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div><h1 class="text-2xl font-bold" data-testid="sec-title">Your sign-in and security</h1>
        <p class="text-sm text-ink/70" data-testid="sec-help">How you prove who you are on the platform, and where you are signed in. Everything on this page is about your own account.</p></div>
    </div>
    @if (error()) { <p class="sys-alert sys-alert-danger my-3" role="alert" data-testid="sec-error">{{ error() }}</p> }

    @if (data(); as d) {
      <section class="app-card mt-3 space-y-2" aria-labelledby="sec-status-h" data-testid="sec-status">
        <h2 id="sec-status-h" class="text-lg font-semibold">This server</h2>
        <p data-testid="sec-mode">
          @if (d.mode === 'strict') { This server is set to <strong>strict</strong>: every operator needs a second step (a code from an authenticator app) to sign in, and has to choose their own password at the first sign-in. }
          @else { This server is set to <strong>relaxed</strong>: a second step is asked only of an operator who has set one up, and nobody is made to. This is how the server runs while the new sign-in is being rolled out. }
        </p>
        <p data-testid="sec-kinds">
          @if (d.offeredKinds.totp) { An authenticator app can be set up on this server. }
          @else { <span class="text-danger">This server cannot set up an authenticator app right now</span>: it has no secret to seal them with. Ask the person who runs the server. }
        </p>
        <p class="text-ink/70" data-testid="sec-stepup">
          @if (d.stepUpUntilUtc && stillOpen(d.stepUpUntilUtc)) { You confirmed it is you recently: changes on this page need no new code until {{ d.stepUpUntilUtc | date: 'shortTime' }}. }
          @else { Changes on this page ask you to confirm it is you first, with a code from your authenticator app{{ d.mode === 'relaxed' && d.factors.length === 0 ? ' (or your password, as you have no authenticator yet)' : '' }}. }
        </p>
        <p class="text-ink/70" data-testid="sec-password-date">Your password was {{ d.passwordChangedAtUtc ? 'last changed on ' + (d.passwordChangedAtUtc | date: 'medium') : 'never changed from the one you were given' }}.</p>
      </section>

      <section class="app-card mt-4 space-y-3" aria-labelledby="sec-factors-h" data-testid="sec-factors">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 id="sec-factors-h" class="text-lg font-semibold">Your second step</h2>
          <button type="button" class="btn-primary text-sm" data-testid="sec-add-totp" [disabled]="!d.offeredKinds.totp" (click)="openAdd()">Add an authenticator app</button>
        </div>
        @if (d.factors.length === 0) {
          <p class="sys-alert sys-alert-warning" data-testid="sec-no-factor">You have no second step yet. {{ d.mode === 'relaxed' ? 'Your password alone signs you in on this server. Add an authenticator app to protect your account.' : 'You cannot sign in again without one.' }}</p>
        } @else {
          <ul class="divide-y divide-ink/10">
            @for (f of d.factors; track f.id) {
              <li class="flex flex-wrap items-center justify-between gap-2 py-2" [attr.data-testid]="'sec-factor-' + f.label">
                <div><p class="font-medium">{{ f.label }} <span class="text-xs font-normal text-ink/60">{{ kindWords(f, d) }}</span>
                    @if (f.effective === false) { <span class="app-badge ml-1" [attr.data-testid]="'sec-notinuse-' + f.label">Not in use</span> }</p>
                  <p class="text-xs text-ink/70">Added {{ f.createdAtUtc | date: 'medium' }}. {{ f.lastUsedAtUtc ? 'Last used ' + (f.lastUsedAtUtc | date: 'medium') + '.' : 'Not used yet.' }}</p>
                  @if (f.effective === false) { <p class="text-xs text-ink/80" [attr.data-testid]="'sec-notinuse-why-' + f.label">{{ notInUseWords(f) }}</p> }</div>
                <button type="button" class="btn-ghost text-sm" [attr.data-testid]="'sec-remove-' + f.label" (click)="remove(f)">Remove</button>
              </li>
            }
          </ul>
        }
        @if (d.emailOffer; as offer) {
          <div class="space-y-2 border-t border-ink/10 pt-3" data-testid="sec-email">
            <h3 class="font-medium">E-mailed code</h3>
            <p class="text-sm text-ink/80">An extra second step: a six-digit code sent to {{ offer.emailHint || 'your e-mail address' }} when you sign in. It never replaces an authenticator app (you need one as well), and Administrators do not use it.</p>
            @if (hasEmailFactor(d)) { <p class="text-sm" data-testid="sec-email-state">It is set up. You can remove it in the list above.</p> }
            @else if (offer.offered && d.offeredKinds.email) { <button type="button" class="btn-outline text-sm" data-testid="sec-add-email" (click)="openEmail()">Set up an e-mailed code</button> }
            @else {
              <p class="text-sm" data-testid="sec-email-why">{{ emailWhy(d) }}</p>
              @if (offer.blockedUntilUtc) { <p class="text-sm text-ink/70" data-testid="sec-email-until">It can be set up again from {{ offer.blockedUntilUtc | date: 'medium' }}.</p> }
            }
          </div>
        }
      </section>

      @if (d.allowList; as list) {
        <section class="app-card mt-4 space-y-2" aria-labelledby="sec-allowlist-h" data-testid="sec-allowlist">
          <h2 id="sec-allowlist-h" class="text-lg font-semibold">Where operators can sign in from</h2>
          <p data-testid="sec-allowlist-mode">{{ allowListWords(list) }}</p>
          @if (list.mode !== 'off') {
            <p class="text-ink/80" data-testid="sec-allowlist-yours">{{ yourAddressWords(list) }}</p>
            <p class="text-ink/70" data-testid="sec-allowlist-size">The list holds {{ list.entries }} {{ list.entries === 1 ? 'entry' : 'entries' }}. It is not shown here.</p>
          }
          <p class="text-xs text-ink/70" data-testid="sec-allowlist-setting">The list is a setting of the server, kept by the person who runs it. It cannot be changed on this screen.</p>
        </section>
      }

      <section class="app-card mt-4 space-y-2" aria-labelledby="sec-recovery-h" data-testid="sec-recovery">
        <h2 id="sec-recovery-h" class="text-lg font-semibold">Recovery codes</h2>
        <p class="text-sm">Ten single-use codes that let you sign in if you lose your phone. They are shown once, when they are made.</p>
        <p data-testid="sec-recovery-left">
          @if (d.factors.length === 0 && d.recoveryCodesLeft === 0) { None yet: they are made when you set up your first authenticator app. }
          @else { <strong>{{ d.recoveryCodesLeft }}</strong> of 10 still unused.{{ d.recoveryCodesLeft <= 2 ? ' Make new ones soon.' : '' }} }
        </p>
        @if (d.factors.length > 0) { <button type="button" class="btn-outline text-sm" data-testid="sec-recovery-new" (click)="newCodes()">Make new recovery codes</button> }
      </section>

      <section class="app-card mt-4 space-y-3" aria-labelledby="sec-password-h" data-testid="sec-password">
        <h2 id="sec-password-h" class="text-lg font-semibold">Change your password</h2>
        <form class="grid max-w-md gap-3" (submit)="$event.preventDefault(); changePassword()" aria-label="Change your password">
          <div><label class="app-label" for="sp-cur">Your password now</label><input id="sp-cur" type="password" class="app-input" autocomplete="current-password" data-testid="sec-pw-current" [ngModel]="pwCurrent()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="pwCurrent.set($event)" /></div>
          <div><label class="app-label" for="sp-new">New password (at least 12 characters)</label><input id="sp-new" type="password" class="app-input" autocomplete="new-password" data-testid="sec-pw-new" [ngModel]="pwNew()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="pwNew.set($event)" /></div>
          <div><label class="app-label" for="sp-new2">New password again</label><input id="sp-new2" type="password" class="app-input" autocomplete="new-password" data-testid="sec-pw-new2" [ngModel]="pwNew2()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="pwNew2.set($event)" /></div>
          @if (pwError()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="sec-pw-error">{{ pwError() }}</p> }
          <div><button type="submit" class="btn-primary text-sm" data-testid="sec-pw-save" [disabled]="busy() || !pwCurrent() || pwNew().length < 12 || pwNew() !== pwNew2()">Change password</button></div>
        </form>
        <p class="text-xs text-ink/70">Changing it signs you out of every other place you are signed in.</p>
      </section>

      <section class="app-card mt-4 space-y-3" aria-labelledby="sec-sessions-h" data-testid="sec-sessions">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 id="sec-sessions-h" class="text-lg font-semibold">Where you are signed in</h2>
          @if (othersCount(d) > 0) { <button type="button" class="btn-outline text-sm" data-testid="sec-signout-others" (click)="signOutOthers()">Sign out everywhere else</button> }
        </div>
        <div class="overflow-x-auto"><table class="app-table"><thead><tr><th>Browser</th><th>Address</th><th>How you signed in</th><th>Signed in</th><th>Last seen</th><th></th></tr></thead>
          <tbody>@for (s of d.sessions; track s.id) {
            <tr [attr.data-testid]="'sec-session-' + (s.current ? 'current' : s.id)">
              <td>{{ browser(s) }}@if (s.current) { <span class="app-badge app-badge-primary ml-1" data-testid="sec-session-this">This one</span> }</td>
              <td>{{ s.ipAddress ?? 'Unknown' }}</td><td>{{ method(s) }}</td>
              <td class="whitespace-nowrap">{{ s.signedInAtUtc | date: 'medium' }}</td>
              <td class="whitespace-nowrap">{{ s.lastSeenAtUtc ? (s.lastSeenAtUtc | date: 'medium') : '' }}</td>
              <td>@if (!s.current) { <button type="button" class="btn-ghost text-sm" [attr.data-testid]="'sec-signout-' + s.id" (click)="signOutOne(s)">Sign out</button> }</td></tr>
          } @empty { <tr><td colspan="6" class="py-6 text-center text-ink/70">No sign-ins.</td></tr> }</tbody></table></div>
      </section>
    } @else if (loading()) {
      <p class="mt-4 text-ink/70" data-testid="sec-loading">Loading...</p>
    }

    <zp-dialog [open]="adding()" title="Add an authenticator app" (closed)="leaveAdd()">
      @if (adding()) {
        @if (newCodesShown().length > 0) {
          <div data-testid="sec-add-done"><p class="mb-2 text-sm font-medium">Your authenticator app is set up. These are your recovery codes.</p>
            <zp-platform-recovery-codes [codes]="newCodesShown()" continueLabel="Done" (acknowledged)="closeAdd()" /></div>
        } @else {
          <zp-platform-totp-setup [begin]="beginTotp" [confirm]="confirmTotp" [cancellable]="true" (cancelled)="closeAdd()" />
        }
      }
    </zp-dialog>

    <zp-dialog [open]="emailOpen()" title="Set up an e-mailed code" (closed)="closeEmail()">
      @if (emailOpen()) {
        <form class="space-y-3 text-sm" data-testid="sec-email-dialog" (submit)="$event.preventDefault(); confirmEmail()">
          @if (emailLoading()) { <p class="text-ink/70" data-testid="sec-email-loading">Sending a code to your e-mail address...</p> }
          @else if (emailSent(); as sent) {
            <p class="font-medium" role="status" data-testid="sec-email-sent">{{ emailNote() ?? 'A code is on its way.' }}</p>
            <p data-testid="sec-email-hint">It was sent to {{ sent.emailHint }} and stops working at {{ sent.expiresAtUtc | date: 'shortTime' }}. Type the six digits here to finish.</p>
            <div><label class="app-label" for="sec-email-code">The six digits from the e-mail</label>
              <input id="sec-email-code" class="app-input" inputmode="numeric" autocomplete="one-time-code" maxlength="12" data-testid="sec-email-code" [ngModel]="emailCode()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="emailCode.set($event)" /></div>
          }
          @if (emailError()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="sec-email-error">{{ emailError() }}</p> }
          <div class="flex flex-wrap justify-end gap-2">
            <button type="button" class="btn-ghost" data-testid="sec-email-cancel" (click)="closeEmail()">Cancel</button>
            @if (!emailLoading()) { <button type="button" class="btn-outline" data-testid="sec-email-resend" [disabled]="emailBusy()" (click)="sendEmail()">{{ emailSent() ? 'Send a new code' : 'Try again' }}</button> }
            @if (emailSent()) { <button type="submit" class="btn-primary" data-testid="sec-email-confirm" [disabled]="emailBusy() || emailCode().replace(' ', '').length < 6">{{ emailBusy() ? 'Checking...' : 'Confirm' }}</button> }
          </div>
        </form>
      }
    </zp-dialog>

    <zp-dialog [open]="codesOpen()" title="Your new recovery codes" (closed)="leaveCodes()">
      @if (codesOpen()) {
        <zp-platform-recovery-codes [codes]="newCodesShown()" continueLabel="Done" (acknowledged)="closeCodes()" />
      }
    </zp-dialog>
  `
})
export class PlatformSecurityComponent implements OnInit {
  private readonly api = inject(PlatformSecurityApi);
  private readonly state = inject(PlatformSecurityState);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);

  protected readonly data = signal<PlatformSecurityDto | null>(null);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly adding = signal(false);
  protected readonly codesOpen = signal(false);

  // The e-mailed code's set-up (a dialog of its own). The one-use ticket and the code live here in memory only; the code is emptied the moment it is sent.
  protected readonly emailOpen = signal(false);
  protected readonly emailLoading = signal(false);
  protected readonly emailBusy = signal(false);
  protected readonly emailSent = signal<{ emailHint: string; expiresAtUtc: string } | null>(null);
  protected readonly emailNote = signal<string | null>(null);
  protected readonly emailCode = signal('');
  protected readonly emailError = signal<string | null>(null);
  private emailTicket = '';
  /** The recovery codes of the change just made (the first authenticator, or "make new codes"): shown once, dropped when the box closes. */
  protected readonly newCodesShown = signal<readonly string[]>([]);

  protected readonly pwCurrent = signal('');
  protected readonly pwNew = signal('');
  protected readonly pwNew2 = signal('');
  protected readonly pwError = signal<string | null>(null);

  protected browser(s: PlatformOwnSessionDto): string { return browserWords(s.userAgent); }
  protected method(s: PlatformOwnSessionDto): string { return methodWords(s.amr); }
  protected stillOpen(untilUtc: string): boolean { return Date.parse(untilUtc) > Date.now(); }

  protected kindWords(f: PlatformOwnFactorDto, d: PlatformSecurityDto): string {
    if (f.kind === 'email') return d.emailOffer?.emailHint ? `sent to ${d.emailOffer.emailHint}` : 'sent to your e-mail address';
    return 'authenticator app';
  }

  /** Why the server keeps a second step but does not use it, in plain words (the server's reason word is the key). */
  protected notInUseWords(f: PlatformOwnFactorDto): string {
    switch (f.notInUseReason) {
      case 'administrator': return 'Administrators do not use the e-mailed code, so it is kept but not asked for.';
      case 'no_authenticator': return 'The e-mailed code only goes with an authenticator app, and you have none that works now, so it is kept but not asked for.';
      case 'cannot_be_read': return 'The server cannot read this authenticator app now, so it is kept but not asked for. Ask the person who runs the server.';
      default: return 'The server keeps it but does not ask for it now.';
    }
  }

  protected hasEmailFactor(d: PlatformSecurityDto): boolean { return d.factors.some((f) => f.kind === 'email'); }

  /** Why the e-mailed code cannot be set up now: the server's own sentence when it sent one. */
  protected emailWhy(d: PlatformSecurityDto): string {
    return d.emailOffer?.message ?? 'This server cannot set up an e-mailed code right now. Ask the person who runs the server.';
  }

  protected allowListWords(list: PlatformAllowListDto): string {
    switch (list.mode) {
      case 'enforcing': return 'This server only accepts operator sign-ins from the addresses on its list.';
      case 'report_only': return 'This server keeps a list of the addresses operators may sign in from, but it only reports for now: a sign-in from an address that is not on the list is written down and still allowed.';
      default: return 'This server does not limit the addresses operators can sign in from.';
    }
  }

  protected yourAddressWords(list: PlatformAllowListDto): string {
    const address = list.yourAddress ? `Your address now is ${list.yourAddress}` : 'The server does not know your address now';
    if (list.yourAddressAllowed === true) return `${address}: it is on the list.`;
    if (list.yourAddressAllowed === false) return `${address}: it is not on the list.`;
    return `${address}.`;
  }
  protected othersCount(d: PlatformSecurityDto): number { return d.sessions.filter((s) => !s.current).length; }

  ngOnInit(): void { void this.load(); }

  /** Reads the screen's facts. It leaves `error` alone: an action that failed sets it and then reloads, and its words must stay on screen (each action clears the old ones as it starts). */
  protected async load(): Promise<void> {
    this.loading.set(true);
    try {
      const d = await firstValueFrom(this.api.get());
      this.data.set(d);
      this.state.adopt(d);
    } catch (err) { this.error.set(toApiError(err).message); } finally { this.loading.set(false); }
  }

  // ---- Adding an authenticator ----------------------------------------------------------------------------------------------------------

  protected openAdd(): void { this.newCodesShown.set([]); this.adding.set(true); }

  protected closeAdd(): void {
    this.adding.set(false);
    this.newCodesShown.set([]);
    void this.load();
  }

  /** The box was closed from its corner, its backdrop or the Escape key. With the recovery codes on show that would lose them (they are shown once), so it is asked first. */
  protected async leaveAdd(): Promise<void> {
    if (this.newCodesShown().length > 0 && !(await this.confirm.ask(CLOSE_CODES))) return;
    this.closeAdd();
  }

  /** The set-up component's two calls. The ticket of the set-up stays in this closure and is used by the confirm call only. */
  private ticket = '';

  protected readonly beginTotp = async (): Promise<TotpSetupStart> => {
    const begin = await firstValueFrom(this.api.totpBegin());
    this.ticket = begin.ticket;
    return { secret: begin.secret, otpauthUri: begin.otpauthUri };
  };

  protected readonly confirmTotp = async (code: string, label: string): Promise<void> => {
    const change = await firstValueFrom(this.api.totpConfirm(this.ticket, code, label));
    if (change.recoveryCodes && change.recoveryCodes.length > 0) {
      this.newCodesShown.set(change.recoveryCodes);   // the first authenticator also made the ten codes: shown now, once
    } else {
      this.toast.success('Authenticator app added.');
      this.closeAdd();
    }
  };

  // ---- Setting up the e-mailed code ---------------------------------------------------------------------------------------------------------

  /** Opens the box and asks the server to e-mail a code at once (a recent proof is asked for in the middle, if needed). */
  protected openEmail(): void {
    this.emailOpen.set(true);
    this.emailError.set(null);
    this.emailSent.set(null);
    this.emailCode.set('');
    void this.sendEmail();
  }

  protected closeEmail(): void {
    this.emailOpen.set(false);
    this.emailTicket = '';
    this.emailCode.set('');
    this.emailSent.set(null);
    this.emailNote.set(null);
    this.emailError.set(null);
    void this.load();
  }

  /** The server e-mails a code (a new one ends the one before). Its refusals ("add an authenticator first", "paused", too many codes) are shown as the server words them. */
  protected async sendEmail(): Promise<void> {
    if (this.emailBusy()) return;
    this.emailBusy.set(true);
    this.emailLoading.set(this.emailSent() === null);
    this.emailError.set(null);
    this.emailCode.set('');
    try {
      const said = await firstValueFrom(this.api.emailBegin());
      this.emailTicket = said.result.ticket;
      this.emailSent.set({ emailHint: said.result.emailHint, expiresAtUtc: said.result.expiresAtUtc });
      this.emailNote.set(said.message);
    } catch (err) { this.emailError.set(toApiError(err).message); } finally { this.emailLoading.set(false); this.emailBusy.set(false); }
  }

  /** The code from the e-mail goes with the ticket; the box is emptied as it is sent. A wrong code says so and the box stays; a set-up that ran out starts again. */
  protected async confirmEmail(): Promise<void> {
    const typed = this.emailCode().replace(/\s+/g, '');
    if (this.emailBusy() || typed.length < 6 || !this.emailTicket) return;
    this.emailBusy.set(true);
    this.emailError.set(null);
    this.emailCode.set('');
    try {
      await firstValueFrom(this.api.emailConfirm(this.emailTicket, typed));
      this.toast.success('E-mailed code added.');
      this.closeEmail();
    } catch (err) {
      const e: ApiError = toApiError(err);
      this.emailError.set(e.message);
      if (/start again/i.test(e.message)) { this.emailTicket = ''; this.emailSent.set(null); }
    } finally { this.emailBusy.set(false); }
  }

  // ---- Removing one, new recovery codes ---------------------------------------------------------------------------------------------------

  protected async remove(f: PlatformOwnFactorDto): Promise<void> {
    const ok = await this.confirm.ask({
      title: `Remove ${f.label}?`,
      message: f.kind === 'email'
        ? 'You will no longer be asked for, or able to use, a code sent to your e-mail address at sign-in. Your authenticator apps and recovery codes are not changed.'
        : 'You will no longer be able to sign in with codes from this authenticator app. If it is your only one on a strict server, the server will refuse until you add another.',
      confirmLabel: 'Remove it', danger: true
    });
    if (!ok) return;
    this.error.set(null);
    try {
      await firstValueFrom(this.api.removeFactor(f.id));
      this.toast.success(f.kind === 'email' ? 'E-mailed code removed.' : `${f.label} was removed.`);
    } catch (err) { this.error.set(toApiError(err).message); }
    await this.load();
  }

  protected async newCodes(): Promise<void> {
    const ok = await this.confirm.ask({ title: 'Make new recovery codes?', message: 'The ten you have now (the ones not used yet) stop working at once, and ten new ones are shown. They are shown only once.', confirmLabel: 'Make new codes' });
    if (!ok) return;
    this.error.set(null);
    try {
      const change = await firstValueFrom(this.api.newRecoveryCodes());
      this.newCodesShown.set(change.recoveryCodes ?? []);
      this.codesOpen.set(true);
    } catch (err) { this.error.set(toApiError(err).message); }
    await this.load();
  }

  protected closeCodes(): void { this.codesOpen.set(false); this.newCodesShown.set([]); }

  protected async leaveCodes(): Promise<void> {
    if (!(await this.confirm.ask(CLOSE_CODES))) return;
    this.closeCodes();
  }

  // ---- Password -------------------------------------------------------------------------------------------------------------------------------

  protected async changePassword(): Promise<void> {
    if (this.busy() || this.pwNew().length < 12 || this.pwNew() !== this.pwNew2()) return;
    this.busy.set(true);
    this.pwError.set(null);
    try {
      await firstValueFrom(this.api.changePassword(this.pwCurrent(), this.pwNew()));
      this.pwCurrent.set(''); this.pwNew.set(''); this.pwNew2.set('');
      this.toast.success('Your password was changed. Your other sign-ins were ended.');
      await this.load();
    } catch (err) { this.pwError.set(toApiError(err).message); } finally { this.busy.set(false); }
  }

  // ---- Sign-ins -------------------------------------------------------------------------------------------------------------------------------

  protected async signOutOne(s: PlatformOwnSessionDto): Promise<void> {
    if (!(await this.confirm.ask({ title: 'Sign out this sign-in?', message: `${browserWords(s.userAgent)}${s.ipAddress ? ' at ' + s.ipAddress : ''} is signed out at once.`, confirmLabel: 'Sign out' }))) return;
    this.error.set(null);
    try { await firstValueFrom(this.api.revokeSession(s.id)); this.toast.success('That sign-in was ended.'); } catch (err) { this.error.set(toApiError(err).message); }
    await this.load();
  }

  protected async signOutOthers(): Promise<void> {
    if (!(await this.confirm.ask({ title: 'Sign out everywhere else?', message: 'Every other place you are signed in is signed out at once. This one stays.', confirmLabel: 'Sign them out' }))) return;
    this.error.set(null);
    try { await firstValueFrom(this.api.signOutOthers()); this.toast.success('Every other sign-in was ended.'); } catch (err) { this.error.set(toApiError(err).message); }
    await this.load();
  }
}
