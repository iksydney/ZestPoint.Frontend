import { ChangeDetectionStrategy, Component, OnInit, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import qrcode from 'qrcode-generator';
import { toApiError } from '../../../core/services/api.util';

/** What starting the set-up of an authenticator app gives: the key to type, and what the picture holds. */
export interface TotpSetupStart { readonly secret: string; readonly otpauthUri: string }

/**
 * Setting up an authenticator app, in one place for both ways in: the sign-in's own step ("Protect your account") and the Security screen's "Add an authenticator". The two differ only in which
 * server calls they make, so the caller hands them in (`begin` and `confirm`); this component draws the picture, shows the key as text for an app that cannot read it, asks for a name for the device
 * and for the first code, and says what went wrong in the server's own words. `confirm` returns when the caller has taken the answer on (it throws to show a problem on this screen).
 * The picture is drawn here, on this device (qrcode-generator, already a dependency): the key is never sent to a picture service. It is shown as an image from a data address, not put into the page as markup:
 * Angular's sanitiser removes `<svg>` from bound HTML, and an image cannot run anything.
 */
@Component({
  selector: 'zp-platform-totp-setup',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-3 text-sm" data-testid="totp-setup">
      <ol class="list-decimal space-y-1 pl-5">
        <li>Open an authenticator app on your phone (for example Google Authenticator, Microsoft Authenticator, 1Password or Authy).</li>
        <li>Scan this picture, or choose to type a key and type the key under it.</li>
        <li>Give this device a name, then type the six digits the app shows now.</li>
      </ol>
      @if (loading()) { <p class="text-ink/70" data-testid="totp-loading">Getting your key...</p> }
      @if (start(); as s) {
        <div class="flex flex-wrap items-start gap-4">
          <div class="h-44 w-44 shrink-0 rounded bg-white p-1" data-testid="totp-qr"><img class="h-full w-full" alt="QR code for your authenticator app" [src]="qr()" /></div>
          <div class="min-w-0 flex-1 space-y-1">
            <p class="text-xs text-ink/70">The key, for an app that cannot read the picture:</p>
            <p class="select-all break-all font-mono text-base tracking-wider" data-testid="totp-secret">{{ spaced() }}</p>
            <p class="text-xs text-ink/60">Anyone with this key can make your codes. It is shown now and not again.</p>
          </div>
        </div>
        <form class="space-y-3" (submit)="$event.preventDefault(); submit()">
          <div><label class="app-label" for="totp-label">Name of this device</label>
            <input id="totp-label" class="app-input" maxlength="80" autocomplete="off" placeholder="For example: Ada's phone" data-testid="totp-label" [ngModel]="label()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="label.set($event)" /></div>
          <div><label class="app-label" for="totp-code">The six digits now shown by the app</label>
            <input id="totp-code" class="app-input" inputmode="numeric" autocomplete="one-time-code" maxlength="12" data-testid="totp-code" [ngModel]="code()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="code.set($event)" /></div>
          @if (error()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="totp-error">{{ error() }}</p> }
          <div class="flex flex-wrap justify-end gap-2">
            @if (cancellable()) { <button type="button" class="btn-ghost" data-testid="totp-cancel" (click)="cancelled.emit()">Cancel</button> }
            <button type="submit" class="btn-primary" data-testid="totp-confirm" [disabled]="busy() || label().trim().length === 0 || code().replace(' ', '').length < 6">{{ busy() ? 'Checking...' : 'Confirm the app' }}</button>
          </div>
        </form>
      } @else if (!loading()) {
        @if (error()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="totp-error">{{ error() }}</p> }
        <div class="flex justify-end gap-2">
          @if (cancellable()) { <button type="button" class="btn-ghost" data-testid="totp-cancel" (click)="cancelled.emit()">Cancel</button> }
          <button type="button" class="btn-primary" data-testid="totp-retry" (click)="load()">Try again</button>
        </div>
      }
    </div>
  `
})
export class PlatformTotpSetupComponent implements OnInit {
  /** Starts the set-up on the server (a new key for this set-up). */
  readonly begin = input.required<() => Promise<TotpSetupStart>>();
  /** Sends the first code and the device's name. Returns once the caller has taken the answer on; throws to say what went wrong on this screen. */
  readonly confirm = input.required<(code: string, label: string) => Promise<void>>();
  readonly cancellable = input(false);
  readonly cancelled = output<void>();

  protected readonly start = signal<TotpSetupStart | null>(null);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly label = signal('');
  protected readonly code = signal('');

  /** The key in groups of four, which is how an app shows it and how a person copies it by eye. */
  protected readonly spaced = computed(() => (this.start()?.secret ?? '').replace(/(.{4})/g, '$1 ').trim());

  /** The picture, drawn here, as the data address of an SVG image. The text it holds is the address the server made; it is not changed. */
  protected readonly qr = computed(() => {
    const s = this.start();
    if (!s) return '';
    const code = qrcode(0, 'M');
    code.addData(s.otpauthUri);
    code.make();
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(code.createSvgTag({ scalable: true, margin: 2 }));
  });

  ngOnInit(): void { void this.load(); }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try { this.start.set(await this.begin()()); } catch (err) { this.error.set(toApiError(err).message); } finally { this.loading.set(false); }
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.confirm()(this.code().replace(/\s+/g, ''), this.label().trim());
    } catch (err) {
      this.error.set(toApiError(err).message);
      this.code.set('');
    } finally { this.busy.set(false); }
  }
}
