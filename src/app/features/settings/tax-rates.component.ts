import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { FEATURES } from '../../core/models/rbac.model';
import { BranchDto } from '../../core/models/staff.model';
import { TaxRateBranchDto, TaxRateDto, TaxRateVersionDto } from '../../core/models/tax.model';
import { TenantTimePipe } from '../../core/pipes/tenant-time.pipe';
import { toApiError } from '../../core/services/api.util';
import { AuthService } from '../../core/services/auth.service';
import { LedgerAccountDto, LedgerApi } from '../../core/services/ledger.services';
import { BranchesApiService } from '../../core/services/staff.services';
import { TaxRatesApi } from '../../core/services/tax-rates.service';
import { parsePercent, percentText } from '../../core/tax-rates';
import { utcToZoned, zonedToUtc } from '../../core/time-zone';
import { ConfirmService, DialogComponent, ToastService } from '../../shared/ui/feedback';
import { SearchSelectComponent, SelectOption } from '../../shared/ui/search-select.component';
import { StatusBadgeComponent } from '../../shared/ui/ui-kit.components';

type When = 'now' | 'date';
const PERCENT_PROBLEM = 'Type a percentage from 0 to 100, with at most four decimals.';
const FROM_PROBLEM = 'Choose the date and time it starts.';

interface AddForm { name: string; percent: string; accountId: string }
interface EditForm { rate: TaxRateDto; name: string; isActive: boolean; accountId: string }
interface ChangeForm { rate: TaxRateDto; percent: string; when: When; from: string }
interface BranchForm { rate: TaxRateDto; branchId: string; mode: 'own' | 'follow'; percent: string; when: When; from: string }

/**
 * Tax rates (owner's decisions, 2026-11-24): the company's list of rates, each with a percentage that changes from a date and keeps its history, and a branch that may charge its own
 * percentage for a rate. The Exempt rate and the default rate are protected. The server decides every rule and its sentences (a name that is taken or looks like another, a start in the past, a rate
 * still in use) are shown as they come. Nothing here says what a bill does with a rate: the order engine reads it, and this screen only keeps the list.
 */
@Component({
    selector: 'zp-tax-rates',
    imports: [FormsModule, RouterLink, DialogComponent, SearchSelectComponent, StatusBadgeComponent, TenantTimePipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <div class="flex flex-col gap-4" data-testid="tax-rates">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 class="text-2xl font-bold">Tax rates</h1>
          <p class="mt-1 max-w-3xl text-sm text-ink/80">The rates you charge. A rate is a name and a percentage. To change a percentage you add a new one from a date, and the old one stays in the history. Each item takes one of these rates on its stock card, and a branch can have its own percentage for a rate. The rate that items without one of their own follow is chosen in <a routerLink="/app/settings/operations" class="font-semibold underline underline-offset-2 hover:no-underline" data-testid="rates-settings-link">Settings</a>.</p>
        </div>
        <button type="button" class="btn-primary" data-testid="rate-add" [disabled]="readOnly() || loading()" (click)="openAdd()">Add a rate</button>
      </div>

      @if (error()) {
        <div class="sys-alert sys-alert-danger flex flex-wrap items-center justify-between gap-2" role="alert" data-testid="rates-error"><span>{{ error() }}</span>
          <button type="button" class="btn-outline" data-testid="rates-retry" (click)="load()">Try again</button></div>
      }
      @if (actionError()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="rates-action-error">{{ actionError() }}</p> }
      @if (notice()) { <p class="sys-alert sys-alert-success" role="status" data-testid="rates-notice">{{ notice() }}</p> }
      @if (readOnly()) { <p class="sys-alert sys-alert-info" role="status" data-testid="rates-readonly">Your subscription is read-only: rates can be seen but not changed.</p> }

      <section class="app-card overflow-hidden p-0" aria-label="Tax rates">
        <div class="overflow-x-auto">
          <table class="app-table min-w-[44rem]" data-testid="rates-table">
            <caption class="sr-only">Tax rates</caption>
            <thead><tr><th>Rate</th><th class="text-right">Now</th><th>Next change</th><th class="text-right">Items</th><th>Branches with their own</th><th><span class="sr-only">Actions</span></th></tr></thead>
            <tbody>
              @for (r of rates(); track r.id) {
                <tr [attr.data-testid]="'rate-row-' + r.name">
                  <td>
                    <span class="font-semibold">{{ r.name }}</span>
                    @if (r.isDefault) { <zp-status-badge tone="primary">Default</zp-status-badge> }
                    @if (r.isExempt) { <zp-status-badge tone="primary">Always there</zp-status-badge> }
                    @if (!r.isActive) { <zp-status-badge tone="primary">Switched off</zp-status-badge> }
                    @if (r.outputAccountName) { <span class="block text-xs text-ink/80" [attr.data-testid]="'rate-account-' + r.name">Its tax is kept in {{ r.outputAccountName }}</span> }
                  </td>
                  <td class="text-right font-mono" [attr.data-testid]="'rate-now-' + r.name">{{ r.isExempt ? 'No tax' : pct(r.percent) }}</td>
                  <td [attr.data-testid]="'rate-next-' + r.name">
                    @if (r.nextFromUtc !== null && r.nextPercent !== null) { <span class="font-mono">{{ pct(r.nextPercent) }}</span> from {{ r.nextFromUtc | tenantTime }} } @else { <span class="text-ink/70">None set</span> }
                  </td>
                  <td class="text-right" [attr.data-testid]="'rate-items-' + r.name">{{ r.usedByItems }}</td>
                  <td [attr.data-testid]="'rate-branches-' + r.name">
                    @for (b of r.branches; track b.branchId) { <span class="mr-2 inline-block whitespace-nowrap">{{ b.branchName }} <span class="font-mono">{{ pct(b.percent) }}</span>@if (!b.fromBranch) { <span class="text-ink/70"> (follows the company)</span> }</span> }
                    @if (r.branches.length === 0) { <span class="text-ink/70">None</span> }
                  </td>
                  <td class="whitespace-nowrap text-right">
                    <button type="button" class="btn-ghost text-sm" [attr.data-testid]="'rate-details-' + r.name" [attr.aria-expanded]="expanded() === r.id" [attr.aria-label]="'History and branches of ' + r.name" (click)="toggle(r.id)">{{ expanded() === r.id ? 'Hide' : 'History' }}</button>
                    @if (!r.isExempt) {
                      <button type="button" class="btn-outline px-2 py-1 text-sm" [attr.data-testid]="'rate-change-' + r.name" [attr.aria-label]="'Change the percentage of ' + r.name" [disabled]="readOnly()" (click)="openChange(r)">Change percentage</button>
                      <button type="button" class="btn-ghost text-sm" [attr.data-testid]="'rate-edit-' + r.name" [attr.aria-label]="'Rename or switch off ' + r.name" [disabled]="readOnly()" (click)="openEdit(r)">Edit</button>
                    }
                    @if (!r.isExempt && !r.isDefault) {
                      <button type="button" class="btn-ghost text-sm" [attr.data-testid]="'rate-remove-' + r.name" [attr.aria-label]="'Remove ' + r.name" [disabled]="readOnly()" (click)="remove(r)">Remove</button>
                    }
                  </td>
                </tr>
                @if (expanded() === r.id) {
                  <tr [attr.data-testid]="'rate-panel-' + r.name"><td colspan="6" class="bg-ink/5">
                    @if (r.isExempt) {
                      <p class="text-sm">Exempt has no percentage: nothing is charged on an item that holds it. It is always there, and it cannot be renamed, changed, switched off or removed.</p>
                    } @else {
                      @if (r.isDefault) { <p class="mb-2 text-sm">This is the default rate: the one items with no rate of their own follow. It cannot be switched off or removed; choose another default in Settings first.</p> }
                      <h3 class="font-semibold">Percentage history</h3>
                      <p class="mb-1 text-xs text-ink/70">Every percentage this rate has had, newest first. A change set for a later date can be cancelled until it starts.</p>
                      <div class="overflow-x-auto"><table class="app-table min-w-[30rem]" [attr.data-testid]="'rate-versions-' + r.name">
                        <caption class="sr-only">Percentage history of {{ r.name }}</caption>
                        <thead><tr><th class="text-right">Percentage</th><th>Starts</th><th>Made by</th><th>Where it stands</th><th><span class="sr-only">Actions</span></th></tr></thead>
                        <tbody>
                          @for (v of r.versions; track v.id) {
                            <tr data-testid="version-row" [attr.data-state]="v.state">
                              <td class="text-right font-mono">{{ versionPercent(v) }}</td><td>{{ v.effectiveFromUtc | tenantTime }}</td><td>{{ v.createdByName || '' }}</td>
                              <td><zp-status-badge tone="primary">{{ stateWord(v) }}</zp-status-badge>@if (v.state === 'cancelled' && v.cancelledByName) { <span class="ml-1 text-xs text-ink/70">by {{ v.cancelledByName }}</span> }</td>
                              <td class="text-right">@if (v.state === 'scheduled') { <button type="button" class="btn-ghost text-sm" data-testid="version-cancel" [attr.aria-label]="'Cancel the change to ' + versionPercent(v) + ' on ' + r.name" [disabled]="readOnly()" (click)="cancelVersion(r, v)">Cancel this change</button> }</td>
                            </tr>
                          } @empty { <tr><td colspan="5" class="py-3 text-center text-ink/70">No history to show.</td></tr> }
                        </tbody>
                      </table></div>

                      <h3 class="mt-4 font-semibold">Branches with their own percentage</h3>
                      <p class="mb-1 text-xs text-ink/70">A branch can charge another percentage for this rate (another state, say). Where it has none it follows the company's. You see the branches you work at.</p>
                      @for (b of r.branches; track b.branchId) {
                        <div class="mb-2 rounded-lg border border-ink/10 bg-panel p-3" [attr.data-testid]="'branch-block-' + r.name + '-' + b.branchName">
                          <div class="flex flex-wrap items-center justify-between gap-2">
                            <p class="font-semibold">{{ b.branchName }}: <span class="font-mono">{{ pct(b.percent) }}</span> now @if (!b.fromBranch) { <span class="font-normal text-ink/70">(follows the company's percentage)</span> }
                              @if (b.nextFromUtc !== null) { <span class="font-normal text-ink/70">; {{ b.nextPercent === null ? 'follows the company again' : pct(b.nextPercent) }} from {{ b.nextFromUtc | tenantTime }}</span> }</p>
                            <span class="flex gap-1">
                              <button type="button" class="btn-outline px-2 py-1 text-sm" [attr.data-testid]="'branch-change-' + r.name + '-' + b.branchName" [attr.aria-label]="'Change the percentage of ' + r.name + ' at ' + b.branchName" [disabled]="readOnly()" (click)="openBranch(r, b.branchId, 'own')">Change</button>
                              @if (b.fromBranch) { <button type="button" class="btn-ghost text-sm" [attr.data-testid]="'branch-follow-' + r.name + '-' + b.branchName" [attr.aria-label]="'Make ' + b.branchName + ' follow the company for ' + r.name" [disabled]="readOnly()" (click)="openBranch(r, b.branchId, 'follow')">Follow the company again</button> }
                            </span>
                          </div>
                          @if (b.versions.length) {
                            <ul class="mt-2 space-y-1 text-sm">
                              @for (v of b.versions; track v.id) {
                                <li class="flex flex-wrap items-center gap-2" data-testid="branch-version-row" [attr.data-state]="v.state"><span class="font-mono">{{ versionPercent(v) }}</span> from {{ v.effectiveFromUtc | tenantTime }}
                                  <zp-status-badge tone="primary">{{ stateWord(v) }}</zp-status-badge>
                                  @if (v.state === 'scheduled') { <button type="button" class="btn-ghost text-sm" data-testid="branch-version-cancel" [attr.aria-label]="'Cancel the change at ' + b.branchName" [disabled]="readOnly()" (click)="cancelBranchVersion(r, b, v)">Cancel this change</button> }</li>
                              }
                            </ul>
                          }
                        </div>
                      } @empty { <p class="text-sm text-ink/70" [attr.data-testid]="'rate-no-branches-' + r.name">No branch has its own percentage for this rate.</p> }
                      <button type="button" class="btn-outline mt-1" [attr.data-testid]="'rate-branch-add-' + r.name" [disabled]="readOnly() || branchChoices().length === 0" (click)="openBranch(r, null, 'own')">Give a branch its own percentage</button>
                    }
                  </td></tr>
                }
              } @empty {
                <tr><td colspan="6" class="py-8 text-center text-ink/70" data-testid="rates-empty">{{ loading() ? 'Loading...' : 'No rates to show.' }}</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <!-- A new rate -->
    <zp-dialog [open]="!!addForm()" title="Add a rate" (closed)="addForm.set(null)">
      @if (addForm(); as f) {
        <form class="space-y-3" (submit)="$event.preventDefault(); saveAdd()" data-testid="add-rate-form" novalidate>
          <div><label class="app-label" for="ar-name">Name</label><input id="ar-name" class="app-input" maxlength="40" data-testid="add-rate-name" placeholder="e.g. Reduced rate" [ngModel]="f.name" [ngModelOptions]="{ standalone: true }" (ngModelChange)="addForm.set({ name: $event, percent: f.percent, accountId: f.accountId })" />
            @if (fieldError('name')) { <p class="app-error" role="alert" data-testid="add-rate-name-error">{{ fieldError('name') }}</p> }</div>
          <div><label class="app-label" for="ar-percent">Percentage (%)</label><input id="ar-percent" inputmode="decimal" class="app-input w-40" data-testid="add-rate-percent" placeholder="e.g. 7.5" [ngModel]="f.percent" [ngModelOptions]="{ standalone: true }" (ngModelChange)="addForm.set({ name: f.name, percent: $event, accountId: f.accountId })" />
            <p class="app-hint">0 to 100, at most four decimals. It starts now. A rate at 0% is yours to use where an item is zero-rated; it is not the same as Exempt.</p>
            @if (fieldError('percent')) { <p class="app-error" role="alert" data-testid="add-rate-percent-error">{{ fieldError('percent') }}</p> }</div>
          <div><label class="app-label" for="ar-account">Ledger account for this rate's tax (optional)</label>
            <zp-search-select inputId="ar-account" testId="add-rate-account" noun="account" placeholder="Search accounts" emptyLabel="Tax collected (the usual account)" [options]="accountOptions()" [value]="f.accountId" (valueChange)="addForm.set({ name: f.name, percent: f.percent, accountId: $event })" />
            <p class="app-hint" data-testid="add-rate-account-hint">{{ accountHint() }}</p>
            @if (fieldError('outputAccountId')) { <p class="app-error" role="alert" data-testid="add-rate-account-error">{{ fieldError('outputAccountId') }}</p> }</div>
          @if (dialogError()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="add-rate-error">{{ dialogError() }}</p> }
          <div class="flex justify-end gap-2"><button type="button" class="btn-ghost" (click)="addForm.set(null)">Cancel</button><button type="submit" class="btn-primary" data-testid="add-rate-save" [disabled]="busy()">{{ busy() ? 'Saving...' : 'Add the rate' }}</button></div>
        </form>
      }
    </zp-dialog>

    <!-- A new percentage from a date -->
    <zp-dialog [open]="!!changeForm()" [title]="'Change the percentage of ' + (changeForm()?.rate?.name ?? '')" (closed)="changeForm.set(null)">
      @if (changeForm(); as f) {
        <form class="space-y-3" (submit)="$event.preventDefault(); saveChange()" data-testid="change-form" novalidate>
          <p class="text-sm">{{ f.rate.name }} is <strong class="font-mono">{{ pct(f.rate.percent) }}</strong> now. The old percentage stays in the history with the date it ended.</p>
          <div><label class="app-label" for="cp-percent">New percentage (%)</label><input id="cp-percent" inputmode="decimal" class="app-input w-40" data-testid="change-percent" [ngModel]="f.percent" [ngModelOptions]="{ standalone: true }" (ngModelChange)="changeForm.set({ rate: f.rate, percent: $event, when: f.when, from: f.from })" />
            @if (fieldError('percent')) { <p class="app-error" role="alert" data-testid="change-percent-error">{{ fieldError('percent') }}</p> }</div>
          <fieldset class="space-y-2"><legend class="app-label">It starts</legend>
            <label class="flex min-h-9 items-center gap-2 text-sm"><input type="radio" name="cp-when" data-testid="change-now" [checked]="f.when === 'now'" (change)="changeForm.set({ rate: f.rate, percent: f.percent, when: 'now', from: f.from })" /> Now</label>
            <label class="flex min-h-9 items-center gap-2 text-sm"><input type="radio" name="cp-when" data-testid="change-date" [checked]="f.when === 'date'" (change)="changeForm.set({ rate: f.rate, percent: f.percent, when: 'date', from: f.from })" /> On a date and time ({{ zone() }} time)</label>
            @if (f.when === 'date') {
              <div><label class="app-label" for="cp-from">Starts at</label><input id="cp-from" type="datetime-local" class="app-input" data-testid="change-from" [attr.min]="nowLocal()" [ngModel]="f.from" [ngModelOptions]="{ standalone: true }" (ngModelChange)="changeForm.set({ rate: f.rate, percent: f.percent, when: f.when, from: $event })" />
                @if (fieldError('from') || fieldError('effectiveFromUtc')) { <p class="app-error" role="alert" data-testid="change-from-error">{{ fieldError('from') || fieldError('effectiveFromUtc') }}</p> }</div>
            }
          </fieldset>
          @if (dialogError()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="change-error">{{ dialogError() }}</p> }
          <div class="flex justify-end gap-2"><button type="button" class="btn-ghost" (click)="changeForm.set(null)">Cancel</button><button type="submit" class="btn-primary" data-testid="change-save" [disabled]="busy()">{{ busy() ? 'Saving...' : (f.when === 'now' ? 'Change it now' : 'Schedule the change') }}</button></div>
        </form>
      }
    </zp-dialog>

    <!-- Rename or switch off -->
    <zp-dialog [open]="!!editForm()" [title]="'Edit ' + (editForm()?.rate?.name ?? '')" (closed)="editForm.set(null)">
      @if (editForm(); as f) {
        <form class="space-y-3" (submit)="$event.preventDefault(); saveEdit()" data-testid="edit-rate-form" novalidate>
          <div><label class="app-label" for="er-name">Name</label><input id="er-name" class="app-input" maxlength="40" data-testid="edit-rate-name" [ngModel]="f.name" [ngModelOptions]="{ standalone: true }" (ngModelChange)="editForm.set({ rate: f.rate, name: $event, isActive: f.isActive, accountId: f.accountId })" />
            @if (fieldError('name')) { <p class="app-error" role="alert" data-testid="edit-rate-name-error">{{ fieldError('name') }}</p> }</div>
          <div><label class="app-label" for="er-account">Ledger account for this rate's tax</label>
            <zp-search-select inputId="er-account" testId="edit-rate-account" noun="account" placeholder="Search accounts" emptyLabel="Tax collected (the usual account)" [options]="accountOptionsFor(f.rate)" [value]="f.accountId" (valueChange)="editForm.set({ rate: f.rate, name: f.name, isActive: f.isActive, accountId: $event })" />
            <p class="app-hint" data-testid="edit-rate-account-hint">{{ accountHint() }}</p>
            @if (fieldError('outputAccountId')) { <p class="app-error" role="alert" data-testid="edit-rate-account-error">{{ fieldError('outputAccountId') }}</p> }</div>
          <label class="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" data-testid="edit-rate-active" [checked]="f.isActive" [disabled]="f.rate.isDefault" (change)="editForm.set({ rate: f.rate, name: f.name, isActive: !f.isActive, accountId: f.accountId })" /> Offered for items (untick to switch it off; items and bills that hold it keep it)</label>
          @if (f.rate.isDefault) { <p class="app-hint">This is the default rate, so it cannot be switched off. Choose another default in Settings first.</p> }
          @if (fieldError('isActive')) { <p class="app-error" role="alert">{{ fieldError('isActive') }}</p> }
          @if (dialogError()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="edit-rate-error">{{ dialogError() }}</p> }
          <div class="flex justify-end gap-2"><button type="button" class="btn-ghost" (click)="editForm.set(null)">Cancel</button><button type="submit" class="btn-primary" data-testid="edit-rate-save" [disabled]="busy()">{{ busy() ? 'Saving...' : 'Save' }}</button></div>
        </form>
      }
    </zp-dialog>

    <!-- A branch's own percentage -->
    <zp-dialog [open]="!!branchForm()" [title]="'A branch\\'s percentage for ' + (branchForm()?.rate?.name ?? '')" (closed)="branchForm.set(null)">
      @if (branchForm(); as f) {
        <form class="space-y-3" (submit)="$event.preventDefault(); saveBranch()" data-testid="branch-form" novalidate>
          <div><label class="app-label" for="bf-branch">Branch</label>
            <select id="bf-branch" class="app-input" data-testid="branch-pick" [ngModel]="f.branchId" [ngModelOptions]="{ standalone: true }" (ngModelChange)="branchForm.set({ rate: f.rate, branchId: $event, mode: f.mode, percent: f.percent, when: f.when, from: f.from })">
              <option value="">Choose a branch...</option>
              @for (b of branchChoices(); track b.id) { <option [value]="b.id">{{ b.name }}</option> }
            </select>
            @if (fieldError('branchId')) { <p class="app-error" role="alert">{{ fieldError('branchId') }}</p> }</div>
          <fieldset class="space-y-2"><legend class="app-label">What it charges</legend>
            <label class="flex min-h-9 items-center gap-2 text-sm"><input type="radio" name="bf-mode" data-testid="branch-own" [checked]="f.mode === 'own'" (change)="branchForm.set({ rate: f.rate, branchId: f.branchId, mode: 'own', percent: f.percent, when: f.when, from: f.from })" /> Its own percentage</label>
            @if (f.mode === 'own') {
              <div class="ml-6"><label class="app-label" for="bf-percent">Percentage (%)</label><input id="bf-percent" inputmode="decimal" class="app-input w-40" data-testid="branch-percent" [ngModel]="f.percent" [ngModelOptions]="{ standalone: true }" (ngModelChange)="branchForm.set({ rate: f.rate, branchId: f.branchId, mode: f.mode, percent: $event, when: f.when, from: f.from })" />
                @if (fieldError('percent')) { <p class="app-error" role="alert" data-testid="branch-percent-error">{{ fieldError('percent') }}</p> }</div>
            }
            <label class="flex min-h-9 items-center gap-2 text-sm"><input type="radio" name="bf-mode" data-testid="branch-follow" [checked]="f.mode === 'follow'" (change)="branchForm.set({ rate: f.rate, branchId: f.branchId, mode: 'follow', percent: f.percent, when: f.when, from: f.from })" /> The company's percentage again (ends the branch's own)</label>
          </fieldset>
          <fieldset class="space-y-2"><legend class="app-label">It starts</legend>
            <label class="flex min-h-9 items-center gap-2 text-sm"><input type="radio" name="bf-when" data-testid="branch-now" [checked]="f.when === 'now'" (change)="branchForm.set({ rate: f.rate, branchId: f.branchId, mode: f.mode, percent: f.percent, when: 'now', from: f.from })" /> Now</label>
            <label class="flex min-h-9 items-center gap-2 text-sm"><input type="radio" name="bf-when" data-testid="branch-date" [checked]="f.when === 'date'" (change)="branchForm.set({ rate: f.rate, branchId: f.branchId, mode: f.mode, percent: f.percent, when: 'date', from: f.from })" /> On a date and time ({{ zone() }} time)</label>
            @if (f.when === 'date') {
              <div><label class="app-label" for="bf-from">Starts at</label><input id="bf-from" type="datetime-local" class="app-input" data-testid="branch-from" [attr.min]="nowLocal()" [ngModel]="f.from" [ngModelOptions]="{ standalone: true }" (ngModelChange)="branchForm.set({ rate: f.rate, branchId: f.branchId, mode: f.mode, percent: f.percent, when: f.when, from: $event })" />
                @if (fieldError('from') || fieldError('effectiveFromUtc')) { <p class="app-error" role="alert" data-testid="branch-from-error">{{ fieldError('from') || fieldError('effectiveFromUtc') }}</p> }</div>
            }
          </fieldset>
          @if (dialogError()) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="branch-error">{{ dialogError() }}</p> }
          <div class="flex justify-end gap-2"><button type="button" class="btn-ghost" (click)="branchForm.set(null)">Cancel</button><button type="submit" class="btn-primary" data-testid="branch-save" [disabled]="busy()">{{ busy() ? 'Saving...' : 'Save' }}</button></div>
        </form>
      }
    </zp-dialog>
  `
})
export class TaxRatesComponent implements OnInit {
  private readonly api = inject(TaxRatesApi);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly branchApi = inject(BranchesApiService);
  private readonly ledger = inject(LedgerApi);

  protected readonly rates = signal<readonly TaxRateDto[]>([]);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly expanded = signal<string | null>(null);

  protected readonly addForm = signal<AddForm | null>(null);
  protected readonly changeForm = signal<ChangeForm | null>(null);
  protected readonly editForm = signal<EditForm | null>(null);
  protected readonly branchForm = signal<BranchForm | null>(null);
  protected readonly dialogError = signal<string | null>(null);
  protected readonly fieldErrors = signal<Readonly<Record<string, readonly string[]>>>({});

  protected readonly readOnly = computed(() => this.auth.accessModeFor(FEATURES.CORE_POS) === 'readonly');
  protected readonly zone = computed(() => this.auth.tenant()?.timeZoneId || 'UTC');
  /** The branches a rate can be given its own percentage at: the active ones the server lists (it lists only the branches the person works at). Read when the screen opens, so a branch made a minute ago is there. */
  private readonly branchList = signal<readonly BranchDto[]>([]);
  protected readonly branchChoices = computed(() => this.branchList().filter((b) => b.isActive));
  /**
   * The ledger accounts a rate's tax can be kept in: the active liability accounts that ZestPoint does not keep itself (the server refuses the others with its own sentence, which is shown). Null while
   * they are being read and when they cannot be (the person may not see the ledger, or the company has no ledger): the rate then keeps the account it has.
   */
  private readonly accounts = signal<readonly LedgerAccountDto[] | null>(null);
  protected readonly accountOptions = computed<readonly SelectOption[]>(() =>
    (this.accounts() ?? []).filter((a) => a.isActive && a.type === 'Liability' && !a.isSystem).map((a) => ({ value: a.id, label: `${a.code} ${a.name}` })));
  protected readonly accountHint = computed(() => (this.accounts() === null
    ? 'The accounts could not be read here (you may not see the ledger), so the account cannot be changed. A rate keeps the one it has.'
    : 'Where the tax of this rate is kept in the ledger, and what the Pay tax entry settles for it. Leave it as Tax collected unless your accountant keeps this tax in an account of its own.'));
  /** The choices for one rate: the accounts above, and the rate's own account when it is not among them (switched off since, or the list could not be read). */
  protected accountOptionsFor(rate: TaxRateDto): readonly SelectOption[] {
    const list = this.accountOptions();
    return rate.outputAccountId && !list.some((o) => o.value === rate.outputAccountId) ? [{ value: rate.outputAccountId, label: rate.outputAccountName ?? 'The account it has now' }, ...list] : list;
  }
  /** Now on the company's clock, the earliest start the date box offers (the server also refuses a start in the past). */
  protected nowLocal(): string { return utcToZoned(new Date().toISOString(), this.zone()); }

  protected readonly pct = (n: number | null): string => (n === null ? '' : percentText(n));

  ngOnInit(): void {
    void this.load();
    void firstValueFrom(this.branchApi.list()).then((b) => this.branchList.set(b)).catch(() => undefined);   // without the list a branch cannot be chosen; the rest of the screen works
    void firstValueFrom(this.ledger.accounts()).then((a) => this.accounts.set(a)).catch(() => undefined);    // without the list the account cannot be chosen; the rest of the screen works
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try { this.rates.set(await firstValueFrom(this.api.list())); }
    catch (err) { this.error.set(toApiError(err).message); }
    finally { this.loading.set(false); }
  }

  protected toggle(id: string): void { this.expanded.update((cur) => (cur === id ? null : id)); }

  protected versionPercent(v: TaxRateVersionDto): string { return v.percent === null ? 'Follows the company' : percentText(v.percent); }
  protected stateWord(v: TaxRateVersionDto): string { return ({ current: 'In force now', scheduled: 'Scheduled', past: 'Replaced', cancelled: 'Cancelled' } as const)[v.state]; }
  protected fieldError(name: string): string | null {
    const errors = this.fieldErrors();
    const key = Object.keys(errors).find((k) => k.toLowerCase() === name.toLowerCase());
    return key ? errors[key]?.[0] ?? null : null;
  }

  // ---- Dialogs -------------------------------------------------------------------------------------------

  private clearProblems(): void { this.dialogError.set(null); this.fieldErrors.set({}); }

  protected openAdd(): void { this.clearProblems(); this.addForm.set({ name: '', percent: '', accountId: '' }); }
  protected openChange(rate: TaxRateDto): void { this.clearProblems(); this.changeForm.set({ rate, percent: '', when: 'now', from: '' }); }
  protected openEdit(rate: TaxRateDto): void { this.clearProblems(); this.editForm.set({ rate, name: rate.name, isActive: rate.isActive, accountId: rate.outputAccountId ?? '' }); }

  protected openBranch(rate: TaxRateDto, branchId: string | null, mode: 'own' | 'follow'): void {
    this.clearProblems();
    this.branchForm.set({ rate, branchId: branchId ?? '', mode, percent: '', when: 'now', from: '' });
  }

  /** Runs one save: busy while it goes, the server's own sentence (and its field messages) when it refuses, the dialog closed and the list read again when it works. */
  private async submit(work: () => Promise<unknown>, close: () => void, done: string): Promise<void> {
    this.busy.set(true);
    this.clearProblems();
    try {
      await work();
      close();
      this.actionError.set(null);
      this.notice.set(done);
      this.toast.success(done);
      await this.load();
    } catch (err) {
      const e = toApiError(err);
      this.fieldErrors.set(e.fieldErrors);
      // A sentence that belongs to a box on show is drawn beside that box; any other (a field the open form does not draw, such as the percentage when the branch is to follow the company) goes in the box at the bottom.
      const shown = this.visibleFields();
      this.dialogError.set(Object.keys(e.fieldErrors).some((k) => shown.includes(k.toLowerCase())) ? null : e.message);
    } finally { this.busy.set(false); }
  }

  /** The fields (lower case) whose messages the form on show draws beside their boxes. */
  private visibleFields(): readonly string[] {
    if (this.addForm()) return ['name', 'percent', 'outputaccountid'];
    const c = this.changeForm();
    if (c) return ['percent', ...(c.when === 'date' ? ['from', 'effectivefromutc'] : [])];
    if (this.editForm()) return ['name', 'isactive', 'outputaccountid'];
    const b = this.branchForm();
    if (b) return ['branchid', ...(b.mode === 'own' ? ['percent'] : []), ...(b.when === 'date' ? ['from', 'effectivefromutc'] : [])];
    return [];
  }

  /** The start of a change as UTC, or an error shown beside the box; undefined when the box is wrong, null for "now". */
  private startOf(when: When, from: string): string | null | undefined {
    if (when === 'now') return null;
    const utc = zonedToUtc(from, this.zone());
    if (!utc) { this.fieldErrors.set({ from: [FROM_PROBLEM] }); return undefined; }
    return utc;
  }

  protected async saveAdd(): Promise<void> {
    const f = this.addForm();
    if (!f) return;
    const percent = parsePercent(f.percent);
    if (percent === null) { this.clearProblems(); this.fieldErrors.set({ percent: [PERCENT_PROBLEM] }); return; }
    await this.submit(() => firstValueFrom(this.api.create({ name: f.name.trim(), percent, outputAccountId: f.accountId || null, isActive: true })), () => this.addForm.set(null), `${f.name.trim()} added.`);
  }

  protected async saveChange(): Promise<void> {
    const f = this.changeForm();
    if (!f) return;
    this.clearProblems();
    const percent = parsePercent(f.percent);
    if (percent === null) { this.fieldErrors.set({ percent: [PERCENT_PROBLEM] }); return; }
    const from = this.startOf(f.when, f.from);
    if (from === undefined) return;
    await this.submit(() => firstValueFrom(this.api.addVersion(f.rate.id, { percent, effectiveFromUtc: from })), () => this.changeForm.set(null),
      from === null ? `${f.rate.name} is now ${percentText(percent)}.` : `${f.rate.name} will change to ${percentText(percent)} on the date you chose.`);
  }

  protected async saveEdit(): Promise<void> {
    const f = this.editForm();
    if (!f) return;
    await this.submit(() => firstValueFrom(this.api.update(f.rate.id, { name: f.name.trim(), isActive: f.isActive, sortOrder: f.rate.sortOrder, outputAccountId: f.accountId || null, rowVersion: f.rate.rowVersion })),
      () => this.editForm.set(null), `${f.name.trim()} saved.`);
  }

  protected async saveBranch(): Promise<void> {
    const f = this.branchForm();
    if (!f) return;
    this.clearProblems();
    if (!f.branchId) { this.fieldErrors.set({ branchId: ['Choose the branch.'] }); return; }
    let percent: number | null = null;
    if (f.mode === 'own') {
      percent = parsePercent(f.percent);
      if (percent === null) { this.fieldErrors.set({ percent: [PERCENT_PROBLEM] }); return; }
    }
    const from = this.startOf(f.when, f.from);
    if (from === undefined) return;
    const branch = this.branchChoices().find((b) => b.id === f.branchId)?.name ?? 'The branch';
    await this.submit(() => firstValueFrom(this.api.addBranchVersion(f.rate.id, f.branchId, { percent, effectiveFromUtc: from })), () => this.branchForm.set(null),
      percent === null ? `${branch} follows the company's percentage for ${f.rate.name}.` : `${branch} has its own percentage for ${f.rate.name}.`);
  }

  // ---- Actions without a form ---------------------------------------------------------------------------------

  /** Runs an action from a row; the server's sentence is shown above the list when it refuses. */
  private async act(work: () => Promise<unknown>, done: string): Promise<void> {
    this.actionError.set(null);
    this.notice.set(null);
    this.busy.set(true);
    try {
      await work();
      this.notice.set(done);
      this.toast.success(done);
      await this.load();
    } catch (err) { this.actionError.set(toApiError(err).message); }
    finally { this.busy.set(false); }
  }

  protected async remove(rate: TaxRateDto): Promise<void> {
    if (!(await this.confirm.ask({ title: `Remove ${rate.name}?`, message: 'It is taken off the list and kept on record. Only a rate that no item, bill or refund uses can be removed; otherwise switch it off.', confirmLabel: 'Remove', danger: true }))) return;
    await this.act(() => firstValueFrom(this.api.remove(rate.id)), `${rate.name} removed.`);
  }

  protected async cancelVersion(rate: TaxRateDto, v: TaxRateVersionDto): Promise<void> {
    if (!(await this.confirm.ask({ title: 'Cancel this change?', message: `${rate.name} will stay as it is now. The change to ${this.versionPercent(v)} is kept in the history, marked cancelled.`, confirmLabel: 'Cancel the change' }))) return;
    await this.act(() => firstValueFrom(this.api.cancelVersion(rate.id, v.id)), 'The change was cancelled.');
  }

  protected async cancelBranchVersion(rate: TaxRateDto, b: TaxRateBranchDto, v: TaxRateVersionDto): Promise<void> {
    if (!(await this.confirm.ask({ title: 'Cancel this change?', message: `${b.branchName} will stay as it is now. The change is kept in the history, marked cancelled.`, confirmLabel: 'Cancel the change' }))) return;
    await this.act(() => firstValueFrom(this.api.cancelBranchVersion(rate.id, b.branchId, v.id)), 'The change was cancelled.');
  }
}
