import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { toApiError } from '../../core/services/api.util';
import { KioskService } from '../../core/services/kiosk.service';
import { PriceLookupApi } from '../../core/services/price-lookup.service';

/**
 * The small set-up panel at the foot of the Price Look-up screen, for a person who holds `pricelookup.manage` (owner's decisions, 2026-12-25): the one switch that says whether a shopper's Price Checker shows
 * only the look-up. It is where the choice made in the set-up wizard is changed later, because the checklist on the dashboard disappears once set-up is finished. The server keeps the choice and refuses anybody who
 * does not hold the right; this panel is only shown to a person who does (UX, constitution Article 2). Saving never sends the audience (the server then counts it as customers): this switch only flips the hiding.
 */
@Component({
  selector: 'zp-price-checker-setup',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="app-card flex flex-col gap-3" aria-labelledby="pcs-title" data-testid="pc-setup" [attr.data-state]="state()">
      <h2 id="pcs-title" class="text-xl font-bold">Price Checker set-up</h2>
      @if (state() === 'loading') {
        <p class="text-base text-ink/80" role="status" data-testid="pc-setup-loading">Reading the setting...</p>
      } @else if (state() === 'unreadable') {
        <p class="sys-alert sys-alert-danger" role="alert" data-testid="pc-setup-read-error">{{ error() }}</p>
        <button type="button" class="btn-outline min-h-[56px] self-start px-5 text-base" data-testid="pc-setup-retry" (click)="read()">Try again</button>
      } @else {
        <label class="flex min-h-[56px] cursor-pointer items-start gap-3">
          <input type="checkbox" role="switch" class="app-focus mt-1 h-7 w-7 shrink-0 accent-[rgb(var(--primary-rgb))]" data-testid="pc-setup-hide" [checked]="hide()" [disabled]="busy()" [attr.aria-describedby]="'pcs-help'" (change)="save($any($event.target))" />
          <span>
            <span class="block text-lg font-semibold">Shoppers' price checkers show only the look-up</span>
            <span id="pcs-help" class="mt-1 block text-base text-ink/80">On means a Price Checker (customer) sign-in fills the screen and shows only the look-up: no menu, no other screen and no sign-out button. The other screens come back only when someone who may set the Price Checker up types their staff code and PIN, or their e-mail and password. Off means it is an ordinary look-up screen.</span>
          </span>
        </label>
        @if (busy()) { <p class="text-base text-ink/80" role="status" data-testid="pc-setup-busy">Saving...</p> }
        @if (saved()) { <p class="sys-alert sys-alert-success" role="status" data-testid="pc-setup-saved">{{ saved() }}</p> }
        @if (error()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="pc-setup-error">{{ error() }}</p> }
      }
    </section>
  `
})
export class PriceCheckerSetupComponent {
  private readonly api = inject(PriceLookupApi);
  private readonly kiosk = inject(KioskService);

  protected readonly state = signal<'loading' | 'unreadable' | 'ready'>('loading');
  protected readonly hide = signal(false);
  protected readonly busy = signal(false);
  protected readonly saved = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);

  constructor() {
    void this.read();
  }

  protected async read(): Promise<void> {
    this.state.set('loading');
    this.error.set(null);
    try {
      this.hide.set((await firstValueFrom(this.api.kiosk())).hideScreens);
      this.state.set('ready');
    } catch (err) {
      this.error.set(`The setting could not be read. ${toApiError(err).message}`);
      this.state.set('unreadable');
    }
  }

  protected async save(box: HTMLInputElement): Promise<void> {
    const hideScreens = box.checked;
    if (this.busy()) { box.checked = this.hide(); return; }
    this.busy.set(true);
    this.saved.set(null);
    this.error.set(null);
    try {
      const done = await this.kiosk.saveSetup({ hideScreens });
      this.hide.set(done.hideScreens);
      this.saved.set(done.hideScreens
        ? 'Saved. A shopper\'s price checker shows only the look-up from the next time it is signed in or reloaded.'
        : 'Saved. A shopper\'s price checker stops hiding the other screens from the next time it is signed in or reloaded.');
    } catch (err) {
      // The switch goes back to what the server still holds. The box is put back by hand: the signal still holds the old answer, so setting it again would change nothing and the box would stay where the touch left it.
      box.checked = !hideScreens;
      this.hide.set(!hideScreens);
      this.error.set(toApiError(err).message);
    } finally {
      this.busy.set(false);
    }
  }
}
