import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, filter, map, of, switchMap, tap } from 'rxjs';
import {
  BAR_MAN_METHOD_TYPES, EnterpriseTypeCode, EnterpriseTypeDto, RegisterCompanyRequest
} from '../../core/models/api.model';
import { PlanSelectionDto, PricingCatalogDto, PricingCurrency, QuoteDto } from '../../core/models/pricing.model';
import { PlanBuilderComponent } from '../../core/pricing/plan-builder.component';
import { describeSelection, formatMinor, isSellablePlan, newSelection, parseSelectionQuery, tidySelection, tierList } from '../../core/pricing/pricing.logic';
import { PricingApi } from '../../core/services/pricing.services';
import {
  CHECKOUT_STYLE_LABELS, COUNTRIES, CURRENCIES, MODULE_LABELS, WALLET_CURRENCIES, browserTimeZone, timeZones
} from '../../core/models/reference-data';
import { FeatureCode } from '../../core/models/rbac.model';
import { ApiError, toApiError } from '../../core/services/api.util';
import { AuthService } from '../../core/services/auth.service';
import { BrandingApiService, RegistrationService } from '../../core/services/domain.services';
import { computeInitials } from '../../core/theme/theme-tokens';
import { ThemeToggleComponent } from '../../public/layout/theme-toggle.component';
import { PublicThemeService } from '../../public/public-theme.service';
import { BrandMarkComponent } from '../../shared/ui/brand-mark.component';
import { SearchSelectComponent, SelectOption } from '../../shared/ui/search-select.component';

type Step = 'type' | 'company' | 'admin';
const STEPS: readonly { key: Step; label: string }[] = [
  { key: 'type', label: 'Business type' }, { key: 'company', label: 'Company' }, { key: 'admin', label: 'Your account' }
];

const DRAFT_KEY = 'zp.register.draft.v1';
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^[+()\d\s.-]{7,32}$/;

/** Something that stops the person moving on: shown under its field once touched, and listed beside the button always. */
interface Problem {
  /** Same key the API uses for the field, so a server error replaces the local one. */
  field: string;
  /** Short name for the "Still needed" line. */
  label: string;
  message: string;
}

type SlugStatus = 'idle' | 'checking' | 'available' | 'taken' | 'unknown';
/** The outcome of checking one specific slug; `slug` says which, so a stale result is never applied to newer text. */
interface SlugState { slug: string; status: SlugStatus; reason?: string | null; suggestion?: string | null }

const isCheckableSlug = (slug: string): boolean => slug.length >= 3 && SLUG_RE.test(slug);

function slugProblem(slug: string): string | null {
  if (!slug) return 'Choose your ZestPoint address.';
  if (slug.length < 3) return 'Your address needs at least 3 characters.';
  if (!SLUG_RE.test(slug)) return 'Use only lowercase letters, numbers and single hyphens, and do not start or end with a hyphen.';
  return null;
}

function emailProblem(value: string, whenEmpty: string): string | null {
  const v = value.trim();
  if (!v) return whenEmpty;
  return EMAIL_RE.test(v) ? null : 'Enter a valid email address, like name@company.com.';
}

function phoneProblem(value: string): string | null {
  const v = value.trim();
  if (!v) return 'Enter the business phone number.';
  return PHONE_RE.test(v) ? null : 'Enter a valid phone number, for example +234 803 309 0486.';
}

interface Draft {
  type: EnterpriseTypeCode | null;
  /** Further types for a business that is several things at once (bar + nightclub + hotel). */
  additionalTypes: EnterpriseTypeCode[];
  /** The answer to "will you use the bar man method?" (asked of bar-type businesses only); null until answered. */
  useBarManMethod: boolean | null;
  customType: string;
  companyName: string;
  slug: string;
  slugTouched: boolean;
  businessEmail: string;
  businessPhone: string;
  countryCode: string;
  currencyCode: string;
  /** Extra wallets to open; the default-currency wallet is always created. */
  walletCurrencies: string[];
  timeZoneId: string;
  primaryLocation: string;
  adminFullName: string;
  adminEmail: string;
  step: Step;
}

/**
 * Registration: choose the enterprise type (searchable), describe the company, create the owner account.
 * Progress up to the password is saved locally so a refresh or a later visit resumes where the person left off (the
 * password is never stored). On success the owner is signed in and sent to the onboarding wizard, whose progress is saved
 * on the server.
 */
@Component({
    selector: 'zp-register',
    imports: [FormsModule, RouterLink, SearchSelectComponent, BrandMarkComponent, ThemeToggleComponent, PlanBuilderComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    // The page is prerendered for search engines, but a returning visitor's saved progress (and the browser's own time zone) is only known in the browser,
    // so the browser draws this page afresh instead of re-using the prerendered markup.
    host: { ngSkipHydration: 'true' },
    template: `
    <main class="mx-auto min-h-screen max-w-5xl px-4 py-8 text-ink">
      <header class="mb-6 flex items-center justify-between">
        <a routerLink="/" class="app-focus flex items-center gap-2 rounded-lg" aria-label="ZestPoint home">
          <span class="inline-grid h-9 w-9 place-items-center rounded-lg bg-primary font-bold text-on-primary">Z</span>
          <span class="text-lg font-bold">ZestPoint</span>
        </a>
        <div class="flex items-center gap-3">
          <p class="text-sm text-ink/80">Already registered? <a routerLink="/login" class="font-semibold text-ink underline">Sign in</a></p>
          <zp-theme-toggle />
        </div>
      </header>

      <h1 class="text-2xl font-bold sm:text-3xl">Register your business</h1>
      <p class="mt-1 text-ink/80">Takes about two minutes. You can change everything later.</p>

      <ol class="mt-6 grid grid-cols-3 gap-2" aria-label="Registration progress">
        @for (s of steps; track s.key; let i = $index) {
          <li class="rounded-lg border p-2 text-center text-sm" [class]="step() === s.key ? 'border-primary bg-primary/10 font-semibold' : i < stepIndex() ? 'border-success/50 text-ink' : 'border-ink/15 text-ink/70'"
              [attr.aria-current]="step() === s.key ? 'step' : null">
            <span class="block text-xs uppercase tracking-wide">Step {{ i + 1 }}</span>{{ s.label }}
          </li>
        }
      </ol>

      @if (formError()) { <p class="sys-alert sys-alert-danger mt-4" role="alert">{{ formError() }}</p> }

      <section class="app-card mt-4" aria-labelledby="r-plan-heading" data-testid="register-plan">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0">
            <h2 id="r-plan-heading" class="text-xs font-semibold uppercase tracking-wide text-ink/70">Your plan</h2>
            @if (planSel(); as sel) {
              <p class="font-semibold" data-testid="register-plan-summary">{{ planSummary() }}</p>
              <p class="text-xs text-ink/70">Your free trial runs on this plan and nothing is charged during it. {{ pricingCurrency() === 'NGN' ? 'Prices are in naira, because your country is Nigeria.' : 'Prices are in US dollars. A company in Nigeria pays in naira.' }} You can change your plan at any time under Admin, Subscription.</p>
            } @else {
              <p class="text-sm" data-testid="register-plan-none">You start on a free trial and choose your plan before it ends. You can also choose one now.</p>
            }
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="btn-outline !min-h-11" data-testid="register-plan-change" aria-controls="r-plan-panel" [attr.aria-expanded]="planOpen()" (click)="togglePlan()">{{ planOpen() ? 'Close' : planSel() ? 'Change plan' : 'Choose a plan' }}</button>
            @if (planSel()) { <button type="button" class="btn-ghost !min-h-11" data-testid="register-plan-clear" (click)="clearPlan()">Start the trial without choosing</button> }
          </div>
        </div>
        @if (planNote()) { <p class="sys-alert sys-alert-warning mt-3" role="status" data-testid="register-plan-note">{{ planNote() }} @if (planNoteContact()) { <a routerLink="/contact" class="underline">Talk to us</a> }</p> }
        @if (planError()) { <p class="sys-alert sys-alert-danger mt-3" role="alert" data-testid="register-plan-error">{{ planError() }}</p> }
        @if (planOpen()) {
          <div id="r-plan-panel" class="mt-4" data-testid="register-plan-panel">
            @if (planCatalog(); as c) {
              @if (planSel(); as sel) {
                <zp-plan-builder theme="app" prefix="rp" [catalog]="c" [selection]="sel" (selectionChange)="planSel.set($event)" [quoteFn]="planQuoteFn()" />
              }
            } @else if (planLoadError()) {
              <div class="space-y-2" role="alert"><p class="sys-alert sys-alert-danger">{{ planLoadError() }}</p><button type="button" class="btn-outline" data-testid="register-plan-retry" (click)="retryPlans()">Try again</button></div>
            } @else { <p class="text-sm text-ink/70" role="status">Loading the plans…</p> }
          </div>
        }
      </section>

      <div class="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section class="app-card space-y-4">
          @switch (step()) {
            @case ('type') {
              @if (loadError()) {
                <p class="sys-alert sys-alert-danger" role="alert">{{ loadError() }}</p>
                <button type="button" class="btn-outline" (click)="loadTypes()">Try again</button>
              } @else if (!types().length) {
                <p role="status">Loading business types...</p>
              } @else {
                <zp-search-select label="What type of business are you registering?" placeholder="Search: supermarket, bar, hotel..."
                                  testId="enterprise-type" [options]="typeOptions()" [value]="d().type" (valueChange)="pickType($event)" (blurred)="touch('enterpriseType')"
                                  [error]="shown()['enterpriseType'] || null" />
                @if (d().type) {
                  <fieldset data-testid="extra-types">
                    <legend class="app-label">Does your business operate as anything else too? (optional)</legend>
                    <div class="grid gap-2 sm:grid-cols-2">
                      @for (t of extraTypeChoices(); track t.code) {
                        <label class="flex min-h-11 items-center gap-2 rounded-lg border border-ink/15 px-3 py-2 text-sm">
                          <input type="checkbox" [checked]="d().additionalTypes.includes(t.code)" (change)="toggleType(t.code)" [attr.data-testid]="'extra-type-' + t.code" />
                          {{ t.name }}
                        </label>
                      }
                    </div>
                    <p class="app-hint">Your main type sets the starting theme and wording. The others add their suggested modules.</p>
                  </fieldset>
                }
                @if (barBusiness()) {
                  <fieldset data-testid="bar-man-question" [attr.aria-invalid]="!!shown()['useBarManMethod']">
                    <legend class="app-label">Will you use the bar man method?</legend>
                    <p class="app-hint mb-2 mt-0">An attendant takes the order at the table and presses Send. A bar man gets it on their own device, prepares it and taps Ready, and the attendant is told which table to take it to. Stock is deducted when the bar man marks it ready. You can change this later in Operations settings.</p>
                    <div class="grid gap-2 sm:grid-cols-2">
                      <label class="flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2 text-sm" [class]="d().useBarManMethod === true ? 'border-primary bg-primary/10' : 'border-ink/15'">
                        <input type="radio" name="bar-man-method" data-testid="bar-man-yes" [checked]="d().useBarManMethod === true" (change)="answerBarMan(true)" /> Yes, orders go to a bar man
                      </label>
                      <label class="flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2 text-sm" [class]="d().useBarManMethod === false ? 'border-primary bg-primary/10' : 'border-ink/15'">
                        <input type="radio" name="bar-man-method" data-testid="bar-man-no" [checked]="d().useBarManMethod === false" (change)="answerBarMan(false)" /> No, whoever takes the order serves it
                      </label>
                    </div>
                    @if (shown()['useBarManMethod']) { <p class="app-error" role="alert">{{ shown()['useBarManMethod'] }}</p> }
                  </fieldset>
                }
                @if (d().type === 'Other') {
                  <div>
                    <label class="app-label" for="r-custom">Describe your business</label>
                    <input id="r-custom" class="app-input" maxlength="100" [ngModel]="d().customType" (ngModelChange)="patch({ customType: $event })" (blur)="touch('customEnterpriseType')"
                           [attr.aria-invalid]="!!shown()['customEnterpriseType']" placeholder="e.g. Car wash, cinema, spa" data-testid="custom-type" />
                    @if (shown()['customEnterpriseType']) { <p class="app-error" role="alert">{{ shown()['customEnterpriseType'] }}</p> }
                  </div>
                }
              }
            }

            @case ('company') {
              <div class="grid gap-4 sm:grid-cols-2">
                <div class="sm:col-span-2">
                  <label class="app-label" for="r-name">Company or trading name</label>
                  <input id="r-name" class="app-input" maxlength="120" autocomplete="organization" [ngModel]="d().companyName" (ngModelChange)="onName($event)" (blur)="touch('companyName')"
                         [attr.aria-invalid]="!!shown()['companyName']" data-testid="company-name" />
                  @if (shown()['companyName']) { <p class="app-error" role="alert">{{ shown()['companyName'] }}</p> }
                </div>
                <div class="sm:col-span-2">
                  <label class="app-label" for="r-slug">Your ZestPoint address</label>
                  <div class="flex items-center gap-2">
                    <input id="r-slug" class="app-input font-mono" maxlength="63" [ngModel]="d().slug" (ngModelChange)="onSlug($event)" (blur)="touch('slug')" data-testid="slug"
                           [attr.aria-invalid]="!!shown()['slug'] || slugStatus() === 'taken'" aria-describedby="r-slug-hint" />
                    <span class="shrink-0 text-sm text-ink/70">.zestpoint.app</span>
                  </div>
                  <p id="r-slug-hint" class="app-hint" role="status">
                    @switch (slugStatus()) {
                      @case ('checking') { Checking availability... }
                      @case ('available') { <span class="text-success">Available</span> }
                      @case ('taken') { <span class="text-danger">{{ slugState().reason }}</span> @if (slugState().suggestion) { <button type="button" class="underline" (click)="useSlug(slugState().suggestion!)">Use {{ slugState().suggestion }}</button> } }
                      @case ('unknown') { We could not check this address just now. We will check it again when you create your account. }
                      @default { Staff use this with their staff code to sign in. }
                    }
                  </p>
                  @if (shown()['slug']) { <p class="app-error" role="alert">{{ shown()['slug'] }}</p> }
                </div>
                <div>
                  <label class="app-label" for="r-bemail">Business email</label>
                  <input id="r-bemail" type="email" class="app-input" autocomplete="email" [ngModel]="d().businessEmail" (ngModelChange)="patch({ businessEmail: $event })" (blur)="touch('businessEmail')"
                         [attr.aria-invalid]="!!shown()['businessEmail']" data-testid="business-email" />
                  @if (shown()['businessEmail']) { <p class="app-error" role="alert">{{ shown()['businessEmail'] }}</p> }
                </div>
                <div>
                  <label class="app-label" for="r-phone">Business phone</label>
                  <input id="r-phone" type="tel" class="app-input" autocomplete="tel" [ngModel]="d().businessPhone" (ngModelChange)="patch({ businessPhone: $event })" (blur)="touch('businessPhone')"
                         [attr.aria-invalid]="!!shown()['businessPhone']" data-testid="business-phone" />
                  @if (shown()['businessPhone']) { <p class="app-error" role="alert">{{ shown()['businessPhone'] }}</p> }
                </div>
                <zp-search-select label="Country" testId="country" [options]="countryOptions" [value]="d().countryCode" (valueChange)="pickCountry($event)" (blurred)="touch('countryCode')" [error]="shown()['countryCode'] || null" />
                <zp-search-select label="Default currency" testId="currency" [options]="currencyOptions" [value]="d().currencyCode" (valueChange)="patch({ currencyCode: $event })" (blurred)="touch('currencyCode')" [error]="shown()['currencyCode'] || null" />
                <fieldset class="sm:col-span-2" data-testid="wallets">
                  <legend class="app-label">Wallets</legend>
                  <p class="app-hint mb-2">We open a wallet in your default currency ({{ d().currencyCode }}). Tick any others you also trade in.</p>
                  <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    @for (c of walletCurrencies; track c) {
                      <label class="flex min-h-11 items-center gap-2 rounded-lg border border-ink/15 px-3 py-2 text-sm">
                        <input type="checkbox" [checked]="c === d().currencyCode || d().walletCurrencies.includes(c)" [disabled]="c === d().currencyCode"
                               (change)="toggleWallet(c)" [attr.data-testid]="'wallet-' + c" />
                        {{ c }}@if (c === d().currencyCode) { <span class="text-xs text-ink/70">default</span> }
                      </label>
                    }
                  </div>
                  @if (shown()['walletCurrencies']) { <p class="app-error" role="alert">{{ shown()['walletCurrencies'] }}</p> }
                </fieldset>
                <div class="sm:col-span-2">
                  <zp-search-select label="Time zone" testId="timezone" [options]="zoneOptions" [value]="d().timeZoneId" (valueChange)="patch({ timeZoneId: $event })" (blurred)="touch('timeZoneId')" [error]="shown()['timeZoneId'] || null" />
                </div>
                <div class="sm:col-span-2">
                  <label class="app-label" for="r-loc">Primary operating location</label>
                  <input id="r-loc" class="app-input" maxlength="300" autocomplete="street-address" [ngModel]="d().primaryLocation" (ngModelChange)="patch({ primaryLocation: $event })" (blur)="touch('primaryLocation')"
                         placeholder="Street, area, city" [attr.aria-invalid]="!!shown()['primaryLocation']" data-testid="location" />
                  @if (shown()['primaryLocation']) { <p class="app-error" role="alert">{{ shown()['primaryLocation'] }}</p> }
                </div>
                <div class="sm:col-span-2">
                  <p class="app-label">Logo (optional)</p>
                  <div class="flex items-center gap-3">
                    <zp-brand-mark [logoUrl]="logoPreview()" [initials]="initials()" [name]="d().companyName || 'Your company'" [size]="48" />
                    <label class="btn-outline cursor-pointer text-sm">Choose a logo
                      <input type="file" class="sr-only" accept="image/png,image/jpeg,image/webp,image/svg+xml" (change)="onLogo($event)" data-testid="logo-file" />
                    </label>
                    @if (logoFile()) { <button type="button" class="btn-ghost text-sm" (click)="clearLogo()">Remove</button> }
                  </div>
                  <p class="app-hint">No logo? We generate <strong>{{ initials() }}</strong> for you. You can add or change it any time.</p>
                  @if (logoNote()) { <p class="app-error" role="alert">{{ logoNote() }}</p> }
                </div>
              </div>
            }

            @case ('admin') {
              <p class="text-sm text-ink/80">This account becomes the company's CEO / Superadmin.</p>
              <div class="grid gap-4 sm:grid-cols-2">
                <div class="sm:col-span-2">
                  <label class="app-label" for="r-aname">Your full name</label>
                  <input id="r-aname" class="app-input" autocomplete="name" [ngModel]="d().adminFullName" (ngModelChange)="patch({ adminFullName: $event })" (blur)="touch('adminFullName')"
                         [attr.aria-invalid]="!!shown()['adminFullName']" data-testid="admin-name" />
                  @if (shown()['adminFullName']) { <p class="app-error" role="alert">{{ shown()['adminFullName'] }}</p> }
                </div>
                <div class="sm:col-span-2">
                  <label class="app-label" for="r-aemail">Your email (used to sign in)</label>
                  <input id="r-aemail" type="email" class="app-input" autocomplete="username" [ngModel]="d().adminEmail" (ngModelChange)="patch({ adminEmail: $event })" (blur)="touch('adminEmail')"
                         [attr.aria-invalid]="!!shown()['adminEmail']" data-testid="admin-email" />
                  @if (shown()['adminEmail']) { <p class="app-error" role="alert">{{ shown()['adminEmail'] }}</p> }
                </div>
                <div>
                  <label class="app-label" for="r-pw">Password</label>
                  <input id="r-pw" [type]="showPassword() ? 'text' : 'password'" class="app-input" autocomplete="new-password" [ngModel]="password()" (ngModelChange)="password.set($event)" (blur)="touch('adminPassword')"
                         [attr.aria-invalid]="!!shown()['adminPassword']" aria-describedby="r-pw-rules" data-testid="admin-password" />
                  @if (shown()['adminPassword']) { <p class="app-error" role="alert">{{ shown()['adminPassword'] }}</p> }
                </div>
                <div>
                  <label class="app-label" for="r-pw2">Confirm password</label>
                  <input id="r-pw2" [type]="showPassword() ? 'text' : 'password'" class="app-input" autocomplete="new-password" [ngModel]="confirm()" (ngModelChange)="confirm.set($event); touch('adminConfirm')"
                         (blur)="touch('adminConfirm')" [attr.aria-invalid]="!!shown()['adminConfirm']" data-testid="admin-confirm" />
                  @if (shown()['adminConfirm']) { <p class="app-error" role="alert">{{ shown()['adminConfirm'] }}</p> }
                </div>
                <label class="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" [ngModel]="showPassword()" (ngModelChange)="showPassword.set($event)" /> Show password</label>
                <ul id="r-pw-rules" class="space-y-0.5 text-xs sm:col-span-2" aria-label="Password requirements">
                  @for (r of passwordRules(); track r.label) {
                    <li [class]="r.ok ? 'text-success' : 'text-ink/70'">{{ r.ok ? 'Done:' : 'Needs:' }} {{ r.label }}</li>
                  }
                </ul>
                <label class="flex items-start gap-2 text-sm sm:col-span-2">
                  <input type="checkbox" class="mt-1" [ngModel]="accepted()" (ngModelChange)="accepted.set($event); touch('acceptTerms')" (blur)="touch('acceptTerms')"
                         [attr.aria-invalid]="!!shown()['acceptTerms']" [attr.aria-describedby]="shown()['acceptTerms'] ? 'r-terms-err' : null" data-testid="accept-terms" />
                  <span>I agree to the <a routerLink="/terms" target="_blank" class="underline">Terms of Service</a> and <a routerLink="/privacy" target="_blank" class="underline">Privacy Policy</a>.</span>
                </label>
                @if (shown()['acceptTerms']) { <p id="r-terms-err" class="app-error sm:col-span-2" role="alert">{{ shown()['acceptTerms'] }}</p> }
              </div>
            }
          }

          <div class="flex items-center justify-between gap-3 border-t border-ink/10 pt-4">
            <button type="button" class="btn-ghost" [disabled]="stepIndex() === 0 || submitting()" (click)="back()">Back</button>
            @if (step() !== 'admin') {
              <button type="button" class="btn-primary" (click)="next()" [disabled]="!canAdvance()" aria-describedby="step-status" data-testid="next">Continue</button>
            } @else {
              <button type="button" class="btn-primary" (click)="submit()" [disabled]="submitting() || !canSubmit()" aria-describedby="step-status" data-testid="submit">
                {{ submitting() ? 'Creating your account...' : 'Create my account' }}
              </button>
            }
          </div>

          <!-- Why the button is disabled: what is still missing, or what we are waiting for. -->
          <div id="step-status" class="space-y-0.5 text-right text-sm text-ink/80" role="status" aria-live="polite" data-testid="step-status">
            @if (blockers().length) { <p data-testid="step-blockers">Still needed: {{ blockers().join(', ') }}.</p> }
            @if (waitingFor(); as w) { <p data-testid="step-waiting">Waiting for {{ w }} to finish.</p> }
          </div>
        </section>

        <!-- What this type of business gets: the template drives defaults, terminology, modules and dashboard -->
        <aside class="app-card space-y-3 self-start" aria-label="Your starting setup" data-testid="setup-summary">
          <p class="text-xs font-semibold uppercase tracking-wide text-ink/70">Your starting setup</p>
          @if (selectedType(); as t) {
            <p class="font-bold">{{ t.name === 'Other' && d().customType ? d().customType : t.name }}</p>
            <p class="text-sm text-ink/80">{{ t.description }}</p>
            <dl class="space-y-1 text-sm">
              <div class="flex justify-between gap-2"><dt class="text-ink/70">Checkout</dt><dd>{{ checkoutLabel() }}</dd></div>
              <div class="flex justify-between gap-2"><dt class="text-ink/70">A sale is called</dt><dd>{{ t.terminology['order'] }}</dd></div>
              <div class="flex justify-between gap-2"><dt class="text-ink/70">Starting theme</dt><dd>{{ themeLabel() }}</dd></div>
              <div class="flex justify-between gap-2"><dt class="text-ink/70">Multi-branch</dt><dd>{{ t.defaults['multiBranch'] ? 'Yes' : 'Single site' }}</dd></div>
            </dl>
            <div>
              <p class="mb-1 text-xs font-semibold text-ink/70">Suggested modules</p>
              <ul class="flex flex-wrap gap-1.5">
                @for (m of modules(); track m) { <li class="app-badge app-badge-primary">{{ m }}</li> }
              </ul>
            </div>
            @if (sampleCategories().length) {
              <div>
                <p class="mb-1 text-xs font-semibold text-ink/70">Sample categories</p>
                <p class="text-sm">{{ sampleCategories().join(', ') }}</p>
              </div>
            }
          } @else {
            <p class="text-sm text-ink/80">Pick your business type and we will set up sensible defaults: terminology, modules, theme and dashboard.</p>
          }
        </aside>
      </div>
    </main>
  `
})
export class RegisterComponent {
  private readonly registration = inject(RegistrationService);
  private readonly auth = inject(AuthService);
  private readonly branding = inject(BrandingApiService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly publicTheme = inject(PublicThemeService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly route = inject(ActivatedRoute);
  private readonly pricingApi = inject(PricingApi);

  protected readonly steps = STEPS;
  protected readonly countryOptions: SelectOption[] = COUNTRIES.map((c) => ({ value: c.code, label: c.name }));
  protected readonly currencyOptions: SelectOption[] = CURRENCIES.map((c) => ({ value: c.code, label: `${c.code} - ${c.name}` }));
  protected readonly zoneOptions: SelectOption[] = timeZones().map((z) => ({ value: z, label: z.replace(/_/g, ' ') }));
  protected readonly walletCurrencies = WALLET_CURRENCIES;

  protected readonly types = signal<EnterpriseTypeDto[]>([]);
  protected readonly loadError = signal<string | null>(null);
  protected readonly d = signal<Draft>(this.restoreDraft());
  protected readonly step = computed(() => this.d().step);
  protected readonly stepIndex = computed(() => STEPS.findIndex((s) => s.key === this.d().step));

  /**
   * The plan the pricing page handed over in the link (`?plan=pro&interval=yearly...`), read defensively, and what the person makes of it here. The server checks it again and
   * works out every price: this page only previews. The currency of the preview follows the country on the form (naira for Nigeria, dollars elsewhere), as the server's does.
   */
  protected readonly planSel = signal<PlanSelectionDto | null>(parseSelectionQuery((name) => this.route.snapshot.queryParamMap.get(name)));
  protected readonly planOpen = signal(false);
  protected readonly planCatalog = signal<PricingCatalogDto | null>(null);
  protected readonly planLoadError = signal<string | null>(null);
  protected readonly planNote = signal<string | null>(null);
  protected readonly planNoteContact = signal(false);
  protected readonly summaryQuote = signal<QuoteDto | null>(null);
  private readonly planAttempt = signal(0);
  protected readonly pricingCurrency = computed<PricingCurrency>(() => (this.d().countryCode === 'NG' ? 'NGN' : 'USD'));
  protected readonly planQuoteFn = computed(() => {
    const currency = this.pricingCurrency();
    return (s: PlanSelectionDto) => this.pricingApi.publicQuote(s, currency);
  });
  protected readonly planSummary = computed(() => {
    const sel = this.planSel();
    const c = this.planCatalog();
    if (!sel) return '';
    const q = this.summaryQuote();
    const what = describeSelection(sel, c);
    return q ? `${what}: ${formatMinor(q.periodMinor, q.currencyCode)} a ${q.interval === 'Yearly' ? 'year' : 'month'}` : what;
  });
  /** A refusal the server gave about the plan, shown beside the plan and not only as a count of problems at the top. */
  protected readonly planError = computed(() => {
    const key = Object.keys(this.errors()).find((k) => k.toLowerCase().startsWith('selection'));
    return key ? this.errors()[key] ?? null : null;
  });

  protected readonly password = signal('');
  protected readonly confirm = signal('');
  protected readonly showPassword = signal(false);
  protected readonly accepted = signal(false);
  protected readonly submitting = signal(false);
  protected readonly formError = signal<string | null>(null);
  /** Errors the server sent back; they replace the local ones and clear on the next edit. */
  protected readonly errors = signal<Record<string, string>>({});
  /** Fields the person has been in. A local error only appears under a field after that, so an untouched form is not red. */
  private readonly touched = signal<ReadonlySet<string>>(new Set());

  protected readonly logoFile = signal<File | null>(null);
  protected readonly logoPreview = signal<string | null>(null);
  protected readonly logoNote = signal<string | null>(null);
  protected readonly slugState = signal<SlugState>({ slug: '', status: 'idle' });
  /** The state for the slug currently in the box: while the answer is for older text, a valid slug counts as still being checked. */
  protected readonly slugStatus = computed<SlugStatus>(() => {
    const slug = this.d().slug;
    if (this.slugState().slug !== slug) return isCheckableSlug(slug) ? 'checking' : 'idle';
    return this.slugState().status;
  });

  protected readonly typeOptions = computed<SelectOption<EnterpriseTypeCode>[]>(() =>
    this.types().map((t) => ({ value: t.code, label: t.name, description: t.description, group: t.category === 'Group' ? 'Groups' : t.category })));
  protected readonly selectedType = computed(() => this.types().find((t) => t.code === this.d().type) ?? null);
  protected readonly initials = computed(() => computeInitials(this.d().companyName));
  /** Types a business can add on top of its main one. "Other" is free text, so it only ever stands alone. */
  protected readonly extraTypeChoices = computed(() => this.types().filter((t) => t.code !== this.d().type && t.code !== 'Other'));
  /** A bar-type business (as its main type or an additional one) is asked about the bar man method. UX only: the server decides the same way. */
  protected readonly barBusiness = computed(() => {
    const d = this.d();
    return [d.type, ...d.additionalTypes].some((t) => t !== null && BAR_MAN_METHOD_TYPES.includes(t));
  });
  protected readonly modules = computed(() => {
    const picked = new Set<string>([this.d().type ?? '', ...this.d().additionalTypes]);
    const all = this.types().filter((t) => picked.has(t.code)).flatMap((t) => t.suggestedModules);
    return [...new Set(all)].map((m) => MODULE_LABELS[m as FeatureCode] ?? m);
  });
  protected readonly sampleCategories = computed(() => (this.selectedType()?.defaults['sampleCategories'] as string[] | undefined) ?? []);
  protected readonly checkoutLabel = computed(() => CHECKOUT_STYLE_LABELS[String(this.selectedType()?.defaults['checkoutStyle'])] ?? 'Standard');
  protected readonly themeLabel = computed(() => (this.selectedType()?.defaultThemePreset ?? 'custom').replace(/-/g, ' '));

  protected readonly passwordRules = computed(() => {
    const p = this.password();
    return [
      { label: 'at least 10 characters', ok: p.length >= 10 },
      { label: 'an uppercase letter', ok: /[A-Z]/.test(p) },
      { label: 'a lowercase letter', ok: /[a-z]/.test(p) },
      { label: 'a number', ok: /\d/.test(p) }
    ];
  });

  /** Everything wrong on the current step, whether or not the person has reached that field yet. */
  protected readonly problems = computed<Problem[]>(() => {
    const d = this.d();
    const out: Problem[] = [];
    const add = (field: string, label: string, message: string | null): void => { if (message) out.push({ field, label, message }); };

    switch (d.step) {
      case 'type':
        if (!d.type) add('enterpriseType', 'Business type', 'Choose your business type.');
        else if (d.type === 'Other' && d.customType.trim().length < 2) add('customEnterpriseType', 'Description of your business', 'Describe your business in a few words (at least 2 characters).');
        if (this.barBusiness() && d.useBarManMethod === null) add('useBarManMethod', 'Your answer about the bar man method', 'Choose Yes or No.');
        break;
      case 'company':
        if (d.companyName.trim().length < 2) add('companyName', 'Company name', 'Enter your company or trading name (at least 2 characters).');
        add('slug', 'ZestPoint address', slugProblem(d.slug));
        add('businessEmail', 'Business email', emailProblem(d.businessEmail, 'Enter the business email.'));
        add('businessPhone', 'Business phone', phoneProblem(d.businessPhone));
        if (!d.countryCode) add('countryCode', 'Country', 'Choose a country.');
        if (!d.currencyCode) add('currencyCode', 'Default currency', 'Choose a default currency.');
        if (!d.timeZoneId) add('timeZoneId', 'Time zone', 'Choose a time zone.');
        if (d.primaryLocation.trim().length < 2) add('primaryLocation', 'Operating location', 'Enter where the business operates (street, area, city).');
        break;
      case 'admin': {
        const password = this.password();
        if (d.adminFullName.trim().length < 2) add('adminFullName', 'Your full name', 'Enter your full name (at least 2 characters).');
        add('adminEmail', 'Your email', emailProblem(d.adminEmail, 'Enter your email address.'));
        if (!password) add('adminPassword', 'Password', 'Enter a password.');
        else if (!this.passwordRules().every((r) => r.ok)) add('adminPassword', 'Password', 'Your password does not meet all the requirements below.');
        if (!this.confirm()) add('adminConfirm', 'Password confirmation', 'Re-enter your password to confirm it.');
        else if (this.confirm() !== password) add('adminConfirm', 'Password confirmation', 'Passwords do not match.');
        if (!this.accepted()) add('acceptTerms', 'Agreement to the terms', 'Accept the Terms of Service and Privacy Policy to continue.');
        break;
      }
    }
    return out;
  });

  /** What each field displays: the server's message if there is one, otherwise the local problem once the field was touched. */
  protected readonly shown = computed<Record<string, string>>(() => {
    const touched = this.touched();
    const local: Record<string, string> = {};
    for (const p of this.problems()) if (touched.has(p.field)) local[p.field] = p.message;
    return { ...local, ...this.errors() };
  });

  /** The "Still needed" list beside the button. A taken address has its own message under the field, so it is only named here. */
  protected readonly blockers = computed<string[]>(() => {
    const list = this.problems().map((p) => p.label);
    if (this.step() === 'company' && this.slugStatus() === 'taken') list.push('An available ZestPoint address');
    return list;
  });

  protected readonly waitingFor = computed<string | null>(() => (this.step() === 'company' && this.slugStatus() === 'checking' ? 'the address availability check' : null));

  constructor() {
    // No venue theme exists yet, so this page follows the visitor's light/dark choice; the tenant theme takes over after sign-up.
    this.publicTheme.attach(true);
    this.destroyRef.onDestroy(() => this.publicTheme.detach());

    // The prerender at build time has no server to ask (and must not show an error): only the browser loads the business types.
    if (this.isBrowser) this.loadTypes();

    // Save progress locally (never the password) so a refresh or a later visit resumes here.
    toObservable(this.d).pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef)).subscribe((draft) => this.persistDraft(draft));

    // Live subdomain availability.
    // A failed check is shown as 'unknown' and does not block: the server checks the address again on registration.
    toObservable(computed(() => this.d().slug)).pipe(
      debounceTime(400), distinctUntilChanged(),
      tap((slug) => this.slugState.set({ slug, status: isCheckableSlug(slug) ? 'checking' : 'idle' })),
      filter(isCheckableSlug),
      switchMap((slug) => this.registration.checkSlug(slug).pipe(
        map((r): SlugState => (r.available ? { slug, status: 'available' } : { slug, status: 'taken', reason: r.reason, suggestion: r.suggestion })),
        catchError(() => of<SlugState>({ slug, status: 'unknown' }))
      )),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((state) => this.slugState.set(state));

    this.destroyRef.onDestroy(() => this.revokeLogo());

    // The plan on offer, in the currency of the country on the form: asked for in the browser only (the prerender has no server), again when the country moves between
    // Nigeria and anywhere else. A plan the catalogue does not sell is dropped with a plain note, so the person is never signed up for something that cannot be priced.
    // It is asked for only when a plan came with the link or the person opens the plan chooser: a visitor who registers with no plan costs the public price list nothing.
    if (this.isBrowser) {
      toObservable(computed(() => ({ currency: this.pricingCurrency(), attempt: this.planAttempt(), needed: this.planSel() !== null || this.planOpen() }))).pipe(
        filter((x) => x.needed),
        distinctUntilChanged((x, y) => x.currency === y.currency && x.attempt === y.attempt),
        switchMap(({ currency }) => {
          this.planLoadError.set(null);
          return this.pricingApi.catalog(currency).pipe(catchError((e: unknown) => { this.planLoadError.set(toApiError(e).message); return of(null); }));
        }),
        takeUntilDestroyed(this.destroyRef)
      ).subscribe((catalog) => {
        this.planCatalog.set(catalog);
        if (catalog) { this.reconcilePlan(catalog); if (this.planOpen()) this.startPlanIfNone(catalog); }
      });

      // The one-line price in the summary: the server's quote of what is picked (a moment after the last change).
      toObservable(computed(() => ({ sel: this.planSel(), currency: this.pricingCurrency(), ready: this.planCatalog() !== null }))).pipe(
        debounceTime(200),
        switchMap(({ sel, currency, ready }) => (sel && ready ? this.pricingApi.publicQuote(sel, currency).pipe(catchError(() => of(null))) : of(null))),
        takeUntilDestroyed(this.destroyRef)
      ).subscribe((quote) => this.summaryQuote.set(quote));
    }
  }

  // ---- The plan --------------------------------------------------------------------------------

  private reconcilePlan(catalog: PricingCatalogDto): void {
    const sel = this.planSel();
    if (!sel) return;
    if (!isSellablePlan(catalog, sel.planCode)) {
      const quoteOnly = catalog.plans.some((p) => p.code === sel.planCode && p.quoteOnly);
      this.planSel.set(null);
      this.planNote.set(quoteOnly ? 'That plan is priced with you, so it cannot be picked here. Choose another plan, or start the free trial and talk to us.' : 'That plan is not on offer. Choose another, or start the free trial and choose later.');
      this.planNoteContact.set(quoteOnly);
      return;
    }
    const tidy = tidySelection(sel, catalog);
    if (JSON.stringify(tidy) !== JSON.stringify(sel)) this.planSel.set(tidy);
  }

  protected togglePlan(): void {
    if (this.planOpen()) { this.planOpen.set(false); return; }
    this.planNote.set(null);
    this.planNoteContact.set(false);
    const c = this.planCatalog();
    if (c) this.startPlanIfNone(c);
    this.planOpen.set(true);
  }

  /** Choosing with nothing picked yet starts from the cheapest ready-made plan, which the person can change in the builder. */
  private startPlanIfNone(catalog: PricingCatalogDto): void {
    if (this.planSel()) return;
    const first = tierList(catalog).find((p) => !p.quoteOnly);
    if (first) this.planSel.set(newSelection(first.code));
  }

  protected clearPlan(): void {
    this.planSel.set(null);
    this.planOpen.set(false);
    this.summaryQuote.set(null);
  }

  protected retryPlans(): void { this.planAttempt.update((n) => n + 1); }

  protected loadTypes(): void {
    this.loadError.set(null);
    this.registration.enterpriseTypes().subscribe({
      next: (list) => this.types.set(list),
      error: (e: unknown) => this.loadError.set(toApiError(e).message)
    });
  }

  // ---- Editing -------------------------------------------------------------------------------

  protected touch(field: string): void {
    if (!this.touched().has(field)) this.touched.update((cur) => new Set(cur).add(field));
  }

  protected patch(change: Partial<Draft>): void {
    this.d.update((cur) => ({ ...cur, ...change }));
    this.errors.set({});
    this.formError.set(null);
  }

  protected pickType(code: EnterpriseTypeCode): void {
    this.patch({ type: code, additionalTypes: this.d().additionalTypes.filter((t) => t !== code) });
  }

  protected toggleType(code: EnterpriseTypeCode): void {
    const cur = this.d().additionalTypes;
    this.patch({ additionalTypes: cur.includes(code) ? cur.filter((t) => t !== code) : [...cur, code] });
  }

  protected answerBarMan(use: boolean): void {
    this.patch({ useBarManMethod: use });
    this.touch('useBarManMethod');
  }

  protected toggleWallet(code: string): void {
    const cur = this.d().walletCurrencies;
    this.patch({ walletCurrencies: cur.includes(code) ? cur.filter((c) => c !== code) : [...cur, code] });
  }

  protected pickCountry(code: string): void {
    const c = COUNTRIES.find((x) => x.code === code);
    this.patch(c ? { countryCode: code, currencyCode: c.currency, timeZoneId: c.timeZone } : { countryCode: code });
  }

  protected onName(name: string): void {
    const cur = this.d();
    const auto = !cur.slugTouched;
    this.patch({ companyName: name, ...(auto ? { slug: slugify(name) } : {}) });
  }

  protected onSlug(value: string): void {
    this.patch({ slug: value.toLowerCase().replace(/[^a-z0-9-]/g, '-'), slugTouched: true });
  }

  protected useSlug(slug: string): void {
    this.patch({ slug, slugTouched: true });
  }

  protected onLogo(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    this.logoNote.set(null);
    if (!file) return;

    const limit = file.type === 'image/svg+xml' ? 262_144 : 1_048_576;
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'].includes(file.type)) return void this.logoNote.set('Use a PNG, JPEG, WebP or SVG image.');
    if (file.size > limit) return void this.logoNote.set(`That file is too large (max ${Math.round(limit / 1024)} KB).`);

    this.revokeLogo();
    this.logoFile.set(file);
    this.logoPreview.set(URL.createObjectURL(file));
  }

  protected clearLogo(): void {
    this.revokeLogo();
    this.logoFile.set(null);
    this.logoPreview.set(null);
  }

  // ---- Navigation ----------------------------------------------------------------------------

  protected canAdvance(): boolean {
    if (this.problems().length > 0) return false;
    return this.step() !== 'company' || (this.slugStatus() !== 'taken' && this.slugStatus() !== 'checking');
  }

  protected canSubmit(): boolean {
    return this.step() === 'admin' && this.problems().length === 0;
  }

  protected next(): void {
    if (!this.canAdvance()) return;
    const i = this.stepIndex();
    this.patch({ step: STEPS[Math.min(STEPS.length - 1, i + 1)]!.key });
  }

  protected back(): void {
    this.patch({ step: STEPS[Math.max(0, this.stepIndex() - 1)]!.key });
  }

  // ---- Submit --------------------------------------------------------------------------------

  protected submit(): void {
    if (this.submitting() || !this.canSubmit()) return;
    const d = this.d();
    const request: RegisterCompanyRequest = {
      companyName: d.companyName.trim(), slug: d.slug || null, enterpriseType: d.type!,
      additionalEnterpriseTypes: d.additionalTypes.filter((t) => t !== d.type),
      // Only a bar-type business is asked; an answer left over from an earlier choice of type is not sent.
      useBarManMethod: this.barBusiness() ? d.useBarManMethod : null,
      customEnterpriseType: d.type === 'Other' ? d.customType.trim() : null,
      businessEmail: d.businessEmail.trim(), businessPhone: d.businessPhone.trim(), countryCode: d.countryCode,
      currencyCode: d.currencyCode, walletCurrencies: d.walletCurrencies.filter((c) => c !== d.currencyCode), timeZoneId: d.timeZoneId, primaryLocation: d.primaryLocation.trim(),
      adminFullName: d.adminFullName.trim(), adminEmail: d.adminEmail.trim(), adminPassword: this.password(),
      // What was picked, never a price: the server prices it, and starts the trial on it. Nothing picked: the server's own trial plan.
      selection: this.planSel()
    };

    this.submitting.set(true);
    this.formError.set(null);
    this.errors.set({});

    this.registration.register(request).subscribe({
      next: (result) => {
        this.auth.adopt(result.session);
        this.clearDraft();
        this.password.set('');
        this.confirm.set('');
        this.uploadLogoThenContinue();
      },
      error: (e: unknown) => {
        this.submitting.set(false);
        this.showErrors(toApiError(e));
      }
    });
  }

  private uploadLogoThenContinue(): void {
    const file = this.logoFile();
    const go = () => void this.router.navigate(['/onboarding']);
    if (!file) return go();

    // The logo goes into the new company's DRAFT theme; the branding wizard picks it up. A failure here never blocks sign-up.
    this.branding.upload('logo', file).subscribe({ next: go, error: go });
  }

  private showErrors(err: ApiError): void {
    const map: Record<string, string> = {};
    for (const [field, messages] of Object.entries(err.fieldErrors)) map[field] = messages[0] ?? err.message;
    this.errors.set(map);
    this.formError.set(Object.keys(map).length ? 'Please fix the highlighted fields.' : err.message);

    const typeFields = ['enterpriseType', 'customEnterpriseType', 'additionalEnterpriseTypes', 'useBarManMethod'];
    const companyFields = ['companyName', 'slug', 'businessEmail', 'businessPhone', 'countryCode', 'currencyCode', 'walletCurrencies', 'timeZoneId', 'primaryLocation'];
    const fields = Object.keys(map);
    if (fields.some((f) => typeFields.includes(f))) this.d.update((c) => ({ ...c, step: 'type' }));
    else if (fields.some((f) => companyFields.includes(f))) this.d.update((c) => ({ ...c, step: 'company' }));
  }

  // ---- Local progress ------------------------------------------------------------------------

  private restoreDraft(): Draft {
    const tz = browserTimeZone();
    const fresh: Draft = {
      type: null, additionalTypes: [], useBarManMethod: null, customType: '', companyName: '', slug: '', slugTouched: false, businessEmail: '', businessPhone: '',
      countryCode: 'NG', currencyCode: 'NGN', walletCurrencies: [], timeZoneId: COUNTRIES.some((c) => c.timeZone === tz) ? tz : 'Africa/Lagos',
      primaryLocation: '', adminFullName: '', adminEmail: '', step: 'type'
    };
    try {
      const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as Partial<Draft> | null;
      return saved && typeof saved === 'object' ? { ...fresh, ...saved } : fresh;
    } catch {
      return fresh;
    }
  }

  private persistDraft(draft: Draft): void {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch { /* storage unavailable: progress just is not remembered */ }
  }

  private clearDraft(): void {
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
  }

  private revokeLogo(): void {
    const url = this.logoPreview();
    if (url?.startsWith('blob:')) URL.revokeObjectURL(url);
  }
}

function slugify(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50);
}

