import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { PriceCheckerAudience } from '../../core/models/price-lookup.model';
import { toApiError } from '../../core/services/api.util';
import { KioskService } from '../../core/services/kiosk.service';

const AUDIENCES: readonly { readonly id: PriceCheckerAudience; readonly title: string; readonly words: string }[] = [
  { id: 'customers', title: 'Customers', words: 'Shoppers check prices themselves, on a screen on a shelf or at the counter.' },
  { id: 'staff', title: 'Staff', words: 'Your team checks prices, and also sees how many are in stock and where.' },
  { id: 'both', title: 'Both', words: 'A screen for shoppers and a screen for your team.' }
];

/**
 * The optional "Price Checker" step of the set-up wizard (owner's decisions, 2026-12-25). It asks who will use the Price Checker (customers, staff or both) and, only when customers are among them, whether to hide
 * the other screens on the shoppers' device. Saving goes through the server (`PUT price-lookup/setup`), which completes the step and refuses a person without the right; a failure is one plain line that stays on screen.
 * After saving it says what to do next: make a person with the matching Price Checker role and sign the device in with their staff code and PIN. Hiding is never offered for staff: their view is not left on a shelf.
 */
@Component({
  selector: 'zp-price-checker-step',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (savedAs(); as s) {
      <section class="app-card space-y-3" aria-live="polite" data-testid="pc-saved">
        <p class="text-xl font-bold">The Price Checker is set up.</p>
        <p class="text-ink/80">{{ summary() }}</p>
        <p class="font-semibold" data-testid="pc-next">Next: {{ nextStep() }}</p>
        @if (s.hide) { <p class="text-ink/80">The first time that device opens the Price Checker it asks for a touch to go full screen.</p> }
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn-primary min-h-[56px] px-6 text-base" data-testid="pc-go-staff" (click)="goStaff.emit()">Add the person in Staff &amp; roles</button>
          <button type="button" class="btn-outline min-h-[56px] px-6 text-base" data-testid="pc-change" (click)="savedAs.set(null)">Change my answers</button>
        </div>
      </section>
    } @else {
      <form class="space-y-5" (submit)="$event.preventDefault(); save()" data-testid="pc-form">
        <fieldset class="app-card space-y-3">
          <legend class="text-lg font-bold">Who will use the Price Checker?</legend>
          <div class="grid gap-2 sm:grid-cols-3">
            @for (a of audiences; track a.id) {
              <label class="flex min-h-[72px] cursor-pointer items-start gap-3 rounded-xl border-2 p-3" [class]="audience() === a.id ? 'border-primary bg-primary/10' : 'border-ink/20'">
                <input type="radio" name="pc-audience" class="app-focus mt-1 h-6 w-6 shrink-0" [value]="a.id" [checked]="audience() === a.id" [attr.data-testid]="'pc-audience-' + a.id" (change)="pickAudience(a.id)" />
                <span><span class="block text-lg font-semibold">{{ a.title }}</span><span class="block text-sm text-ink/80">{{ a.words }}</span></span>
              </label>
            }
          </div>
        </fieldset>

        @if (asksHide()) {
          <fieldset class="app-card space-y-3" data-testid="pc-hide-question">
            <legend class="text-lg font-bold">Hide the other screens on the Price Checker?</legend>
            <p class="text-sm text-ink/80">This is for the customers' Price Checker. A Price Checker for staff is never hidden.</p>
            <div class="grid gap-2 sm:grid-cols-2">
              <label class="flex min-h-[56px] cursor-pointer items-center gap-3 rounded-xl border-2 p-3" [class]="hide() === true ? 'border-primary bg-primary/10' : 'border-ink/20'">
                <input type="radio" name="pc-hide" class="app-focus h-6 w-6 shrink-0" [checked]="hide() === true" data-testid="pc-hide-yes" (change)="hide.set(true)" />
                <span class="text-lg font-semibold">Yes, hide them</span>
              </label>
              <label class="flex min-h-[56px] cursor-pointer items-center gap-3 rounded-xl border-2 p-3" [class]="hide() === false ? 'border-primary bg-primary/10' : 'border-ink/20'">
                <input type="radio" name="pc-hide" class="app-focus h-6 w-6 shrink-0" [checked]="hide() === false" data-testid="pc-hide-no" (change)="hide.set(false)" />
                <span class="text-lg font-semibold">No, keep them</span>
              </label>
            </div>
            @if (hide() === true) {
              <p class="rounded-lg bg-ink/5 p-3 text-base" data-testid="pc-hide-explain">Yes: the Price Checker fills the whole screen and shows only the look-up. The menu and every other screen disappear from it. They come back only when a manager or the owner types their staff code and PIN, or their e-mail and password, on that device.</p>
            } @else if (hide() === false) {
              <p class="rounded-lg bg-ink/5 p-3 text-base" data-testid="pc-hide-explain">No: Price Look-up stays a screen like any other. Nothing is put in full screen and nobody is asked for details to leave it.</p>
            }
          </fieldset>
        }

        @if (error()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="pc-error">{{ error() }}</p> }
        @if (!ready() && audience() !== null) { <p class="text-sm text-ink/80" role="status" data-testid="pc-hint">Answer the question above to go on.</p> }
        <button type="submit" class="btn-primary min-h-[56px] px-8 text-lg" data-testid="pc-save" [disabled]="busy() || !ready()">{{ busy() ? 'Saving...' : 'Save the Price Checker set-up' }}</button>
      </form>
    }
  `
})
export class PriceCheckerStepComponent {
  private readonly kiosk = inject(KioskService);

  /** The person pressed "Add the person in Staff & roles". */
  readonly goStaff = output<void>();

  protected readonly audiences = AUDIENCES;
  protected readonly audience = signal<PriceCheckerAudience | null>(null);
  protected readonly hide = signal<boolean | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly savedAs = signal<{ readonly audience: PriceCheckerAudience; readonly hide: boolean } | null>(null);

  /** Hiding is only ever asked when customers will use it. */
  protected readonly asksHide = computed(() => this.audience() === 'customers' || this.audience() === 'both');
  protected readonly ready = computed(() => this.audience() !== null && (!this.asksHide() || this.hide() !== null));

  protected readonly summary = computed(() => {
    const s = this.savedAs();
    if (!s) return '';
    const who = s.audience === 'customers' ? 'customers' : s.audience === 'staff' ? 'staff' : 'customers and staff';
    return s.audience === 'staff'
      ? `It is for ${who}, and nothing is hidden: a staff Price Checker is never hidden.`
      : s.hide ? `It is for ${who}, and the shoppers' Price Checker hides the other screens.` : `It is for ${who}, and nothing is hidden.`;
  });

  protected readonly nextStep = computed(() => {
    const s = this.savedAs();
    const customer = 'Price Checker (customer)';
    const staff = 'Price Checker (staff)';
    const role = s?.audience === 'staff' ? `the role ${staff}` : s?.audience === 'both' ? `the role ${customer} for the shoppers' screen and one with the role ${staff} for the team's` : `the role ${customer}`;
    return `add a person with ${role} in Staff & roles, then sign the shelf device in with their staff code and PIN.`;
  });

  protected pickAudience(audience: PriceCheckerAudience): void {
    this.audience.set(audience);
    this.error.set(null);
    if (audience === 'staff') this.hide.set(null);
  }

  protected async save(): Promise<void> {
    const audience = this.audience();
    if (!audience || !this.ready() || this.busy()) return;
    const hideScreens = this.asksHide() && this.hide() === true;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.kiosk.saveSetup({ audience, hideScreens });
      this.savedAs.set({ audience, hide: hideScreens });
    } catch (err) {
      this.error.set(toApiError(err).message);
    } finally {
      this.busy.set(false);
    }
  }
}
