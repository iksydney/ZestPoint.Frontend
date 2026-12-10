import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from '@angular/core';
import { FieldSpecDto, ProviderDto, ProviderKindDto, ProviderTestResultDto, TestProviderRequest } from '../../../core/models/platform-messaging.model';
import { DialogComponent } from '../../../shared/ui/feedback';
import { SOURCE_TONE, SOURCE_WORDS, testWords, toneClass } from './email-labels';

/** What the form hands over when it is saved. The typed secrets and the password are in here only until the caller has sent them. */
export interface ProviderFormSave {
  readonly kind: string;
  readonly name: string;
  readonly nameChanged: boolean;
  readonly set: Record<string, string | null>;
  readonly secrets: Record<string, string>;
  readonly clear: string[];
  readonly ratePerMinute: number | null;
  readonly dailyCap: number | null;
  readonly password: string;
  readonly testToken: string | null;
}

/**
 * Adds a provider or edits one. Every typed value, secret or not, lives in the form's own boxes and nowhere else: nothing is bound to a field of this component. A secret is read when the
 * form is saved (or when a test is asked for) and the boxes that held a secret or the password are emptied at once, so a password or a key is never kept by the screen after it has been
 * sent, and an old secret is never put back in a box: a saved secret shows only its mask, and a new one is typed over it.
 * The token of a passing test belongs to exactly the values that were tested; any change to a box takes it away again.
 */
@Component({
  selector: 'zp-email-provider-form',
  imports: [DatePipe, DialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <zp-dialog [open]="open()" [title]="mode() === 'add' ? 'Add a provider' : 'Edit ' + (provider()?.name ?? 'provider')" [wide]="true" (closed)="closed.emit()">
      @if (open() && kindInfo(); as k) {
        <form class="space-y-3 text-sm" [attr.data-testid]="mode() === 'add' ? 'email-add-form' : 'email-edit-form'" autocomplete="off"
              (input)="changed($event)" (change)="changed($event)" (submit)="submit($event)">
          @if (mode() === 'add') {
            <div>
              <label class="app-label" for="ef-kind">Kind of provider</label>
              <select id="ef-kind" name="kind" class="app-input" data-testid="email-form-kind" (change)="kindKey.set($any($event.target).value)">
                @for (kind of kinds(); track kind.kind) { <option [value]="kind.kind" [selected]="kind.kind === k.kind">{{ kind.label }}</option> }
              </select>
            </div>
            <div>
              <label class="app-label" for="ef-name">Name on this screen</label>
              <input id="ef-name" name="name" class="app-input" data-testid="email-form-name" maxlength="80" placeholder="For example: Mailbox for ZestPoint support" />
            </div>
          } @else {
            <div>
              <label class="app-label" for="ef-name">Name on this screen</label>
              <input id="ef-name" name="name" class="app-input" data-testid="email-form-name" maxlength="80" [value]="provider()?.name ?? ''" />
            </div>
          }
          <p class="rounded-lg bg-ink/5 p-2 text-xs text-ink/80" data-testid="email-form-hint">{{ k.setupHint }}@if (!k.isReal) { <strong> Nothing leaves this server through it.</strong> }</p>
          @if (needsKey()) {
            <p class="sys-alert sys-alert-warning" role="status" data-testid="email-form-no-key">No credential key is set on this server, so a password or a key cannot be saved on this screen. The server's own settings can hold it instead.</p>
          }

          @for (f of k.fields; track f.key) {
            <div [attr.data-testid]="'email-form-field-' + f.key">
              <label class="app-label" [for]="'ef-' + f.key">{{ f.label }}@if (f.required) { <span class="text-danger" aria-hidden="true"> *</span> }
                @if (current(f); as cur) { <span [class]="chip(cur.source) + ' ml-2 font-normal'" [attr.data-source]="cur.source" [attr.data-testid]="'email-form-source-' + f.key">{{ sourceWords(cur.source) }}</span> }</label>
              @if (f.secret) {
                <input [id]="'ef-' + f.key" type="password" [attr.name]="'secret:' + f.key" autocomplete="new-password" spellcheck="false" class="app-input" [attr.data-testid]="'email-form-secret-' + f.key"
                       [placeholder]="current(f)?.isSet ? 'Saved (' + (current(f)?.mask ?? '') + '). Type a new one to replace it.' : 'Type it here'" />
              } @else if (f.options) {
                <select [id]="'ef-' + f.key" [attr.name]="'set:' + f.key" class="app-input" [attr.data-testid]="'email-form-set-' + f.key">
                  <option value="" [selected]="!current(f)?.value">Default{{ f.default ? ' (' + f.default + ')' : '' }}</option>
                  @for (o of f.options; track o) { <option [value]="o" [selected]="current(f)?.value === o">{{ o }}</option> }
                </select>
              } @else {
                <input [id]="'ef-' + f.key" type="text" [attr.name]="'set:' + f.key" class="app-input" autocomplete="off" spellcheck="false" [attr.data-testid]="'email-form-set-' + f.key"
                       [value]="current(f)?.value ?? ''" [placeholder]="f.default ?? ''" />
              }
              @if (f.help) { <p class="mt-1 text-xs text-ink/70">{{ f.help }}</p> }
              @if (current(f); as cur) {
                @if (cur.hostHasValue && cur.source === 'Screen') {
                  <label class="mt-1 flex min-h-[2.75rem] items-center gap-2 text-xs"><input type="checkbox" [attr.name]="'clear:' + f.key" [attr.data-testid]="'email-form-clear-' + f.key" /> Use the server's own value for this instead</label>
                }
              }
            </div>
          }

          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label class="app-label" for="ef-rate">Messages a minute at most</label>
              <input id="ef-rate" name="rate" type="number" min="0" inputmode="numeric" class="app-input" data-testid="email-form-rate" [placeholder]="'' + (provider()?.ratePerMinute ?? k.defaultRatePerMinute)" />
            </div>
            <div>
              <label class="app-label" for="ef-cap">Messages a day at most</label>
              <input id="ef-cap" name="cap" type="number" min="0" inputmode="numeric" class="app-input" data-testid="email-form-cap" [placeholder]="(provider()?.dailyCap ?? k.defaultDailyCap) === null ? 'No daily limit' : '' + (provider()?.dailyCap ?? k.defaultDailyCap)" />
            </div>
          </div>
          <p class="-mt-2 text-xs text-ink/70">Leave a limit empty to keep it. In an edit, 0 puts the kind's own limit back.</p>

          @if (mode() === 'edit' && carriesMail() && flags().credentials) {
            <div class="rounded-lg border border-warning/50 bg-warning/10 p-3" data-testid="email-form-test-needed">
              <p>This provider carries ZestPoint's mail. New settings are saved only with proof that they work: send a test message to yourself with these values first. The proof lasts 15 minutes and holds only for exactly what you typed.</p>
            </div>
          }
          @if (mode() === 'edit') {
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" class="btn-outline min-h-[2.75rem]" data-testid="email-form-test" [disabled]="testing() || busy()" (click)="test($event)">{{ testing() ? 'Sending a test...' : flags().credentials ? 'Send a test to me with these values' : 'Send a test to me' }}</button>
              @if (token()) { <span class="app-badge border border-success/60 bg-success/15 text-ink" data-testid="email-form-proved">These values passed a test</span> }
            </div>
            @if (testResult(); as r) {
              <p class="sys-alert" [class.sys-alert-success]="r.ok" [class.sys-alert-danger]="!r.ok" role="status" data-testid="email-form-test-result">
                <strong>{{ r.ok ? 'The test went.' : 'The test did not go.' }}</strong> {{ words(r) }}@if (r.detail) { <span class="mt-1 block text-xs font-normal">{{ r.detail }}@if (r.errorCode) { ({{ r.errorCode }}) }</span> }
                @if (r.ok && !r.verified) { <span class="mt-1 block text-xs font-normal">Save these values to use them.</span> }
              </p>
            }
          }

          @if (needsPassword()) {
            <div>
              <label class="app-label" for="ef-password">Your password</label>
              <input id="ef-password" name="password" type="password" autocomplete="current-password" class="app-input" data-testid="email-form-password" [attr.aria-invalid]="fieldErrors()['password'] ? 'true' : null" />
              @if (fieldErrors()['password']) { <p class="mt-1 text-xs text-danger" role="alert" data-testid="email-form-password-error">{{ fieldErrors()['password'] }}</p> }
              <p class="mt-1 text-xs text-ink/70">Typed again because settings decide where ZestPoint's mail goes. The server checks it; it is not kept.</p>
            </div>
          }
          @if (error()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="email-form-error">{{ error() }}</p> }
          @if (provider()?.verifiedAtUtc && mode() === 'edit') { <p class="text-xs text-ink/70">Last proved by a test on {{ provider()?.verifiedAtUtc | date: 'd MMM yyyy, HH:mm' }}.</p> }
          <div class="flex justify-end gap-2">
            <button type="button" class="btn-ghost" data-testid="email-form-cancel" (click)="closed.emit()">Cancel</button>
            <button type="submit" class="btn-primary" data-testid="email-form-save" [disabled]="busy() || testing() || !canSave()">{{ busy() ? 'Saving...' : mode() === 'add' ? 'Add it (not in use yet)' : 'Save' }}</button>
          </div>
        </form>
      }
    </zp-dialog>
  `
})
export class EmailProviderFormComponent {
  readonly open = input.required<boolean>();
  readonly mode = input<'add' | 'edit'>('add');
  readonly kinds = input<readonly ProviderKindDto[]>([]);
  readonly provider = input<ProviderDto | null>(null);
  readonly vaultConfigured = input(false);
  readonly busy = input(false);
  readonly testing = input(false);
  readonly error = input<string | null>(null);
  readonly fieldErrors = input<Readonly<Record<string, string>>>({});
  readonly testResult = input<ProviderTestResultDto | null>(null);

  readonly saved = output<ProviderFormSave>();
  readonly tested = output<TestProviderRequest>();
  readonly closed = output<void>();

  protected readonly kindKey = signal<string | null>(null);
  /** The proof of a passing test of what is typed right now. It is not a secret and it is useless for any other values. */
  protected readonly token = signal<string | null>(null);
  /** Only yes/no facts about what was typed: never a value. */
  protected readonly flags = signal({ credentials: false, other: false, name: false });

  protected readonly kindInfo = computed<ProviderKindDto | null>(() => {
    const p = this.provider();
    const list = this.kinds();
    if (this.mode() === 'edit' && p) return list.find((k) => k.kind === p.kind) ?? null;
    return list.find((k) => k.kind === this.kindKey()) ?? list[0] ?? null;
  });
  protected readonly carriesMail = computed(() => (this.provider()?.role ?? 'None') !== 'None');
  protected readonly needsKey = computed(() => !this.vaultConfigured() && (this.kindInfo()?.fields.some((f) => f.secret) ?? false));
  protected readonly needsPassword = computed(() => this.mode() === 'add' || this.flags().credentials);
  protected readonly canSave = computed(() => {
    if (this.mode() === 'add') return true;
    const f = this.flags();
    if (!f.credentials && !f.other && !f.name) return false;
    return !(this.carriesMail() && f.credentials && !this.token());
  });

  constructor() {
    effect(() => {
      const r = this.testResult();
      this.token.set(r?.ok && r.testToken ? r.testToken : null);
    });
    effect(() => {
      if (!this.open()) { this.kindKey.set(null); this.flags.set({ credentials: false, other: false, name: false }); }
    });
  }

  protected chip(source: 'Screen' | 'Host' | 'Default' | 'None'): string { return toneClass(SOURCE_TONE[source]); }
  protected sourceWords(source: 'Screen' | 'Host' | 'Default' | 'None'): string { return SOURCE_WORDS[source]; }
  protected current(f: FieldSpecDto) { return this.mode() === 'edit' ? this.provider()?.fields.find((x) => x.key === f.key) ?? null : null; }
  protected words(r: ProviderTestResultDto): string { return testWords(r, this.kindInfo()?.isReal ?? true); }

  protected changed(event: Event): void {
    const target = event.target as HTMLInputElement;
    if (target.name === 'password' || target.id === 'ef-kind') return;
    const form = event.currentTarget as HTMLFormElement;
    this.token.set(null);
    const v = this.read(form);
    this.flags.set({ credentials: v.hasCredentials, other: v.other, name: v.nameChanged });
  }

  protected test(event: Event): void {
    const form = (event.target as HTMLElement).closest('form') as HTMLFormElement;
    const v = this.read(form);
    const body: TestProviderRequest = { set: v.set, secrets: v.secrets, clear: v.clear };
    this.tested.emit(body);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const v = this.read(form);
    const password = (form.elements.namedItem('password') as HTMLInputElement | null)?.value ?? '';
    // The secrets and the password leave the boxes here: what was typed is in the request and nowhere else.
    for (const el of Array.from(form.querySelectorAll<HTMLInputElement>('input[type="password"]'))) el.value = '';
    this.saved.emit({
      kind: this.kindInfo()!.kind, name: v.name, nameChanged: v.nameChanged, set: v.set, secrets: v.secrets, clear: v.clear,
      ratePerMinute: v.rate, dailyCap: v.cap, password, testToken: this.token()
    });
  }

  /** Reads the boxes. In an edit only what was changed is returned; in an add, everything that was typed. */
  private read(form: HTMLFormElement): { name: string; nameChanged: boolean; set: Record<string, string | null>; secrets: Record<string, string>; clear: string[]; rate: number | null; cap: number | null; hasCredentials: boolean; other: boolean } {
    const data = new FormData(form);
    const edit = this.mode() === 'edit';
    const set: Record<string, string | null> = {};
    const secrets: Record<string, string> = {};
    const clear: string[] = [];
    for (const f of this.kindInfo()?.fields ?? []) {
      if (data.get(`clear:${f.key}`) === 'on') { clear.push(f.key); continue; }
      if (f.secret) {
        const typed = String(data.get(`secret:${f.key}`) ?? '');
        if (typed !== '') secrets[f.key] = typed;
        continue;
      }
      const typed = String(data.get(`set:${f.key}`) ?? '').trim();
      const was = (this.current(f)?.value ?? '').trim();
      if (edit ? typed !== was : typed !== '') set[f.key] = typed === '' && edit ? null : typed;
    }
    const name = String(data.get('name') ?? '').trim();
    const nameChanged = edit && name !== '' && name !== (this.provider()?.name ?? '');
    const number = (key: string): number | null => { const raw = String(data.get(key) ?? '').trim(); return raw === '' || Number.isNaN(Number(raw)) ? null : Math.max(0, Math.floor(Number(raw))); };
    const rate = number('rate');
    const cap = number('cap');
    return { name, nameChanged, set, secrets, clear, rate, cap, hasCredentials: Object.keys(set).length + Object.keys(secrets).length + clear.length > 0, other: rate !== null || cap !== null };
  }
}
