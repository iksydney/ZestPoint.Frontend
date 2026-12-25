import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, computed, inject, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PriceCheckerCredentials } from '../../core/models/price-lookup.model';
import { toApiError } from '../../core/services/api.util';
import { BranchContextService } from '../../core/services/branch-context.service';
import { KioskService } from '../../core/services/kiosk.service';

/**
 * "Bring the screens back" (owner's decisions, 2026-12-25): what a Price Checker that hides the other screens shows when its title is pressed and held. One person types ONE pair of their own details, a staff
 * code and PIN or an e-mail and password, and the server checks that they hold the right to set the Price Checker up at this device's branch. Right: the device lets go of its hiding, leaves full screen and
 * signs itself out (KioskService.restore), which lands on the ordinary sign-in. Wrong, locked or refused: the server's one plain line shows here and the Price Checker stays as it was.
 *
 * What is typed lives only in this dialog's two boxes: it is sent, and the secret box is emptied whether the answer was yes or no. It is not stored, logged or put in an address.
 */
@Component({
  selector: 'zp-kiosk-restore',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="fixed inset-0 z-[70] flex items-center justify-center overflow-auto bg-black/60 p-4" (click)="cancel()">
      <div class="app-card w-full max-w-md space-y-4 text-ink shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="kr-title" data-testid="kiosk-restore" (click)="$event.stopPropagation()" (keydown.escape)="cancel()">
        <div>
          <h2 id="kr-title" class="text-2xl font-bold">Bring the screens back</h2>
          <p class="mt-1 text-base text-ink/80">This device shows only the Price Checker. A manager or the owner types their own details to bring the other screens back.</p>
        </div>
        <form class="space-y-4" autocomplete="off" (submit)="$event.preventDefault(); submit()">
          <div class="grid grid-cols-2 gap-2" role="tablist" aria-label="How to prove who you are">
            <button type="button" role="tab" class="app-focus min-h-[56px] rounded-lg border px-2 text-base font-semibold" [class]="mode() === 'pin' ? 'border-primary bg-primary text-on-primary' : 'border-ink/25 bg-panel text-ink'" [attr.aria-selected]="mode() === 'pin'" data-testid="kiosk-restore-mode-pin" (click)="choose('pin')">Staff code and PIN</button>
            <button type="button" role="tab" class="app-focus min-h-[56px] rounded-lg border px-2 text-base font-semibold" [class]="mode() === 'password' ? 'border-primary bg-primary text-on-primary' : 'border-ink/25 bg-panel text-ink'" [attr.aria-selected]="mode() === 'password'" data-testid="kiosk-restore-mode-password" (click)="choose('password')">E-mail and password</button>
          </div>
          @if (mode() === 'pin') {
            <div><label class="app-label" for="kr-code">Staff code</label><input #first id="kr-code" class="app-input min-h-[56px] font-mono text-lg uppercase" name="kr-code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20" data-testid="kiosk-restore-code" [ngModel]="code()" (ngModelChange)="code.set($event)" /></div>
            <div><label class="app-label" for="kr-pin">PIN</label><input id="kr-pin" class="app-input min-h-[56px] font-mono text-lg" name="kr-pin" type="password" inputmode="numeric" autocomplete="one-time-code" maxlength="12" data-testid="kiosk-restore-pin" [ngModel]="secret()" (ngModelChange)="secret.set($event)" /></div>
          } @else {
            <div><label class="app-label" for="kr-email">E-mail</label><input #first id="kr-email" class="app-input min-h-[56px] text-lg" name="kr-email" type="email" autocomplete="off" spellcheck="false" data-testid="kiosk-restore-email" [ngModel]="email()" (ngModelChange)="email.set($event)" /></div>
            <div><label class="app-label" for="kr-password">Password</label><input id="kr-password" class="app-input min-h-[56px] text-lg" name="kr-password" type="password" autocomplete="one-time-code" maxlength="128" data-testid="kiosk-restore-password" [ngModel]="secret()" (ngModelChange)="secret.set($event)" /></div>
          }
          @if (error()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="kiosk-restore-error">{{ error() }}</p> }
          <div class="flex flex-col gap-2 sm:flex-row-reverse">
            <button type="submit" class="btn-primary min-h-[56px] flex-1 text-lg" data-testid="kiosk-restore-submit" [disabled]="busy() || !ready()">{{ busy() ? 'Checking...' : 'Bring the screens back' }}</button>
            <button type="button" class="btn-outline min-h-[56px] flex-1 text-lg" data-testid="kiosk-restore-cancel" [disabled]="busy()" (click)="cancel()">Cancel</button>
          </div>
        </form>
      </div>
    </div>
  `
})
export class KioskRestoreComponent implements AfterViewInit {
  private readonly kiosk = inject(KioskService);
  private readonly branches = inject(BranchContextService);
  private readonly firstBox = viewChild<ElementRef<HTMLInputElement>>('first');

  /** The dialog was closed without bringing the screens back. */
  readonly closed = output<void>();

  protected readonly mode = signal<'pin' | 'password'>('pin');
  protected readonly code = signal('');
  protected readonly email = signal('');
  protected readonly secret = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly ready = computed(() => this.secret().length > 0 && (this.mode() === 'pin' ? this.code().trim().length > 0 : this.email().trim().length > 0));

  ngAfterViewInit(): void {
    this.firstBox()?.nativeElement.focus();
  }

  protected choose(mode: 'pin' | 'password'): void {
    if (this.busy()) return;
    this.mode.set(mode);
    this.error.set(null);
    this.secret.set('');
    setTimeout(() => this.firstBox()?.nativeElement.focus());
  }

  protected cancel(): void {
    if (this.busy()) return;
    this.secret.set('');
    this.closed.emit();
  }

  protected async submit(): Promise<void> {
    if (this.busy() || !this.ready()) return;
    const branchId = this.branches.activeId();
    if (!branchId) { this.error.set('This device has no branch to check you at. Ask the owner to give this sign-in a branch.'); return; }
    const pair: PriceCheckerCredentials = this.mode() === 'pin'
      ? { staffCode: this.code().trim().toUpperCase(), pin: this.secret() }
      : { email: this.email().trim(), password: this.secret() };
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.kiosk.restore(branchId, pair);   // on success the device signs itself out and this dialog goes with the page
    } catch (err) {
      this.error.set(toApiError(err).message);
    } finally {
      this.secret.set('');
      this.busy.set(false);
    }
  }
}
