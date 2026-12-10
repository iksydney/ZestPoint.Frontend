import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  MessagingKindsDto, ProviderActionResultDto, ProviderChangeDto, ProviderDto, ProviderTestResultDto, ProvidersDto, TestProviderRequest
} from '../../../core/models/platform-messaging.model';
import { PLATFORM_PERMISSIONS } from '../../../core/models/support.model';
import { Said, toApiError } from '../../../core/services/api.util';
import { PlatformMessagingApi } from '../../../core/services/platform-messaging.services';
import { PlatformAuthService } from '../../../core/services/subscription.services';
import { ConfirmService } from '../../../shared/ui/feedback';
import { ChangeAction, EmailChangesComponent } from './email-changes.component';
import { EmailConfirmComponent } from './email-confirm.component';
import { MODE_WORDS, waitingWords } from './email-labels';
import { EmailProviderCardComponent, ProviderAction } from './email-provider-card.component';
import { EmailProviderFormComponent, ProviderFormSave } from './email-provider-form.component';

type ConfirmKind = 'activate' | 'fallback' | 'swap' | 'disable' | 'delete' | 'reseal' | 'approve';
interface ConfirmState { readonly kind: ConfirmKind; readonly provider: ProviderDto | null; readonly change: ProviderChangeDto | null; readonly title: string; readonly lines: readonly string[]; readonly label: string; readonly danger: boolean }
interface Notice { readonly tone: 'success' | 'warning' | 'danger'; readonly text: string; readonly more: string | null }

/**
 * The Providers tab of the E-mail screen: who carries ZestPoint's mail now and who takes over, the credential key, one card for each provider, the changes that are waiting and the dialogs for
 * adding, editing and switching. Every word the server says about an action is shown as it is said; the screen only adds what a person needs to know next.
 * No secret is ever held here: the form and the password dialog hand their text over once and empty their boxes.
 */
@Component({
  selector: 'zp-email-providers',
  imports: [DatePipe, EmailProviderCardComponent, EmailChangesComponent, EmailProviderFormComponent, EmailConfirmComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (state() === 'loading') { <p class="app-card text-sm" role="status" data-testid="email-providers-loading">Reading the providers...</p> }
    @else if (state() === 'failed') {
      <div class="sys-alert sys-alert-danger" role="alert" data-testid="email-providers-error">{{ error() }}
        <button type="button" class="btn-outline ml-2 min-h-[2.75rem]" data-testid="email-providers-retry" (click)="load()">Try again</button></div>
    } @else if (data(); as d) {
      @if (notice(); as n) {
        <div class="sys-alert flex flex-wrap items-start justify-between gap-2" [class.sys-alert-success]="n.tone === 'success'" [class.sys-alert-warning]="n.tone === 'warning'" [class.sys-alert-danger]="n.tone === 'danger'"
             [attr.role]="n.tone === 'danger' ? 'alert' : 'status'" data-testid="email-notice">
          <div><p data-testid="email-notice-text">{{ n.text }}</p>@if (n.more) { <p class="mt-1 font-normal" data-testid="email-notice-more">{{ n.more }}</p> }</div>
          <button type="button" class="btn-ghost min-h-[2.75rem]" data-testid="email-notice-dismiss" (click)="notice.set(null)">Dismiss</button>
        </div>
      }

      <section class="app-card space-y-2" aria-labelledby="email-routing-title" data-testid="email-routing">
        <h2 id="email-routing-title" class="text-lg font-semibold">Who sends the mail</h2>
        @if (primary(); as p) {
          <p data-testid="email-routing-strip">Mail is sent by <strong data-testid="email-routing-primary">{{ p.name }}</strong>;
            @if (fallback(); as f) { if it fails, by <strong data-testid="email-routing-fallback">{{ f.name }}</strong>. }
            @else { <span data-testid="email-routing-fallback">there is no fallback, so if it fails the message waits and is tried again.</span> }</p>
          @if (d.routing.changedAtUtc) { <p class="text-xs text-ink/70">Last changed by {{ d.routing.changedBy }} on {{ d.routing.changedAtUtc | date: 'd MMM yyyy, HH:mm' }}.</p> }
        } @else {
          <p data-testid="email-routing-strip"><strong>No provider is carrying mail yet</strong>, so ZestPoint's own mail (replies to support tickets, alerts and the rest) is not sent. Add a provider, send yourself a test message and make it primary.</p>
        }
        @if (!d.routing.delivers) { <p class="sys-alert sys-alert-warning" role="status" data-testid="email-not-delivering">This server cannot send mail on its own account right now: {{ notDeliveringReason() }}</p> }
        @if (d.routing.forcedFromHost) { <p class="sys-alert sys-alert-warning" role="status" data-testid="email-forced">The server is set to use only its own mail settings, so the providers below are ignored until that setting is taken away.</p> }
        @if (d.emailMode !== 'Live') { <p class="sys-alert sys-alert-info" role="status" data-testid="email-mode" [attr.data-mode]="d.emailMode">{{ modeWords(d.emailMode) }}@if (allowList().length) { Allowed addresses: {{ allowList().join(', ') }}. }</p> }
        @if (canManage() && primary() && fallback()) {
          <button type="button" class="btn-outline min-h-[2.75rem]" data-testid="email-swap" (click)="ask('swap', null, null)">Swap primary and fallback</button>
        }
      </section>

      <section class="app-card space-y-2" aria-labelledby="email-vault-title" data-testid="email-vault">
        <h2 id="email-vault-title" class="text-lg font-semibold">Credential key</h2>
        @if (d.vault.configured) {
          <p data-testid="email-vault-status">A key is set (id <strong>{{ d.vault.currentKeyId }}</strong>). Passwords and keys typed on this screen are kept sealed under it and are never shown again, only a mask.</p>
          @if (d.vault.sealedUnderKey.length) {
            <ul class="text-sm text-ink/80" data-testid="email-vault-keys">
              @for (k of d.vault.sealedUnderKey; track k.keyId) { <li>Key {{ k.keyId }}: {{ k.count }} sealed secret{{ k.count === 1 ? '' : 's' }}@if (k.isCurrent) { (the current key) }</li> }
            </ul>
          }
        } @else {
          <p class="sys-alert sys-alert-warning" role="status" data-testid="email-vault-status">No credential key is set on this server, so passwords and keys cannot be saved on this screen. Providers can still use the server's own settings. {{ d.vault.keyHint }}</p>
        }
        @for (problem of d.vault.problems; track $index) { <p class="sys-alert sys-alert-danger" role="alert">{{ problem }}</p> }
        @if (d.vault.unopenable > 0) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="email-vault-unopenable">{{ d.vault.unopenable }} saved secret{{ d.vault.unopenable === 1 ? '' : 's' }} cannot be opened with the keys this server has. The provider that holds {{ d.vault.unopenable === 1 ? 'it' : 'them' }} cannot be used until you type {{ d.vault.unopenable === 1 ? 'it' : 'them' }} again.</p> }
        @if (d.vault.notUnderCurrentKey > 0) {
          <p class="text-sm" data-testid="email-vault-reseal-hint">{{ d.vault.notUnderCurrentKey }} saved secret{{ d.vault.notUnderCurrentKey === 1 ? ' is' : 's are' }} sealed under an older key. Re-seal moves {{ d.vault.notUnderCurrentKey === 1 ? 'it' : 'them' }} to the current key, so the older key can be taken out of the server's settings.</p>
          @if (canManage()) { <button type="button" class="btn-outline min-h-[2.75rem]" data-testid="email-reseal" (click)="ask('reseal', null, null)">Re-seal to the current key</button> }
        }
      </section>

      <zp-email-changes [changes]="d.changes" [canManage]="canManage()" (act)="changeAction($event)" />

      <section class="space-y-3" aria-labelledby="email-list-title">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 id="email-list-title" class="text-lg font-semibold">Providers</h2>
          <span class="flex flex-wrap gap-2">
            <button type="button" class="btn-outline min-h-[2.75rem]" data-testid="email-providers-refresh" [disabled]="refreshing()" (click)="load(true)">{{ refreshing() ? 'Reading...' : 'Refresh' }}</button>
            @if (canManage()) { <button type="button" class="btn-primary min-h-[2.75rem]" data-testid="email-add" (click)="openAdd()">Add a provider</button> }
          </span>
        </div>
        @for (p of ordered(); track p.id) {
          <zp-email-provider-card [provider]="p" [canManage]="canManage()" [busy]="testing() === p.id" [result]="results()[p.id] ?? null" (act)="providerAction(p, $event)" />
        } @empty {
          <p class="app-card text-sm" data-testid="email-providers-empty">No provider is set up yet.@if (canManage()) { Add one, send yourself a test message and make it primary. }@else { An administrator can add one. }</p>
        }
      </section>
    }

    <zp-email-provider-form [open]="formOpen()" [mode]="formMode()" [kinds]="emailKinds()" [provider]="formProvider()" [vaultConfigured]="data()?.vault?.configured ?? false"
      [busy]="formBusy()" [testing]="formTesting()" [error]="formError()" [fieldErrors]="formFieldErrors()" [testResult]="formTest()"
      (saved)="saveForm($event)" (tested)="testForm($event)" (closed)="closeForm()" />

    @if (confirmState(); as c) {
      <zp-email-confirm [open]="true" [title]="c.title" [lines]="c.lines" [confirmLabel]="c.label" [danger]="c.danger" [busy]="confirmBusy()" [error]="confirmError()" [passwordError]="confirmPasswordError()"
        (confirmed)="runConfirm($event)" (closed)="closeConfirm()" />
    }
  `
})
export class EmailProvidersComponent implements OnInit {
  private readonly api = inject(PlatformMessagingApi);
  private readonly platform = inject(PlatformAuthService);
  private readonly confirmService = inject(ConfirmService);

  protected readonly canManage = computed(() => this.platform.can(PLATFORM_PERMISSIONS.EMAIL_MANAGE));
  protected readonly state = signal<'loading' | 'ready' | 'failed'>('loading');
  protected readonly refreshing = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly data = signal<ProvidersDto | null>(null);
  protected readonly kinds = signal<MessagingKindsDto | null>(null);
  protected readonly notice = signal<Notice | null>(null);
  protected readonly testing = signal<string | null>(null);
  protected readonly results = signal<Readonly<Record<string, ProviderTestResultDto | undefined>>>({});

  protected readonly formOpen = signal(false);
  protected readonly formMode = signal<'add' | 'edit'>('add');
  protected readonly formProvider = signal<ProviderDto | null>(null);
  protected readonly formBusy = signal(false);
  protected readonly formTesting = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly formFieldErrors = signal<Readonly<Record<string, string>>>({});
  protected readonly formTest = signal<ProviderTestResultDto | null>(null);

  protected readonly confirmState = signal<ConfirmState | null>(null);
  protected readonly confirmBusy = signal(false);
  protected readonly confirmError = signal<string | null>(null);
  protected readonly confirmPasswordError = signal<string | null>(null);

  protected readonly emailKinds = computed(() => (this.kinds()?.kinds ?? []).filter((k) => k.channel === 'Email'));
  protected readonly allowList = computed(() => this.kinds()?.allowList ?? []);
  protected readonly primary = computed(() => this.byId(this.data()?.routing.primaryProviderId ?? null));
  protected readonly fallback = computed(() => this.byId(this.data()?.routing.fallbackProviderId ?? null));
  protected readonly ordered = computed(() => {
    const rank = (p: ProviderDto): number => (p.role === 'Primary' ? 0 : p.role === 'Fallback' ? 1 : 2);
    return [...(this.data()?.providers ?? [])].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  });

  ngOnInit(): void { void this.load(); }

  protected modeWords(mode: 'Live' | 'AllowList' | 'Off'): string { return MODE_WORDS[mode]; }

  protected notDeliveringReason(): string {
    const d = this.data();
    if (!d) return '';
    if (d.emailMode === 'Off') return 'it is set to send no real e-mail. Only a capture provider can carry mail here.';
    if (d.emailMode === 'AllowList' && this.allowList().length === 0) return 'it may send real e-mail only to an allow-list, and the list is empty. Only a capture provider can carry mail here.';
    return this.primary() ? 'the primary provider cannot send (see its card).' : 'no provider has been made primary yet.';
  }

  private byId(id: string | null): ProviderDto | null { return id ? this.data()?.providers.find((p) => p.id === id) ?? null : null; }

  protected async load(manual = false): Promise<void> {
    if (manual) this.refreshing.set(true); else this.state.set('loading');
    this.error.set(null);
    try {
      const [providers, kinds] = await Promise.all([firstValueFrom(this.api.providers()), firstValueFrom(this.api.kinds())]);
      this.data.set(providers);
      this.kinds.set(kinds);
      this.state.set('ready');
    } catch (err) {
      if (manual && this.data()) this.notice.set({ tone: 'danger', text: toApiError(err).message, more: null });
      else { this.error.set(toApiError(err).message); this.state.set('failed'); }
    } finally { this.refreshing.set(false); }
  }

  // ---- the cards ------------------------------------------------------------------------------------------------

  protected providerAction(p: ProviderDto, action: ProviderAction): void {
    switch (action) {
      case 'test': void this.sendTest(p); break;
      case 'edit': this.openEdit(p); break;
      case 'activate': this.ask('activate', p, null); break;
      case 'fallback': this.ask('fallback', p, null); break;
      case 'disable': this.ask('disable', p, null); break;
      case 'delete': this.ask('delete', p, null); break;
      case 'enable': void this.enable(p); break;
    }
  }

  private async sendTest(p: ProviderDto): Promise<void> {
    this.testing.set(p.id);
    this.notice.set(null);
    try {
      const r = await firstValueFrom(this.api.test(p.id));
      this.results.update((all) => ({ ...all, [p.id]: r }));
    } catch (err) {
      // A refusal (too many tests in a minute, a locked account) is the server's own sentence.
      this.notice.set({ tone: 'danger', text: toApiError(err).message, more: null });
    } finally { this.testing.set(null); }
    await this.load(true);
  }

  private async enable(p: ProviderDto): Promise<void> {
    try { this.showAction(await firstValueFrom(this.api.enable(p.id)), `${p.name} is switched on.`); }
    catch (err) { this.notice.set({ tone: 'danger', text: toApiError(err).message, more: null }); }
    await this.load(true);
  }

  // ---- add and edit ---------------------------------------------------------------------------------------------

  protected openAdd(): void {
    this.formMode.set('add');
    this.formProvider.set(null);
    this.resetForm();
    this.formOpen.set(true);
  }

  protected openEdit(p: ProviderDto): void {
    this.formMode.set('edit');
    this.formProvider.set(p);
    this.resetForm();
    this.formOpen.set(true);
  }

  protected closeForm(): void { this.formOpen.set(false); this.resetForm(); }

  private resetForm(): void {
    this.formError.set(null);
    this.formFieldErrors.set({});
    this.formTest.set(null);
    this.formBusy.set(false);
    this.formTesting.set(false);
  }

  protected async testForm(body: TestProviderRequest): Promise<void> {
    const p = this.formProvider();
    if (!p) return;
    this.formTesting.set(true);
    this.formError.set(null);
    this.formTest.set(null);
    try { this.formTest.set(await firstValueFrom(this.api.test(p.id, body))); }
    catch (err) { this.formError.set(toApiError(err).message); }
    finally { this.formTesting.set(false); }
  }

  protected async saveForm(v: ProviderFormSave): Promise<void> {
    this.formBusy.set(true);
    this.formError.set(null);
    this.formFieldErrors.set({});
    try {
      if (this.formMode() === 'add') {
        const said = await firstValueFrom(this.api.add({
          kind: v.kind, name: v.name, set: v.set, secrets: v.secrets, ratePerMinute: v.ratePerMinute, dailyCap: v.dailyCap, password: v.password
        }));
        this.closeForm();
        this.notice.set({ tone: 'success', text: said.message ?? `${said.result.name} was added.`, more: 'It carries no mail yet. Send a test message to yourself with its "Send test to me" button; after a passing test, make it primary or fallback.' });
      } else {
        const p = this.formProvider()!;
        const said = await firstValueFrom(this.api.edit(p.id, {
          ifVersion: p.version, name: v.nameChanged ? v.name : null, set: v.set, secrets: v.secrets, clear: v.clear,
          ratePerMinute: v.ratePerMinute, dailyCap: v.dailyCap, testToken: v.testToken, password: v.password || null
        }));
        this.closeForm();
        this.showAction(said, `${p.name} was saved.`);
      }
    } catch (err) {
      const e = toApiError(err);
      const fields: Record<string, string> = {};
      for (const [k, list] of Object.entries(e.fieldErrors)) if (list[0]) fields[k.toLowerCase()] = list[0];
      this.formFieldErrors.set(fields);
      const others = Object.entries(fields).filter(([k]) => k !== 'password').map(([, text]) => text);
      this.formError.set([e.fieldErrors['password'] && others.length === 0 ? '' : e.message, ...others].filter((t) => t).join(' '));
    } finally { this.formBusy.set(false); }
    await this.load(true);
  }

  // ---- switching and the other steps that ask for a password -------------------------------------------------------------

  protected ask(kind: ConfirmKind, provider: ProviderDto | null, change: ProviderChangeDto | null): void {
    const d = this.data();
    if (!d) return;
    const how = d.anotherAdministratorExists
      ? 'Another administrator has to approve it before it takes effect.'
      : 'You are the only administrator, so it takes effect after 24 hours unless you cancel it. Every administrator is told by e-mail.';
    const primary = this.primary();
    const fallback = this.fallback();
    const name = provider?.name ?? '';
    this.confirmError.set(null);
    this.confirmPasswordError.set(null);
    switch (kind) {
      case 'activate':
        this.confirmState.set({ kind, provider, change, title: `Make ${name} the primary?`, label: 'Make primary', danger: false, lines: primary
          ? [`${name} will carry ZestPoint's mail. ${primary.name} becomes the fallback${fallback ? ` and ${fallback.name} stops being the fallback` : ''}. Messages already waiting will go through ${name}.`, how]
          : [`${name} will start carrying ZestPoint's mail at once: no other provider is carrying it now.`] });
        break;
      case 'fallback':
        this.confirmState.set({ kind, provider, change, title: `Make ${name} the fallback?`, label: 'Make fallback', danger: false, lines: [`${name} will take over when ${primary?.name ?? 'the primary'} cannot send.${fallback ? ` ${fallback.name} stops being the fallback.` : ''}`, ...(primary ? [how] : [])] });
        break;
      case 'swap':
        this.confirmState.set({ kind, provider: null, change, title: 'Swap primary and fallback?', label: 'Swap them', danger: false, lines: [`${fallback?.name ?? 'The fallback'} becomes the primary and ${primary?.name ?? 'the primary'} becomes the fallback. Messages already waiting will go through ${fallback?.name ?? 'the new primary'}.`, how] });
        break;
      case 'disable':
        this.confirmState.set({ kind, provider, change, title: `Switch off ${name}?`, label: 'Switch it off', danger: false, lines: provider?.role === 'Fallback'
          ? [`${name} is the fallback. Switching it off takes it out of the routing, which is a change that waits. ${how}`]
          : [`${name} carries no mail. Switching it off changes nothing about where mail goes, and it can be switched on again.`] });
        break;
      case 'delete':
        this.confirmState.set({ kind, provider, change, title: `Delete ${name}?`, label: 'Delete it', danger: true, lines: [`${name} is removed from this screen and everything saved in it (its passwords and keys) is erased from ZestPoint. That cannot be undone. Its history stays in the audit trail.`] });
        break;
      case 'reseal':
        this.confirmState.set({ kind, provider: null, change, title: 'Re-seal the saved secrets?', label: 'Re-seal', danger: false, lines: [`Every saved secret is opened with the key it was sealed under and sealed again under the current key (${d.vault.currentKeyId ?? 'none'}). Nothing about where mail goes changes. ${d.vault.notUnderCurrentKey} secret${d.vault.notUnderCurrentKey === 1 ? '' : 's'} will move.`] });
        break;
      case 'approve':
        this.confirmState.set({ kind, provider: null, change, title: 'Approve this change?', label: 'Approve it', danger: false, lines: [change?.summary ?? '', `Asked for by ${change?.requestedBy ?? 'another administrator'}. It takes effect when you approve it, and every administrator is told by e-mail.`] });
        break;
    }
  }

  protected closeConfirm(): void { this.confirmState.set(null); this.confirmBusy.set(false); this.confirmError.set(null); this.confirmPasswordError.set(null); }

  protected async runConfirm(password: string): Promise<void> {
    const c = this.confirmState();
    if (!c) return;
    this.confirmBusy.set(true);
    this.confirmError.set(null);
    this.confirmPasswordError.set(null);
    const body = { password };
    try {
      switch (c.kind) {
        case 'activate': this.showAction(await firstValueFrom(this.api.activate(c.provider!.id, body)), `${c.provider!.name} is now the primary.`); break;
        case 'fallback': this.showAction(await firstValueFrom(this.api.makeFallback(c.provider!.id, body)), `${c.provider!.name} is now the fallback.`); break;
        case 'swap': this.showAction(await firstValueFrom(this.api.swap(body)), 'Primary and fallback have changed places.'); break;
        case 'disable': this.showAction(await firstValueFrom(this.api.disable(c.provider!.id, body)), `${c.provider!.name} is switched off.`); break;
        case 'delete': this.showAction(await firstValueFrom(this.api.remove(c.provider!.id, body)), `${c.provider!.name} was deleted.`); break;
        case 'reseal': {
          const said = await firstValueFrom(this.api.reseal(body));
          this.notice.set({ tone: said.result.failed > 0 ? 'warning' : 'success', text: said.message ?? `${said.result.resealed} secret${said.result.resealed === 1 ? '' : 's'} moved to the current key.`, more: said.result.failed > 0 ? `${said.result.failed} could not be moved: their key is not in this server's settings.` : null });
          break;
        }
        case 'approve': {
          const said = await firstValueFrom(this.api.approve(c.change!.id, body));
          this.notice.set({ tone: 'success', text: said.message ?? 'The change was approved.', more: said.result.result });
          break;
        }
      }
      this.closeConfirm();
    } catch (err) {
      const e = toApiError(err);
      this.confirmPasswordError.set(e.field('password'));
      this.confirmError.set(e.field('password') ? null : e.message);
      this.confirmBusy.set(false);
      return;
    }
    await this.load(true);
  }

  // ---- the waiting changes ----------------------------------------------------------------------------------------------

  protected async changeAction(a: ChangeAction): Promise<void> {
    if (a.kind === 'approve') { this.ask('approve', null, a.change); return; }
    const refuse = a.kind === 'reject';
    const ok = await this.confirmService.ask({
      title: refuse ? 'Refuse this change?' : 'Cancel your change?',
      message: `${a.change.summary}\n\n${refuse ? 'Nothing will change. The administrator who asked for it is told.' : 'Nothing will change. You can ask for it again later.'}`,
      confirmLabel: refuse ? 'Refuse it' : 'Cancel my change'
    });
    if (!ok) return;
    try {
      const said = await firstValueFrom(refuse ? this.api.reject(a.change.id) : this.api.cancelChange(a.change.id));
      this.notice.set({ tone: 'success', text: said.message ?? (refuse ? 'The change was refused.' : 'Your change was cancelled.'), more: null });
    } catch (err) { this.notice.set({ tone: 'danger', text: toApiError(err).message, more: null }); }
    await this.load(true);
  }

  /** What an action did. A change that waits says what it is waiting for and, when it is the 24-hour wait, until when. */
  private showAction(said: Said<ProviderActionResultDto>, fallbackText: string): void {
    const r = said.result;
    if (r.pending && r.change) {
      const when = r.change.mode === 'Delay' && r.change.applyAfterUtc ? ` It takes effect on ${new Date(r.change.applyAfterUtc).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} unless it is cancelled.` : '';
      this.notice.set({ tone: 'warning', text: said.message ?? 'The change is waiting.', more: `${waitingWords(r.change)}${when} It is listed under Waiting changes.` });
    } else this.notice.set({ tone: 'success', text: said.message ?? fallbackText, more: null });
  }
}
