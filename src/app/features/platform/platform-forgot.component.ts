import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { toApiError } from '../../core/services/api.util';
import { PlatformAuthService } from '../../core/services/subscription.services';

/** What the server says when it took the request, whoever the address belongs to; used only when the answer carries no sentence of its own. */
const CONFIRMATION = 'If that address belongs to an operator, a link is on its way.';

/** No answer at all (the connection dropped): said as that, not as the browser's own word for it. */
const NO_CONNECTION = 'Cannot reach the server. Check your connection and try again.';

/**
 * "Forgot your password?" for the people who run ZestPoint itself (operator security programme, batch C). One box: the e-mail address of the operator account. The server answers the same words
 * whether or not the address belongs to an operator (so nobody can use this page to find out who the operators are), and this page shows those words and nothing more. The link that arrives opens
 * `/platform/reset`. Only a request the server really took is confirmed: a refusal because of the address the browser comes from, too many requests, or no connection is said as what it is.
 */
@Component({
    selector: 'zp-platform-forgot',
    imports: [FormsModule, RouterLink],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <main class="grid min-h-screen place-items-center bg-canvas p-6 text-ink">
      <div class="app-card w-full max-w-md space-y-4">
        <div><h1 class="text-xl font-bold">ZestPoint platform</h1><p class="text-sm text-ink/80">For ZestPoint operators only. Company staff sign in from the normal sign-in page.</p></div>

        @if (confirmation()) {
          <div class="space-y-3" data-testid="forgot-done">
            <h2 class="text-lg font-semibold">Check your e-mail</h2>
            <p class="text-sm" role="status" data-testid="forgot-confirmation">{{ confirmation() }}</p>
            <p class="text-sm text-ink/80">The link works once and stops working after 30 minutes. Opening it lets you choose a new password. If nothing arrives in a few minutes, look in the junk folder.</p>
          </div>
        } @else {
          <form class="space-y-4" (submit)="$event.preventDefault(); submit()" aria-label="Forgot your password" data-testid="forgot-form">
            <div><h2 class="text-lg font-semibold">Forgot your password?</h2>
              <p class="text-sm text-ink/80">Type the e-mail address of your operator account. If it belongs to an operator, we send a link to it, and the link lets you choose a new password.</p></div>
            <div><label class="app-label" for="fg-email">Email</label><input id="fg-email" type="email" class="app-input" autocomplete="username" data-testid="forgot-email" [ngModel]="email()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="email.set($event)" /></div>
            @if (error()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="forgot-error">{{ error() }}</p> }
            <button type="submit" class="btn-primary w-full" data-testid="forgot-submit" [disabled]="busy() || !email().trim()">{{ busy() ? 'Sending...' : 'Send me a link' }}</button>
          </form>
        }

        <p class="text-center text-sm"><a routerLink="/platform/login" class="underline" data-testid="forgot-back">Back to sign in</a></p>
      </div>
    </main>
  `
})
export class PlatformForgotComponent {
  private readonly platform = inject(PlatformAuthService);

  protected readonly email = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly confirmation = signal<string | null>(null);

  protected async submit(): Promise<void> {
    const address = this.email().trim();
    if (!address || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const said = await firstValueFrom(this.platform.forgot(address));
      this.confirmation.set(said || CONFIRMATION);
      this.email.set('');
    } catch (err) {
      const e = toApiError(err);
      this.error.set(e.status === 429 ? 'Too many requests. Try again later.' : e.status === 0 ? NO_CONNECTION : e.message);
    } finally { this.busy.set(false); }
  }
}
