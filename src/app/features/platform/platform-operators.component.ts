import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { OperatorDelivery, PlatformFactorsResetDto, PlatformOperatorListItemDto, PlatformRole, ROLE_LABEL } from '../../core/models/support.model';
import { toApiError } from '../../core/services/api.util';
import { PlatformSecurityState } from '../../core/services/platform-security.services';
import { PlatformSupportApi } from '../../core/services/support.services';
import { PlatformAuthService } from '../../core/services/subscription.services';
import { ConfirmService, DialogComponent, ToastService } from '../../shared/ui/feedback';
import { StatusBadgeComponent } from '../../shared/ui/ui-kit.components';

const CLOSE_CODE = { title: 'Close without noting the code?', message: 'The one-time code is shown only now. If you close this without giving it to the person, you would have to reset their second step again to get a new one.', confirmLabel: 'Close it', danger: true } as const;

/**
 * The people who run ZestPoint: add operators, set their role, switch them off. Administrators only.
 *
 * Operator security programme, batch C: a new operator can be given an e-mailed link to choose their own password instead of a typed one (the default when the server can send e-mail); a row can be
 * sent a fresh link (`Send reset link`) or have its second step reset (`Reset second step`: the answer is a one-time set-up code, shown once in a box and dropped when the box closes); and a row says
 * when a link or a code is waiting for the person. The code is never kept: not in the list, not in storage, not in the console.
 */
@Component({
    selector: 'zp-platform-operators',
    imports: [DatePipe, FormsModule, DialogComponent, StatusBadgeComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div><h1 class="text-2xl font-bold">Operators</h1>
        <p class="text-sm text-ink/70">Support agents answer tickets and log notes. Support leads also assign, change status, manage people and customer records. Administrators also run billing and operators.</p></div>
      <button type="button" class="btn-primary" data-testid="op-new" (click)="openNew()">Add operator</button>
    </div>
    @if (error()) { <p class="sys-alert sys-alert-danger my-3" role="alert" data-testid="op-error">{{ error() }}</p> }
    <div class="app-card mt-3 overflow-x-auto p-0"><table class="app-table" data-testid="op-table"><thead><tr><th>Name</th><th>E-mail</th><th>Role</th><th>Second step</th><th>Status</th><th>Last sign-in</th><th></th></tr></thead>
      <tbody>@for (o of items(); track o.id) {
        <tr [attr.data-testid]="'op-' + o.email"><td>{{ o.displayName }}@if (o.id === myId()) { <span class="app-badge app-badge-primary ml-1">You</span> }</td><td>{{ o.email }}</td>
          <td>
            @if (o.id === myId()) { {{ roleLabel(o.role) }} } @else {
              <select class="app-input w-auto" [attr.aria-label]="'Role of ' + o.displayName" [attr.data-testid]="'op-role-' + o.email" [ngModel]="o.role" (ngModelChange)="changeRole(o, $event)">
                @for (r of roles; track r) { <option [value]="r">{{ roleLabel(r) }}</option> }</select> }
          </td>
          <td [attr.data-testid]="'op-factors-' + o.email">
            @if (o.factors.length === 0) { <span class="text-ink/70">None yet</span> }
            @else {
              @if (authenticators(o) > 0) { <span [attr.title]="factorTitle(o)">Authenticator app{{ authenticators(o) > 1 ? 's (' + authenticators(o) + ')' : '' }}</span> }
              @if (hasEmailCode(o)) { <span class="block text-xs text-ink/70" [attr.data-testid]="'op-email-code-' + o.email">E-mailed code</span> }
            }
          </td>
          <td><div class="flex flex-wrap gap-1" [attr.data-testid]="'op-status-' + o.email">
            <zp-status-badge [tone]="o.isActive ? 'success' : 'danger'">{{ o.isActive ? 'Active' : 'Switched off' }}</zp-status-badge>
            @if (o.locked) { <zp-status-badge tone="danger"><span data-testid="op-chip-locked">Locked</span></zp-status-badge> }
            @if (o.waitingForFirstSignIn) { <zp-status-badge tone="primary"><span data-testid="op-chip-waiting">Waiting for first sign-in</span></zp-status-badge> }
            @if (o.mustChangePassword) { <zp-status-badge tone="warning"><span data-testid="op-chip-change">Must choose a new password</span></zp-status-badge> }
            @if (o.resetPending) { <zp-status-badge tone="primary"><span data-testid="op-chip-reset">Reset link waiting</span></zp-status-badge> }
            @if (o.factorsResetPending) { <zp-status-badge tone="primary"><span data-testid="op-chip-factors-reset">Second step reset, waiting for the person</span></zp-status-badge> }
            @if (passwordExpiryWords(o); as words) { <zp-status-badge tone="warning"><span data-testid="op-chip-expiry">{{ words }}</span></zp-status-badge> }
          </div></td>
          <td class="whitespace-nowrap">{{ o.lastLoginAtUtc ? (o.lastLoginAtUtc | date: 'medium') : 'Never' }}</td>
          <td class="whitespace-nowrap">@if (o.id !== myId()) {
            @if (o.locked) { <button type="button" class="btn-ghost text-sm" [attr.data-testid]="'op-unlock-' + o.email" (click)="unlock(o)">Unlock</button> }
            @if (o.isActive) { <button type="button" class="btn-ghost text-sm" [attr.data-testid]="'op-sendreset-' + o.email" (click)="sendReset(o)">Send reset link</button> }
            @if (o.isActive) { <button type="button" class="btn-ghost text-sm" [attr.data-testid]="'op-resetfactors-' + o.email" (click)="openReset(o)">Reset second step</button> }
            @if (o.isActive) { <button type="button" class="btn-ghost text-sm" [attr.data-testid]="'op-signout-' + o.email" (click)="signOutEverywhere(o)">Sign out everywhere</button> }
            <button type="button" class="btn-ghost text-sm" [attr.data-testid]="'op-toggle-' + o.email" (click)="toggle(o)">{{ o.isActive ? 'Switch off' : 'Switch on' }}</button> }</td></tr> }
        @empty { <tr><td colspan="7" class="py-8 text-center text-ink/70">{{ loading() ? 'Loading...' : 'No operators.' }}</td></tr> }</tbody></table></div>

    <zp-dialog [open]="creating()" title="Add operator" (closed)="creating.set(false)">
      <form class="space-y-3" (submit)="$event.preventDefault(); create()">
        <div><label class="app-label" for="on-name">Name</label><input id="on-name" class="app-input" data-testid="op-name" [ngModel]="draft().displayName" [ngModelOptions]="{ standalone: true }" (ngModelChange)="patch({ displayName: $event })" /></div>
        <div><label class="app-label" for="on-email">E-mail (their sign-in)</label><input id="on-email" type="email" class="app-input" data-testid="op-email" [ngModel]="draft().email" [ngModelOptions]="{ standalone: true }" (ngModelChange)="patch({ email: $event })" /></div>
        <div><label class="app-label" for="on-role">Role</label><select id="on-role" class="app-input" data-testid="op-role" [ngModel]="draft().role" [ngModelOptions]="{ standalone: true }" (ngModelChange)="patch({ role: $event })">@for (r of roles; track r) { <option [value]="r">{{ roleLabel(r) }}</option> }</select></div>
        <fieldset class="space-y-1" data-testid="op-delivery">
          <legend class="app-label">How they get in</legend>
          <label class="flex items-start gap-2 text-sm"><input type="radio" name="op-delivery" class="mt-1" data-testid="op-delivery-link" [checked]="draft().delivery === 'link'" [disabled]="!emailDelivers()" (change)="patch({ delivery: 'link' })" />
            <span>E-mail them a link to choose their own password. <span class="text-ink/60">It works once and stops working in 24 hours. You never see it: it goes to their own mailbox.</span></span></label>
          <label class="flex items-start gap-2 text-sm"><input type="radio" name="op-delivery" class="mt-1" data-testid="op-delivery-password" [checked]="draft().delivery === 'password'" (change)="patch({ delivery: 'password' })" />
            <span>Type a password and give it to them in person.</span></label>
          @if (!emailDelivers()) { <p class="text-xs text-ink/70" data-testid="op-delivery-note">This server cannot send e-mail now, so a link cannot be sent. Set up e-mail first, or give a password.</p> }
        </fieldset>
        @if (draft().delivery === 'password') {
          <div><label class="app-label" for="on-pw">Initial password (at least 12 characters)</label><input id="on-pw" type="password" autocomplete="new-password" class="app-input" data-testid="op-password" [ngModel]="draft().initialPassword" [ngModelOptions]="{ standalone: true }" (ngModelChange)="patch({ initialPassword: $event })" />
            @if (strict()) { <p class="mt-1 text-xs text-ink/60" data-testid="op-password-note">Give it to them in person. It is stored hashed and never shown again. They must choose their own password at their first sign-in and set up an authenticator app, and the password you give stops working after three days if they have not signed in by then.</p> }
            @else { <p class="mt-1 text-xs text-ink/60" data-testid="op-password-note">Give it to them in person. It is stored hashed and never shown again. On a strict server they must choose their own password at their first sign-in, and set up an authenticator app.</p> }</div>
        }
        @if (createError()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="op-create-error">{{ createError() }}</p> }
        <div class="flex justify-end gap-2"><button type="button" class="btn-ghost" (click)="creating.set(false)">Cancel</button>
          <button type="submit" class="btn-primary" data-testid="op-create" [disabled]="busy() || draft().displayName.trim().length < 2 || !draft().email.includes('@') || (draft().delivery === 'password' && draft().initialPassword.length < 12)">Add operator</button></div>
      </form>
    </zp-dialog>

    <zp-dialog [open]="resetting() !== null" title="Reset second step" (closed)="leaveReset()">
      @if (resetting(); as o) {
        @if (issued(); as r) {
          <div class="space-y-3" data-testid="op-reset-result">
            <p class="text-sm font-medium">The second step of {{ o.displayName }} was reset.</p>
            <p class="sys-alert sys-alert-warning text-sm" data-testid="op-reset-warning">Check you are speaking to the person before you read this code out. Do not send it in a message or an e-mail next to the link.</p>
            <p class="select-all break-all text-center font-mono text-3xl font-bold tracking-widest" data-testid="op-reset-code">{{ r.enrolmentCode }}</p>
            <div class="flex justify-center"><button type="button" class="btn-outline text-sm" data-testid="op-reset-copy" (click)="copyCode(r.enrolmentCode)">{{ copied() ? 'Copied' : 'Copy the code' }}</button></div>
            <p class="text-sm text-ink/80" data-testid="op-reset-expiry">It works once, the person has 5 tries, and it stops working on {{ r.expiresAtUtc | date: 'medium' }} (by your clock). It is shown only now.</p>
            <p class="text-sm text-ink/80">A link to choose a new password was e-mailed to {{ o.displayName }}. They use the link first, then sign in and type this code to set up a new authenticator app.</p>
            @if (resetError()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="op-reset-error">{{ resetError() }}</p> }
            <div class="flex justify-end"><button type="button" class="btn-primary" data-testid="op-reset-done" (click)="closeReset()">Done</button></div>
          </div>
        } @else {
          <form class="space-y-3 text-sm" data-testid="op-reset-form" (submit)="$event.preventDefault(); doReset()">
            <p class="sys-alert sys-alert-warning" data-testid="op-reset-explain">This removes every second step and recovery code of {{ o.displayName }}, cancels their password and signs them out everywhere. They are e-mailed a link to choose a new password, and you get a one-time code to read out to them so that they can set up a new authenticator app. Every administrator is told by e-mail that you did it.</p>
            <div><label class="app-label" for="on-reason">Why (5 to 500 characters)</label>
              <textarea id="on-reason" rows="3" maxlength="500" class="app-input" data-testid="op-reset-reason" [ngModel]="reason()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="reason.set($event)"></textarea>
              <p class="mt-1 text-xs text-ink/60" data-testid="op-reset-count">{{ reason().trim().length }} of 500{{ reason().trim().length < 5 ? ' (at least 5)' : '' }}</p></div>
            @if (resetError()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="op-reset-error">{{ resetError() }}</p> }
            <div class="flex justify-end gap-2"><button type="button" class="btn-ghost" data-testid="op-reset-cancel" (click)="closeReset()">Cancel</button>
              <button type="submit" class="btn-primary" data-testid="op-reset-submit" [disabled]="busy() || reason().trim().length < 5 || reason().trim().length > 500">Reset second step</button></div>
          </form>
        }
      }
    </zp-dialog>
  `
})
export class PlatformOperatorsComponent implements OnInit {
  private readonly api = inject(PlatformSupportApi);
  private readonly platform = inject(PlatformAuthService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly security = inject(PlatformSecurityState);

  /** Whether the server can send e-mail now (it decides which way of adding an operator is offered first); from the same read of the server's facts that the console's banners use. */
  protected readonly emailDelivers = computed(() => this.security.snapshot()?.emailDelivers === true);
  protected readonly strict = computed(() => this.security.snapshot()?.mode === 'strict');

  protected readonly roles: readonly PlatformRole[] = ['SupportAgent', 'SupportLead', 'Admin'];
  protected readonly items = signal<readonly PlatformOperatorListItemDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly creating = signal(false);
  protected readonly createError = signal<string | null>(null);
  protected readonly draft = signal<{ displayName: string; email: string; role: PlatformRole; initialPassword: string; delivery: OperatorDelivery }>({ displayName: '', email: '', role: 'SupportAgent', initialPassword: '', delivery: 'password' });

  // Resetting a second step: the dialog, the reason typed, and the one-time code the server answers with (memory only: dropped when the box closes).
  protected readonly resetting = signal<PlatformOperatorListItemDto | null>(null);
  protected readonly issued = signal<PlatformFactorsResetDto | null>(null);
  protected readonly reason = signal('');
  protected readonly resetError = signal<string | null>(null);
  protected readonly copied = signal(false);

  protected myId(): string | null { return this.platform.session()?.id ?? null; }
  protected roleLabel(r: PlatformRole): string { return ROLE_LABEL[r]; }
  protected patch(p: Partial<ReturnType<typeof this.draft>>): void { this.draft.update((d) => ({ ...d, ...p })); }

  ngOnInit(): void {
    void this.load();
    if (!this.security.snapshot()) void this.security.load();   // the console's frame reads it when it opens; this makes sure the screen has it too
  }

  protected authenticators(o: PlatformOperatorListItemDto): number { return o.factors.filter((f) => f.kind !== 'email').length; }
  protected hasEmailCode(o: PlatformOperatorListItemDto): boolean { return o.factors.some((f) => f.kind === 'email'); }

  /** The handed-over password's last day, for a server set to strict (a relaxed one does not enforce it, so saying so would mislead); empty when none is waiting. */
  protected passwordExpiryWords(o: PlatformOperatorListItemDto): string {
    if (!this.strict() || !o.initialPasswordExpiresAtUtc || !o.mustChangePassword) return '';
    const until = Date.parse(o.initialPasswordExpiresAtUtc);
    if (Number.isNaN(until)) return '';
    return until <= Date.now() ? 'Handed-over password has run out' : `Handed-over password works until ${new Date(until).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`;
  }

  protected openNew(): void {
    this.draft.set({ displayName: '', email: '', role: 'SupportAgent', initialPassword: '', delivery: this.emailDelivers() ? 'link' : 'password' });
    this.createError.set(null);
    this.creating.set(true);
  }

  /** Reads the list. A refusal that was just said at the top of the page stays when `keepError` is set (the list is read again to show what the server holds, not to hide the refusal). */
  protected async load(keepError = false): Promise<void> {
    this.loading.set(true);
    if (!keepError) this.error.set(null);
    try { this.items.set(await firstValueFrom(this.api.operators())); } catch (err) { this.error.set(toApiError(err).message); } finally { this.loading.set(false); }
  }

  protected async create(): Promise<void> {
    const d = this.draft();
    this.busy.set(true);
    this.createError.set(null);
    try {
      const sent = d.delivery === 'link';
      // The call as it always was for a typed password; for a link there is no password in it at all.
      const said = await firstValueFrom(this.api.createOperator(sent
        ? { displayName: d.displayName.trim(), email: d.email.trim(), role: d.role, delivery: 'link' }
        : { displayName: d.displayName.trim(), email: d.email.trim(), role: d.role, initialPassword: d.initialPassword }));
      this.draft.update((x) => ({ ...x, initialPassword: '' }));   // typed once, sent once, not kept
      this.creating.set(false);
      this.toast.success(sent ? (said.message ?? 'Operator added. A link was e-mailed to them.') : 'Operator added. Give them the initial password in person.');
      await this.load();
    } catch (err) { this.createError.set(toApiError(err).message); } finally { this.busy.set(false); }
  }

  // ---- Getting an operator back in ---------------------------------------------------------------------------------------------------------

  protected async sendReset(o: PlatformOperatorListItemDto): Promise<void> {
    if (!(await this.confirm.ask({ title: `Send ${o.displayName} a link?`, message: 'A link to choose a new password is e-mailed to their own address (you do not see it). It works once and stops working in 24 hours, and using it signs them out everywhere else.', confirmLabel: 'Send the link' }))) return;
    this.error.set(null);
    try {
      const said = await firstValueFrom(this.api.sendOperatorReset(o.id));
      this.toast.success(said.message ?? 'A link was e-mailed to the operator.');
    } catch (err) { this.error.set(toApiError(err).message); }
    await this.load(this.error() !== null);
  }

  protected openReset(o: PlatformOperatorListItemDto): void {
    this.reason.set('');
    this.resetError.set(null);
    this.issued.set(null);
    this.copied.set(false);
    this.resetting.set(o);
  }

  /** Closes the box and drops everything in it: the reason, and the code if it is on show. */
  protected closeReset(): void {
    this.resetting.set(null);
    this.issued.set(null);
    this.reason.set('');
    this.resetError.set(null);
    this.copied.set(false);
    void this.load();
  }

  /** The box was closed from its corner, its backdrop or the Escape key: with the code on show that would lose it (it is shown once), so it is asked first. */
  protected async leaveReset(): Promise<void> {
    if (this.issued() && !(await this.confirm.ask(CLOSE_CODE))) return;
    this.closeReset();
  }

  protected async doReset(): Promise<void> {
    const o = this.resetting();
    const reason = this.reason().trim();
    if (!o || this.busy() || reason.length < 5 || reason.length > 500) return;
    this.busy.set(true);
    this.resetError.set(null);
    try {
      this.issued.set(await firstValueFrom(this.api.resetOperatorFactors(o.id, reason)));
      this.reason.set('');
    } catch (err) { this.resetError.set(toApiError(err).message); } finally { this.busy.set(false); }
  }

  protected async copyCode(code: string): Promise<void> {
    try { await navigator.clipboard.writeText(code); this.copied.set(true); } catch { this.resetError.set('The code could not be copied. Read it from the screen.'); }
  }

  /** What a hover over the second-step cell says: the devices and when each was last used. */
  protected factorTitle(o: PlatformOperatorListItemDto): string {
    return o.factors.map((f) => `${f.label}: ${f.lastUsedAtUtc ? 'last used ' + new Date(f.lastUsedAtUtc).toLocaleString() : 'not used yet'}`).join('; ');
  }

  protected async unlock(o: PlatformOperatorListItemDto): Promise<void> {
    if (!(await this.confirm.ask({ title: `Unlock ${o.displayName}?`, message: 'Clears the lock that too many wrong passwords or codes put on their account, so they can try again at once. A lock on an address stays.', confirmLabel: 'Unlock' }))) return;
    this.error.set(null);
    try { await firstValueFrom(this.api.unlockOperator(o.id)); this.toast.success(`${o.displayName} was unlocked.`); } catch (err) { this.error.set(toApiError(err).message); }
    await this.load();
  }

  protected async signOutEverywhere(o: PlatformOperatorListItemDto): Promise<void> {
    if (!(await this.confirm.ask({ title: `Sign out ${o.displayName} everywhere?`, message: 'Every place they are signed in to the platform is signed out at once. They can sign in again with their password and second step.', confirmLabel: 'Sign them out' }))) return;
    this.error.set(null);
    try { await firstValueFrom(this.api.signOutOperator(o.id)); this.toast.success(`${o.displayName} was signed out everywhere.`); } catch (err) { this.error.set(toApiError(err).message); }
    await this.load();
  }

  protected async changeRole(o: PlatformOperatorListItemDto, role: PlatformRole): Promise<void> {
    await this.save(o, role, o.isActive, `${o.displayName} is now a ${ROLE_LABEL[role].toLowerCase()}.`);
  }

  protected async toggle(o: PlatformOperatorListItemDto): Promise<void> {
    if (o.isActive && !(await this.confirm.ask({ title: `Switch off ${o.displayName}?`, message: 'They are signed out of the platform at once and cannot sign in again until switched back on.', confirmLabel: 'Switch off' }))) return;
    await this.save(o, o.role, !o.isActive, o.isActive ? `${o.displayName} was switched off.` : `${o.displayName} was switched on.`);
  }

  private async save(o: PlatformOperatorListItemDto, role: PlatformRole, isActive: boolean, done: string): Promise<void> {
    this.error.set(null);
    try {
      await firstValueFrom(this.api.updateOperator(o.id, { role, isActive }));
      this.toast.success(done);
    } catch (err) { this.error.set(toApiError(err).message); }
    await this.load(); // always show what the server holds, including after a refusal
  }
}
