import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { toApiError } from '../../core/services/api.util';
import { PlatformAuthService } from '../../core/services/subscription.services';

/** The words of a link that is no good (no token in the address, or the server says it expired or was used). The server's own words are shown when it sent them. */
const DEAD_LINK = 'This link has expired or was already used. Ask for a new one.';

/** No answer at all (the connection dropped): said as that, not as the browser's own word for it. */
const NO_CONNECTION = 'Cannot reach the server. Check your connection and try again.';

/**
 * The page the link in the e-mail opens (`/platform/reset#t=<token>`; operator security programme, batch C). It is outside the console's guard: nobody is signed in when they get here.
 *
 *  - The token is in the part of the address after `#`, which a browser never sends to any server. It is read ONCE, then removed from the address (so it is not in the history, not in a bookmark and not
 *    on a screen someone looks at over a shoulder), and it lives from then on in one private field of this page: not in a signal, not in the page, not in storage, not in the console.
 *  - The new password is typed twice and sent with the token. It is emptied from the page the moment it is sent. A password the server does not accept (400) is the person's to change and the link is
 *    still good, so the form stays; a link that has expired or was already used (401), or an address with no token at all, gets the one set of words for a dead link and a way to ask for a new one.
 *  - Success does NOT sign anyone in. The person signs in with the new password, and the sign-in asks for the second step as it always does.
 */
@Component({
    selector: 'zp-platform-reset',
    imports: [FormsModule, RouterLink],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <main class="grid min-h-screen place-items-center bg-canvas p-6 text-ink">
      <div class="app-card w-full max-w-md space-y-4">
        <div><h1 class="text-xl font-bold">ZestPoint platform</h1><p class="text-sm text-ink/80">For ZestPoint operators only. Company staff sign in from the normal sign-in page.</p></div>

        @switch (state()) {
          @case ('form') {
            <form class="space-y-3" (submit)="$event.preventDefault(); submit()" aria-label="Choose a new password" data-testid="reset-form">
              <div><h2 class="text-lg font-semibold">Choose a new password</h2>
                <p class="text-sm text-ink/80">Choose one that only you know: at least 12 characters. If the server will not accept it, it says why and you can try another.</p></div>
              <div><label class="app-label" for="rs-new">New password</label><input id="rs-new" type="password" class="app-input" autocomplete="new-password" data-testid="reset-password" [ngModel]="password()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="password.set($event)" /></div>
              <div><label class="app-label" for="rs-new2">New password again</label><input id="rs-new2" type="password" class="app-input" autocomplete="new-password" data-testid="reset-password2" [ngModel]="password2()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="password2.set($event)" /></div>
              @if (error()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="reset-error">{{ error() }}</p> }
              <button type="submit" class="btn-primary w-full" data-testid="reset-submit" [disabled]="busy() || password().length < 12 || password() !== password2()">{{ busy() ? 'Saving...' : 'Save my new password' }}</button>
              @if (password().length > 0 && password().length < 12) { <p class="text-xs text-ink/70" data-testid="reset-hint">{{ password().length }} of at least 12 characters.</p> }
              @else if (password2().length > 0 && password() !== password2()) { <p class="text-xs text-ink/70" data-testid="reset-hint">The two passwords are not the same yet.</p> }
            </form>
          }
          @case ('done') {
            <div class="space-y-3" data-testid="reset-done">
              <h2 class="text-lg font-semibold">Password changed</h2>
              <p class="text-sm" role="status" data-testid="reset-done-text">Your password is changed. Sign in with it.</p>
              <p class="text-sm text-ink/80">If you have a second step (an authenticator app), the sign-in asks for it as usual.</p>
              <a routerLink="/platform/login" class="btn-primary block w-full text-center" data-testid="reset-sign-in">Go to sign in</a>
            </div>
          }
          @case ('dead') {
            <div class="space-y-3" data-testid="reset-dead">
              <h2 class="text-lg font-semibold">This link cannot be used</h2>
              <p class="text-sm" role="alert" data-testid="reset-dead-text">{{ deadText() }}</p>
              <a routerLink="/platform/forgot" class="btn-primary block w-full text-center" data-testid="reset-ask-again">Ask for a new link</a>
            </div>
          }
        }

        @if (state() !== 'done') { <p class="text-center text-sm"><a routerLink="/platform/login" class="underline" data-testid="reset-back">Back to sign in</a></p> }
      </div>
    </main>
  `
})
export class PlatformResetComponent implements OnInit {
  private readonly platform = inject(PlatformAuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly state = signal<'form' | 'done' | 'dead'>('form');
  protected readonly password = signal('');
  protected readonly password2 = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly deadText = signal(DEAD_LINK);

  /** The one-use token of the link. Memory only: a private field, never a signal that the page shows, never storage, never the address. */
  private token = '';

  ngOnInit(): void {
    this.token = new URLSearchParams(this.route.snapshot.fragment ?? '').get('t')?.trim() ?? '';
    this.leaveNoTokenInTheAddress();
    if (!this.token) this.state.set('dead');
  }

  /** The address loses its `#t=...` at once (the history entry is rewritten, not added to), and the router is told, so that nothing later puts it back. */
  private leaveNoTokenInTheAddress(): void {
    if (typeof history === 'undefined' || typeof location === 'undefined') return;
    if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);
    void this.router.navigate([], { relativeTo: this.route, fragment: undefined, queryParamsHandling: 'preserve', replaceUrl: true }).catch(() => undefined);
  }

  protected async submit(): Promise<void> {
    if (this.busy() || this.password().length < 12 || this.password() !== this.password2()) return;
    const newPassword = this.password();
    this.password.set('');   // sent now; not kept on the page
    this.password2.set('');
    this.busy.set(true);
    this.error.set(null);
    try {
      await firstValueFrom(this.platform.reset(this.token, newPassword));
      this.token = '';
      this.state.set('done');
    } catch (err) {
      const e = toApiError(err);
      if (e.status === 401) {
        // The link has expired or was already used: it cannot be used again, so the token is forgotten and the person is shown how to ask for another.
        this.token = '';
        this.deadText.set(e.message || DEAD_LINK);
        this.state.set('dead');
      } else if (e.status === 400) {
        // A password the server does not accept: the reason is shown and the link is still good.
        const reason = e.field('newPassword') ?? Object.values(e.fieldErrors)[0]?.[0] ?? e.message;
        this.error.set(reason);
      } else this.error.set(e.status === 429 ? 'Too many attempts. Wait a moment and try again.' : e.status === 0 ? NO_CONNECTION : e.message);
    } finally { this.busy.set(false); }
  }
}
