import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { OnboardingStep } from '../../core/models/api.model';
import { FEATURES, SCREEN_PERMISSIONS } from '../../core/models/rbac.model';
import { AuthService } from '../../core/services/auth.service';
import { OnboardingService } from '../../core/services/domain.services';
import { BrandMarkComponent } from '../../shared/ui/brand-mark.component';
import { ConfirmHostComponent, ToastHostComponent } from '../../shared/ui/feedback';
import { BrandingEditorComponent } from '../branding/branding-editor.component';
import { StaffRbacComponent } from '../staff-rbac/staff-rbac.component';
import { SubscriptionComponent } from '../subscription/subscription.component';
import { PriceCheckerStepComponent } from './price-checker-step.component';

const STEP_LABELS: Record<OnboardingStep, { title: string; blurb: string }> = {
  Company: { title: 'Company', blurb: 'Your business details' },
  Branding: { title: 'Brand', blurb: 'Logo, colours and receipts' },
  Staff: { title: 'Staff & roles', blurb: 'Invite your team and set permissions' },
  Subscription: { title: 'Plan', blurb: 'Choose your plan and modules' },
  PriceChecker: { title: 'Price Checker', blurb: 'Optional: a price screen for the shop floor' }
};

/** The steps that have a panel in the wizard; the company step is finished by registration. */
type Panel = Exclude<OnboardingStep, 'Company'>;
const PANELS: readonly Panel[] = ['Branding', 'Staff', 'Subscription', 'PriceChecker'];

/**
 * First-run setup. The company step is finished by registration; the brand, staff and plan steps are panels of this wizard, so an owner
 * can go on from one to the next without leaving it. The staff and plan panels are the real Staff &amp; roles and Subscription screens
 * in their `embedded` form, so there is one place that adds a person or changes a plan. Every step can be skipped and done later from
 * the dashboard. Progress is stored on the server (and the branding draft autosaves), so leaving and coming back resumes at the first
 * step not yet done, from any device.
 *
 * A fifth step, the Price Checker, is OPTIONAL (owner's decision, 2026-12-25): it exists here only for a company whose plan has the price look-up and a person who holds `pricelookup.manage`, it opens
 * after the brand like the others, and it never counts towards the percentage or towards set-up being finished (the server says so, and the tracker shows its tile as optional). The address can name the step
 * to open (`/onboarding?step=Staff`, the dashboard's checklist does): it is honoured only when the step exists and is open, otherwise the wizard starts where it always did.
 */
@Component({
    selector: 'zp-onboarding',
    imports: [RouterLink, BrandMarkComponent, BrandingEditorComponent, StaffRbacComponent, SubscriptionComponent, PriceCheckerStepComponent, ToastHostComponent, ConfirmHostComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="min-h-screen bg-canvas text-ink">
      <header class="border-b border-ink/10 bg-panel">
        <div class="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3">
          <div class="flex items-center gap-3">
            <zp-brand-mark [logoUrl]="branding()?.logoUrl ?? null" [initials]="branding()?.initialsFallback ?? 'ZP'" [name]="tenantName()" [size]="36" />
            <div>
              <p class="text-sm font-bold">{{ tenantName() }}</p>
              <p class="text-xs text-ink/70">Set up your workspace</p>
            </div>
          </div>
          <button type="button" class="btn-ghost text-sm" (click)="signOut()">Sign out</button>
        </div>
      </header>

      <main class="mx-auto max-w-7xl px-4 py-6">
        <div class="mb-6" role="group" aria-label="Setup progress">
          <div class="mb-2 flex items-center justify-between text-sm">
            <p class="font-semibold">Step {{ shownIndex() + 1 }} of {{ steps().length }}: {{ labelFor(shown()).title }}</p>
            <p class="text-ink/80" data-testid="progress-percent">{{ percent() }}% complete</p>
          </div>
          <div class="h-2 overflow-hidden rounded-full bg-ink/10" role="progressbar" [attr.aria-valuenow]="percent()" aria-valuemin="0" aria-valuemax="100">
            <div class="h-full bg-primary transition-all" [style.width.%]="percent()"></div>
          </div>
          <ol class="mt-3 grid gap-2" [class]="steps().length > 4 ? 'sm:grid-cols-5' : 'sm:grid-cols-4'">
            @for (s of steps(); track s.step) {
              <li class="rounded-lg border text-sm" [class]="s.step === shown() ? 'border-primary bg-primary/10' : 'border-ink/15'" [attr.aria-current]="s.step === shown() ? 'step' : null">
                @if (canOpen(s.step)) {
                  <button type="button" class="app-focus block w-full rounded-lg p-2 text-left" (click)="open(s.step)" [attr.data-testid]="'wizard-step-' + s.step">
                    <span class="font-semibold">{{ s.completed ? 'Done: ' : '' }}{{ labelFor(s.step).title }}</span>
                    <span class="block text-xs text-ink/70">{{ labelFor(s.step).blurb }}</span>
                    @if (s.optional) { <span class="mt-1 block text-xs font-semibold text-ink/80">Optional</span> }
                  </button>
                } @else {
                  <div class="p-2">
                    <span class="font-semibold">{{ s.completed ? 'Done: ' : '' }}{{ labelFor(s.step).title }}</span>
                    <span class="block text-xs text-ink/70">{{ labelFor(s.step).blurb }}</span>
                    @if (s.optional) { <span class="mt-1 block text-xs font-semibold text-ink/80">Optional</span> }
                  </div>
                }
              </li>
            }
          </ol>
        </div>

        <!-- Kept in the page (only hidden) while another step is open, so an edit made a moment ago is never thrown away by changing step. -->
        <div [hidden]="shown() !== 'Branding'">
          @if (brandDone()) {
            <section class="app-card space-y-3 text-center" aria-live="polite" data-testid="brand-done">
              <p class="text-xl font-bold">Your brand is live.</p>
              <p class="text-ink/80">Everyone in {{ tenantName() }} now sees your logo and colours. Next, invite your team and set what each person can do.</p>
              <div class="flex flex-wrap justify-center gap-2">
                <button type="button" class="btn-primary" data-testid="go-staff" (click)="open('Staff')">Set up staff &amp; roles</button>
                <button type="button" class="btn-outline" data-testid="go-subscription" (click)="open('Subscription')">Choose your plan</button>
                <a routerLink="/app/dashboard" class="btn-outline" data-testid="go-dashboard">Go to the dashboard</a>
                <button type="button" class="btn-outline" (click)="brandDone.set(false)">Keep editing brand</button>
              </div>
            </section>
          } @else {
            <zp-branding-editor mode="onboarding" (saved)="onSaved()" />
          }
        </div>

        @if (shown() === 'Staff') {
          <section class="space-y-4" aria-labelledby="staff-step-heading" data-testid="panel-staff">
            <div class="app-card">
              <h2 id="staff-step-heading" class="text-xl font-bold">Invite your team</h2>
              <p class="mt-1 text-ink/80">Add the people who will use ZestPoint and give each one the access their job needs. You can skip this now and do it later under <strong>Admin</strong>, then <strong>Staff</strong>.</p>
            </div>
            @if (canStaff()) {
              <zp-staff-rbac class="block" [embedded]="true" />
            } @else {
              <p class="sys-alert sys-alert-warning" role="status" data-testid="staff-not-allowed">Your role cannot manage staff, so this step is for someone who can. You can skip it.</p>
            }
            <div class="flex flex-wrap justify-between gap-2">
              <button type="button" class="btn-outline" data-testid="staff-back" (click)="open('Branding')">Back to brand</button>
              <button type="button" class="btn-primary" data-testid="staff-next" (click)="open('Subscription')">{{ done().has('Staff') ? 'Next: choose your plan' : 'Skip for now' }}</button>
            </div>
          </section>
        }

        @if (shown() === 'Subscription') {
          <section class="space-y-4" aria-labelledby="plan-step-heading" data-testid="panel-plan">
            <div class="app-card">
              <h2 id="plan-step-heading" class="text-xl font-bold">Choose your plan</h2>
              <p class="mt-1 text-ink/80">Pick a plan and, if you like, save a payment method. A new company starts on a free trial, and you can change any of this later under <strong>Admin</strong>, then <strong>Subscription</strong>.</p>
            </div>
            @if (canPlan()) {
              <zp-subscription class="block" [embedded]="true" />
            } @else {
              <p class="sys-alert sys-alert-warning" role="status" data-testid="plan-not-allowed">Your role cannot manage the subscription, so this step is for someone who can. You can skip it.</p>
            }
            <div class="flex flex-wrap justify-between gap-2">
              <button type="button" class="btn-outline" data-testid="plan-back" (click)="open('Staff')">Back to staff &amp; roles</button>
              <div class="flex flex-wrap gap-2">
                @if (priceCheckerStep()) { <button type="button" class="btn-outline" data-testid="plan-next" (click)="open('PriceChecker')">Next: the Price Checker (optional)</button> }
                <a routerLink="/app/dashboard" class="btn-primary" data-testid="finish-setup">{{ done().has('Subscription') ? 'Finish and go to the dashboard' : 'Skip for now and go to the dashboard' }}</a>
              </div>
            </div>
          </section>
        }

        @if (shown() === 'PriceChecker' && priceCheckerStep()) {
          <section class="space-y-4" aria-labelledby="pc-step-heading" data-testid="panel-pricechecker">
            <div class="app-card">
              <h2 id="pc-step-heading" class="text-xl font-bold">Set up the Price Checker</h2>
              <p class="mt-1 text-ink/80">A Price Checker is a screen on a shelf or at a counter: a barcode is scanned, or a name typed, and the price comes up in very large print. This step is optional and never holds up your set-up. You can skip it now and do it later under <strong>Sell</strong>, then <strong>Price Look-up</strong>.</p>
            </div>
            <zp-price-checker-step (goStaff)="open('Staff')" />
            <div class="flex flex-wrap justify-between gap-2">
              <button type="button" class="btn-outline" data-testid="pc-back" (click)="open('Subscription')">Back to the plan</button>
              <a routerLink="/app/dashboard" class="btn-primary" data-testid="finish-setup-pc">{{ done().has('PriceChecker') ? 'Go to the dashboard' : 'Skip for now and go to the dashboard' }}</a>
            </div>
          </section>
        }
      </main>

      <!-- The wizard is outside the application frame, which is where these normally live; the staff and plan panels need them. -->
      <zp-toast-host />
      <zp-confirm-host />
    </div>
  `
})
export class OnboardingComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly onboarding = inject(OnboardingService);

  protected readonly branding = this.auth.branding;
  protected readonly tenantName = computed(() => this.auth.tenant()?.name ?? 'Your company');
  protected readonly canStaff = computed(() => this.auth.hasPermission(SCREEN_PERMISSIONS.STAFF_VIEW));
  protected readonly canPlan = computed(() => this.auth.hasPermission(SCREEN_PERMISSIONS.SUBSCRIPTIONS_VIEW));
  /** The Price Checker step exists for a person who may set it up, in a company whose plan has the price look-up (and may change it: a read-only module would refuse the save). UX only: the server refuses the rest. */
  protected readonly canPriceChecker = computed(() => this.auth.hasPermission(SCREEN_PERMISSIONS.PRICE_LOOKUP_MANAGE) && this.auth.accessModeFor(FEATURES.PRICE_LOOKUP) === 'full');
  /** The steps the tracker shows: what the server lists, without the optional Price Checker step when this person or company has no use for it. */
  protected readonly steps = computed(() => (this.auth.onboarding()?.steps ?? []).filter((s) => s.step !== 'PriceChecker' || this.canPriceChecker()));
  protected readonly percent = computed(() => this.auth.onboarding()?.percent ?? 0);
  protected readonly done = computed(() => new Set(this.steps().filter((s) => s.completed).map((s) => s.step)));
  /** Whether the Price Checker step is in this wizard (it is hidden, not merely empty, when it is not). */
  protected readonly priceCheckerStep = computed(() => this.steps().some((s) => s.step === 'PriceChecker'));

  /**
   * The step on show. It starts at the step the address asked for (`?step=`, from the dashboard's checklist) when that step is open, else at the first required step not done, and then moves only when the
   * person moves it: finishing a step (publishing the brand, adding the first person) must not carry them off to the next one while they are still looking at the result.
   */
  protected readonly shown = signal<Panel>(this.firstShown());
  protected readonly shownIndex = computed(() => Math.max(0, this.steps().findIndex((s) => s.step === this.shown())));
  protected readonly brandDone = signal(false);

  private firstShown(): Panel {
    const asked = this.route.snapshot.queryParamMap.get('step');
    const wanted = PANELS.find((p) => p === asked);
    if (wanted && this.canOpen(wanted) && this.steps().some((s) => s.step === wanted)) return wanted;
    return PANELS.find((p) => this.steps().some((s) => s.step === p && !s.optional && !s.completed)) ?? 'Branding';
  }

  protected labelFor(step: OnboardingStep) {
    return STEP_LABELS[step];
  }

  /** The steps after the brand open once the brand is published, so nobody leaves a half-made brand behind a step they cannot come back from. */
  protected canOpen(step: OnboardingStep): boolean {
    return step === 'Branding' || (step !== 'Company' && this.done().has('Branding'));
  }

  protected open(step: OnboardingStep): void {
    if (step === 'Company' || !this.canOpen(step)) return;
    this.brandDone.set(false);
    this.shown.set(step);
    this.refreshProgress();
  }

  /** The staff and plan panels finish their own steps on the server (a role made, a person added, a payment method saved); this reads that back so the tracker is right. */
  private refreshProgress(): void {
    this.onboarding.get().subscribe({
      next: (p) => this.auth.patchOnboarding(p),
      error: (err: unknown) => console.error('Onboarding: the setup progress could not be read again; the tracker keeps what it showed.', err)
    });
  }

  protected onSaved(): void {
    this.brandDone.set(true);
  }

  protected signOut(): void {
    void this.auth.logout();
  }
}
