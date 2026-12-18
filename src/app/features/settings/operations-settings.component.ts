import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { CompanySettingsDto, UpdateCompanySettingsRequest } from '../../core/models/ops.model';
import { TaxRateDto } from '../../core/models/tax.model';
import { TenantTimePipe } from '../../core/pipes/tenant-time.pipe';
import { toApiError } from '../../core/services/api.util';
import { BarStore } from '../../core/services/bar.services';
import { OperationSettingsApi } from '../../core/services/ops.services';
import { TaxRatesApi } from '../../core/services/tax-rates.service';
import { percentText } from '../../core/tax-rates';
import { ConfirmService, ToastService } from '../../shared/ui/feedback';
import { parseLimit } from '../../core/cash-out-limit';

/** The default tax rate, discount approval, payment methods, pour-variance thresholds and demonstration data. The rates themselves are on the Tax Rates screen. */
@Component({
    selector: 'zp-operations-settings',
    imports: [FormsModule, RouterLink, TenantTimePipe],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <h1 class="text-2xl font-bold">Operations settings</h1>
    <p class="mt-1 text-sm text-ink/80">How bills are taxed and paid, and when a stock variance needs attention.</p>
    @if (error()) { <p class="sys-alert sys-alert-danger my-3" role="alert">{{ error() }}</p> }

    @if (s(); as v) {
      <form class="mt-4 space-y-6" (submit)="$event.preventDefault(); save()">
        <section class="app-card space-y-3" data-testid="tax-section"><h2 class="font-semibold">Default tax</h2>
          <p class="text-sm text-ink/70">The rate an item follows when its stock card gives it none of its own. The rates themselves, their percentages and the dates they change are kept on <a routerLink="/app/settings/tax-rates" class="font-semibold underline underline-offset-2 hover:no-underline" data-testid="tax-rates-link">Tax Rates</a>.</p>
          <div class="grid gap-3 sm:grid-cols-2">
            <div><label class="app-label" for="s-dt">Default rate</label>
              <select id="s-dt" class="app-input" data-testid="default-tax-rate" [ngModel]="defaultId()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="patch({ defaultTaxRateId: $event })">
                @for (r of defaultChoices(); track r.id) { <option [value]="r.id">{{ r.name }}</option> }
              </select>
              @if (defaultRate(); as d) {
                <p class="mt-1 text-xs text-ink/70" data-testid="default-tax-now">{{ d.name }} is {{ pct(d.percent) }} now@if (d.nextFromUtc !== null && d.nextPercent !== null) { , and {{ pct(d.nextPercent) }} from {{ d.nextFromUtc | tenantTime }} }.</p>
              } @else if (v.defaultTax; as d) {
                <p class="mt-1 text-xs text-ink/70" data-testid="default-tax-now">{{ d.name }} is {{ pct(d.percent) }} now.</p>
              }
              @if (fe()['defaultTaxRateId']) { <p class="app-error" role="alert" data-testid="default-tax-error">{{ fe()['defaultTaxRateId'] }}</p> }</div>
            <div class="flex items-start sm:pt-6"><label class="flex items-start gap-2 text-sm"><input type="checkbox" class="mt-1" data-testid="tax-inclusive" [checked]="v.taxInclusive" (change)="patch({ taxInclusive: !v.taxInclusive })" /> <span>Prices already include tax (an item can say otherwise on its stock card)</span></label></div>
          </div></section>

        <section class="app-card space-y-3"><h2 class="font-semibold">Discounts and payments</h2>
          <div class="max-w-xs"><label class="app-label" for="s-da">Discount needing manager approval above (%)</label><input id="s-da" type="number" min="0" max="100" class="app-input" data-testid="discount-threshold" [ngModel]="v.discountApprovalPercent" [ngModelOptions]="{ standalone: true }" (ngModelChange)="patch({ discountApprovalPercent: +$event })" />
            <p class="mt-1 text-xs text-ink/70">0 means staff with the discount permission can give any discount.</p></div>
          <div class="flex flex-wrap gap-4 text-sm">
            <label class="flex items-center gap-2"><input type="checkbox" [checked]="v.allowCashPayments" (change)="patch({ allowCashPayments: !v.allowCashPayments })" /> Cash</label>
            <label class="flex items-center gap-2"><input type="checkbox" [checked]="v.allowCardPayments" (change)="patch({ allowCardPayments: !v.allowCardPayments })" /> Card</label>
            <label class="flex items-center gap-2"><input type="checkbox" [checked]="v.allowTransferPayments" (change)="patch({ allowTransferPayments: !v.allowTransferPayments })" /> Bank transfer</label></div>
          @if (v.paymentProviderIsDemo) { <p class="sys-alert sys-alert-warning" role="status" data-testid="provider-note">Card and transfer payments use a <strong>development stub</strong>: no real money moves. A real payment provider must be connected before taking real card payments.</p> }
          @else { <p class="text-sm">Payment provider: {{ v.paymentProvider }}</p> }
        </section>

        <section class="app-card space-y-2" data-testid="favourites-section"><h2 class="font-semibold">Favourite items</h2>
          <label class="flex min-h-11 items-start gap-2 text-sm"><input type="checkbox" class="mt-1" data-testid="use-favourites" [checked]="!!v.useFavouriteItems" (change)="patch({ useFavouriteItems: !v.useFavouriteItems })" />
            <span>Use favourite items: the till lists the items marked Favourite first, and the stock card shows the Favourite box.</span></label>
          <p class="text-xs text-ink/70">Switched off, nothing changes: no Favourite box on the stock card and the till lists items as it always has. Switched on, mark an item on its stock card (Details tab) and it comes first in the till's list. Marks already made are kept when it is off. Every change of this switch is on the activity log.</p>
        </section>

        <section class="app-card space-y-3" data-testid="cashout-section"><h2 class="font-semibold">Cash taken out of a drawer</h2>
          <p class="text-sm text-ink/80">Cash is taken out of a drawer on Start / End of Day (Remove cash). Say the amount above which a supervisor must approve it: they type their own staff code and PIN, or an administrator their e-mail and password, for that cash out. A person who may approve it, such as the owner, is never asked.</p>
          <div class="max-w-xs"><label class="app-label" for="s-co">A supervisor must approve more than ({{ v.currencyCode }})</label>
            <input id="s-co" type="text" inputmode="decimal" autocomplete="off" class="app-input" data-testid="cashout-limit" placeholder="No limit" [ngModel]="limitText()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="limitText.set($event)" />
            <p class="mt-1 text-xs text-ink/70" data-testid="cashout-limit-help">Empty means no limit, as every company starts. Exactly the limit needs nobody; 0 asks for every cash out. Cash put in is never asked about. Whole amounts or two decimals, up to 100,000,000.</p>
            @if (limitProblem(); as problem) { <p class="app-error" role="alert" data-testid="cashout-limit-error">{{ problem }}</p> }
            @else if (fe()['cashOutSupervisorLimit']) { <p class="app-error" role="alert" data-testid="cashout-limit-error">{{ fe()['cashOutSupervisorLimit'] }}</p> }
          </div>
          <div class="flex flex-wrap items-center gap-3 text-sm">
            @if (v.cashOutSupervisorLimit !== null && v.cashOutSupervisorLimit !== undefined) {
              <span data-testid="cashout-limit-now">Now: more than {{ v.cashOutSupervisorLimit }} {{ v.currencyCode }} needs a supervisor.</span>
              <button type="button" class="btn-outline touch-target" data-testid="cashout-limit-clear" [disabled]="limitText().trim() === ''" (click)="limitText.set('')">Take the limit away</button>
            } @else { <span data-testid="cashout-limit-now">Now: no limit.</span> }
            @if (limitWillClear()) { <span class="text-ink/80" role="status" data-testid="cashout-limit-pending">The limit will be taken away when you save.</span> }
          </div>
        </section>

        @if (v) { <!-- offered to every kind of business since 2026-11-14 -->
          <section class="app-card space-y-2" data-testid="bar-man-section"><h2 class="font-semibold">Preparation stations (bar man method and kitchen)</h2>
            <label class="flex min-h-11 items-start gap-2 text-sm"><input type="checkbox" class="mt-1" data-testid="bar-man-enabled" [checked]="v.barManMethodEnabled" (change)="patch({ barManMethodEnabled: !v.barManMethodEnabled })" />
              <span>Send orders to preparation stations (the bar, the kitchen), where staff prepare them and tell the attendant when they are ready</span></label>
            <ul class="list-disc space-y-1 pl-6 text-sm text-ink/80">
              <li>When an attendant presses Send, staff with the "bar man" permission at that branch get the order on their device, with the table and who asked.</li>
              <li>When the bar man marks it ready, the attendant who sent it gets a bell, a sound and a prompt on whatever screen they are on, and taps Collected when they pick it up. They then take payment as usual.</li>
              <li>The Bartender role prepares orders and does not sell. A bartender who should also sell is given the selling rights, or the Cashier role, on the Staff screen.</li>
              <li>Each station says whether the bill waits for it and when stock leaves: a bar usually holds payment and takes stock when ready, a kitchen usually neither. Set them up under Admin &gt; Set-up &gt; Preparation Stations, and give each stock group its station.</li>
              <li>Bar orders need a connection: an order sent while a device is offline reaches the bar when that device is back online.</li>
              <li>It cannot be switched off while orders are still waiting at the bar.</li>
            </ul>
            @if (fe()['barManMethodEnabled']) { <p class="app-error" role="alert" data-testid="bar-man-error">{{ fe()['barManMethodEnabled'] }}</p> }
          </section>
        }

        <section class="app-card space-y-3" data-testid="loyalty-section"><h2 class="font-semibold">Spending loyalty points</h2>
          <p class="text-sm text-ink/80">Customers earn points on what they buy. Here you say what a point is worth when they spend it as money off a bill. At the till the customer allows it with their own four-digit code, or a supervisor does with their PIN. Leave the value at 0 to keep points from being spent.</p>
          <div class="grid gap-3 sm:grid-cols-3">
            <div><label class="app-label" for="s-pv">One point is worth ({{ v.currencyCode }})</label><input id="s-pv" type="number" min="0" step="0.0001" class="app-input" data-testid="loyalty-value" [ngModel]="v.pointValue ?? 0" [ngModelOptions]="{ standalone: true }" (ngModelChange)="patch({ pointValue: +$event })" />
              <p class="mt-1 text-xs text-ink/70">0 means points cannot be spent.</p></div>
            <div><label class="app-label" for="s-pm">Least that can be spent at once (points)</label><input id="s-pm" type="number" min="0" step="1" class="app-input" data-testid="loyalty-least" [ngModel]="v.minRedeemPoints ?? 0" [ngModelOptions]="{ standalone: true }" (ngModelChange)="patch({ minRedeemPoints: +$event })" /></div>
            <div><label class="app-label" for="s-pp">Most of a bill points may pay (%)</label><input id="s-pp" type="number" min="1" max="100" step="1" class="app-input" data-testid="loyalty-most" [ngModel]="v.maxRedeemPercent ?? 100" [ngModelOptions]="{ standalone: true }" (ngModelChange)="patch({ maxRedeemPercent: +$event })" /></div>
          </div>
          <p class="text-xs text-ink/70">Points are only a way to pay if your plan includes Loyalty and gift cards. Points cannot be spent while a till is offline.</p>
        </section>

        <section class="app-card space-y-2" data-testid="table-ordering-section"><h2 class="font-semibold">Ordering from the table</h2>
          <p class="text-sm text-ink/80">Customers scan the code on their table, see the items you have put on the customer menu (on each item's stock card) and send an order that your staff accept or decline. Nothing reaches the kitchen or the bill without a member of staff.</p>
          <label class="flex min-h-11 items-start gap-2 text-sm"><input type="checkbox" class="mt-1" data-testid="table-needs-bill" [checked]="!!v.tableOrderingNeedsOpenBill" (change)="patch({ tableOrderingNeedsOpenBill: !v.tableOrderingNeedsOpenBill })" />
            <span>Only when the table already has a bill open. A code photographed and used from somewhere else then does nothing.</span></label>
          <label class="flex min-h-11 items-start gap-2 text-sm"><input type="checkbox" class="mt-1" data-testid="table-stock-marks" [checked]="!!v.showStockOnTableMenu" (change)="patch({ showStockOnTableMenu: !v.showStockOnTableMenu })" />
            <span>Show a quiet note on the customers' menu beside an item that is out of stock or running low.</span></label>
          <p class="ml-6 text-xs text-ink/70" data-testid="table-stock-marks-help">Information only: the item is never hidden and can still be ordered, and your staff decide when the order comes in. "Out of stock" means nothing can be made at that branch now; "Running low" means what is left is at or below the re-order level on the item's stock card. Off, the menu says nothing about stock. Every change of this switch is on the activity log.</p>
        </section>

        <section class="app-card space-y-3" data-testid="giftcard-section"><h2 class="font-semibold">Gift cards</h2>
          <p class="text-sm text-ink/80">Gift cards are sold at the till and spent at any branch, in one go or in parts. The money for a card is owed to its holder until it is spent. Say how long a card lasts from the day it is sold.</p>
          <div class="max-w-xs"><label class="app-label" for="s-gcm">A card lasts (months)</label><input id="s-gcm" type="number" min="0" max="120" step="1" class="app-input" data-testid="giftcard-months" [ngModel]="v.giftCardExpiryMonths ?? 0" [ngModelOptions]="{ standalone: true }" (ngModelChange)="patch({ giftCardExpiryMonths: +$event })" />
            <p class="mt-1 text-xs text-ink/70">0 means a card never expires. A card that has expired is kept on record and reported, never deleted. Cards already sold keep the date they were sold with.</p></div>
        </section>

        <section class="app-card space-y-3" data-testid="layby-section"><h2 class="font-semibold">Layby</h2>
          <p class="text-sm text-ink/80">A customer reserves goods, pays in parts and collects when everything is paid. These rules apply to laybys started from now on.</p>
          <div class="grid gap-3 sm:grid-cols-3">
            <div><label class="app-label" for="s-lb-dep">Least first payment (% of the total)</label><input id="s-lb-dep" type="number" min="0" max="100" step="0.01" class="app-input" data-testid="layby-deposit" [ngModel]="v.laybyMinDepositPercent" [ngModelOptions]="{ standalone: true }" (ngModelChange)="patch({ laybyMinDepositPercent: +$event })" /></div>
            <div><label class="app-label" for="s-lb-days">Days to pay it off</label><input id="s-lb-days" type="number" min="1" max="3650" class="app-input" data-testid="layby-days" [ngModel]="v.laybyDays" [ngModelOptions]="{ standalone: true }" (ngModelChange)="patch({ laybyDays: +$event })" />
              <p class="mt-1 text-xs text-ink/70">Overdue laybys are flagged, never cancelled by themselves.</p></div>
            <div><label class="app-label" for="s-lb-fee">Kept on cancelling (% of what was paid)</label><input id="s-lb-fee" type="number" min="0" max="100" step="0.01" class="app-input" data-testid="layby-fee" [ngModel]="v.laybyCancelFeePercent" [ngModelOptions]="{ standalone: true }" (ngModelChange)="patch({ laybyCancelFeePercent: +$event })" />
              <p class="mt-1 text-xs text-ink/70">0 gives everything back.</p></div>
          </div>
        </section>

        <section class="app-card space-y-3" data-testid="controls-section"><h2 class="font-semibold">Shifts, adjustments and expiry</h2>
          <div class="grid gap-3 sm:grid-cols-2">
            <div><label class="app-label" for="s-cv">Till difference that needs a supervisor ({{ v.currencyCode }})</label><input id="s-cv" type="number" min="0" step="0.01" class="app-input" data-testid="shift-tolerance" [ngModel]="v.cashVarianceReviewThreshold" [ngModelOptions]="{ standalone: true }" (ngModelChange)="patch({ cashVarianceReviewThreshold: +$event })" />
              <p class="mt-1 text-xs text-ink/70">A closed shift off by more than this waits for review. 0 means any difference.</p></div>
            <div><label class="app-label" for="s-ex">"Expiring soon" means within (days)</label><input id="s-ex" type="number" min="1" max="730" class="app-input" data-testid="expiry-days" [ngModel]="v.expiryWarningDays" [ngModelOptions]="{ standalone: true }" (ngModelChange)="patch({ expiryWarningDays: +$event })" /></div>
          </div>
          <label class="flex items-start gap-2 text-sm"><input type="checkbox" class="mt-1" data-testid="branch-prices" [checked]="!!v.branchManagersMaySetPrices" (change)="patch({ branchManagersMaySetPrices: !v.branchManagersMaySetPrices })" /> <span>Branch managers may set their own branch's prices and what it sells. Off: only head office does (Stock &gt; Set-up &gt; Prices and Menus).</span></label>
          <label class="flex items-center gap-2 text-sm"><input type="checkbox" data-testid="require-shift" [checked]="v.requireOpenShiftToSell" (change)="patch({ requireOpenShiftToSell: !v.requireOpenShiftToSell })" /> Staff must start a shift before taking payments (never blocks a sale already made offline)</label>
          <div>
            <label class="flex items-start gap-2 text-sm"><input type="checkbox" class="mt-1" data-testid="require-shift-refund" [checked]="!!v.requireOpenShiftToRefundCash" (change)="patch({ requireOpenShiftToRefundCash: !v.requireOpenShiftToRefundCash })" /> <span>Cash refunds need an open shift: a person with no shift running cannot give cash back, so the cash that goes back is always counted in their drawer.</span></label>
            <p class="ml-6 mt-1 text-xs text-ink/70">Only a refund that pays cash out of a drawer is held back (a cash payment, or a gift card paid out in cash). Card, transfer, points and gift card refunds are not. Off, a refund made with no shift running is counted in no drawer. Every change of this switch is on the activity log.</p>
          </div>
          <div class="space-y-2">
            <label class="flex items-center gap-2 text-sm"><input type="checkbox" data-testid="adjust-approval" [checked]="v.adjustmentApprovalAboveValue !== null" (change)="patch({ adjustmentApprovalAboveValue: v.adjustmentApprovalAboveValue === null ? 0 : null })" /> Stock adjustments above a value need approval by someone else</label>
            @if (v.adjustmentApprovalAboveValue !== null) {
              <div class="max-w-xs"><label class="app-label" for="s-aa">Approval needed above ({{ v.currencyCode }})</label><input id="s-aa" type="number" min="0" step="0.01" class="app-input" data-testid="adjust-threshold" [ngModel]="v.adjustmentApprovalAboveValue" [ngModelOptions]="{ standalone: true }" (ngModelChange)="patch({ adjustmentApprovalAboveValue: +$event })" />
                <p class="mt-1 text-xs text-ink/70">Value = quantity x cost. 0 means every adjustment needs approval.</p></div>
            }
          </div>
        </section>

        <section class="app-card space-y-3" data-testid="second-person-section"><h2 class="font-semibold">A second person for large bookings</h2>
          <p class="text-sm text-ink/80">Goods booked without a purchase order, and stock added by an adjustment, can be held until a second person confirms them: nothing is booked and no stock moves until then. Say the value above which that happens. The person who made the booking can never confirm it, the owner included; another person types their own staff code and PIN, or an administrator their e-mail and password, at the maker's screen. A booking nobody confirms in 7 days is let go.</p>
          <div class="max-w-xs"><label class="app-label" for="s-sp">A second person must confirm more than ({{ v.currencyCode }})</label>
            <input id="s-sp" type="text" inputmode="decimal" autocomplete="off" class="app-input" data-testid="second-person-limit" placeholder="Nobody is asked" [ngModel]="secondText()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="secondText.set($event)" />
            <p class="mt-1 text-xs text-ink/70" data-testid="second-person-limit-help">Empty means nobody is asked, as every company starts. Exactly the limit needs nobody; 0 holds every booking. The value counts before discount and tax, at the higher of the cost typed and the item's average cost. Taking stock out is never held. Whole amounts or two decimals, up to 100,000,000.</p>
            @if (secondProblem(); as problem) { <p class="app-error" role="alert" data-testid="second-person-limit-error">{{ problem }}</p> }
            @else if (fe()['secondPersonLimit']) { <p class="app-error" role="alert" data-testid="second-person-limit-error">{{ fe()['secondPersonLimit'] }}</p> }
          </div>
          <div class="flex flex-wrap items-center gap-3 text-sm">
            @if (v.secondPersonLimit !== null && v.secondPersonLimit !== undefined) {
              <span data-testid="second-person-limit-now">Now: more than {{ v.secondPersonLimit }} {{ v.currencyCode }} waits for a second person.</span>
              <button type="button" class="btn-outline touch-target" data-testid="second-person-limit-clear" [disabled]="secondText().trim() === ''" (click)="secondText.set('')">Take the limit away</button>
            } @else { <span data-testid="second-person-limit-now">Now: nobody is asked.</span> }
            @if (secondWillClear()) { <span class="text-ink/80" role="status" data-testid="second-person-limit-pending">The limit will be taken away when you save.</span> }
          </div>
        </section>

        <section class="app-card space-y-3" data-testid="retention-section"><h2 class="font-semibold">Messages</h2>
          <p class="text-sm text-ink/80">ZestPoint keeps every message it sends for you (invitations, receipts, summaries, notices). After the days below only the words of a message that was sent are removed: who it was for, when it went and what became of it stay. A message still waiting or one that failed keeps its words, because it can still go or be tried again.</p>
          <div class="max-w-xs"><label class="app-label" for="s-mr">Keep the words of a sent message for (days)</label>
            <input id="s-mr" type="number" min="0" max="3650" step="1" class="app-input" data-testid="message-retention-days" [ngModel]="v.messageBodyRetentionDays ?? 90" [ngModelOptions]="{ standalone: true }" (ngModelChange)="patch({ messageBodyRetentionDays: $event === null || $event === '' ? undefined : +$event })" />
            <p class="mt-1 text-xs text-ink/70" data-testid="message-retention-help">0 keeps them for ever. Otherwise 30 to 3650 days. Every company starts at 90.</p>
            @if (retentionProblem(); as problem) { <p class="app-error" role="alert" data-testid="message-retention-error">{{ problem }}</p> }
            @else if (fe()['messageBodyRetentionDays']) { <p class="app-error" role="alert" data-testid="message-retention-error">{{ fe()['messageBodyRetentionDays'] }}</p> }
          </div>
        </section>

        <section class="app-card space-y-2" data-testid="screen-capture-section"><h2 class="font-semibold">Phones</h2>
          <label class="flex min-h-11 items-start gap-2 text-sm"><input type="checkbox" class="mt-1" data-testid="block-screen-capture" [checked]="!!v.blockScreenCapture" (change)="patch({ blockScreenCapture: !v.blockScreenCapture })" />
            <span>Do not allow screenshots or screen recordings in the ZestPoint app on Android phones, and blank the app's picture in the list of open apps.</span></label>
          <p class="ml-6 text-xs text-ink/70" data-testid="block-screen-capture-help">A phone learns of the switch when it next opens the app. It does not apply to this website. Off unless you switch it on. Every change of this switch is on the activity log.</p>
        </section>

        <section class="app-card space-y-3"><h2 class="font-semibold">Pour variance thresholds (percent of expected stock)</h2>
          <div class="grid gap-3 sm:grid-cols-3">
            <div><label class="app-label" for="s-w">Warning from</label><input id="s-w" type="number" min="0" class="app-input" data-testid="var-warn" [ngModel]="v.varianceWarnPercent" [ngModelOptions]="{ standalone: true }" (ngModelChange)="patch({ varianceWarnPercent: +$event })" /></div>
            <div><label class="app-label" for="s-i">Investigate from</label><input id="s-i" type="number" min="0" class="app-input" data-testid="var-investigate" [ngModel]="v.varianceInvestigatePercent" [ngModelOptions]="{ standalone: true }" (ngModelChange)="patch({ varianceInvestigatePercent: +$event })" /></div>
            <div><label class="app-label" for="s-e">Escalate from</label><input id="s-e" type="number" min="0" class="app-input" data-testid="var-escalate" [ngModel]="v.varianceEscalatePercent" [ngModelOptions]="{ standalone: true }" (ngModelChange)="patch({ varianceEscalatePercent: +$event })" /></div>
          </div>
          @if (fe()['varianceWarnPercent']) { <p class="app-error" role="alert" data-testid="var-error">{{ fe()['varianceWarnPercent'] }}</p> }</section>

        <div class="flex items-center gap-3"><button type="submit" class="btn-primary" data-testid="settings-save" [disabled]="saving() || !!limitProblem() || !!secondProblem() || !!retentionProblem()">Save settings</button><span class="text-sm text-ink/70" role="status" data-testid="settings-msg">{{ msg() }}</span></div>
      </form>

      <section class="app-card mt-8 space-y-2"><h2 class="font-semibold">Demonstration data</h2>
        <p class="text-sm text-ink/80">Loads clearly labelled sample products, stock and a supplier so you can try the POS. Everything is named "Demo" and can be removed in one click.</p>
        <div class="flex gap-2"><button type="button" class="btn-outline" data-testid="seed-demo" (click)="seed()">Load demonstration data</button><button type="button" class="btn-outline" data-testid="clear-demo" (click)="clear()">Remove demonstration data</button></div>
        @if (demoMsg()) { <p class="text-sm" role="status" data-testid="demo-msg">{{ demoMsg() }}</p> }</section>
    } @else { <p class="mt-4 text-ink/70">Loading...</p> }
  `
})
export class OperationsSettingsComponent implements OnInit {
  private readonly api = inject(OperationSettingsApi);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly bar = inject(BarStore);

  protected readonly s = signal<CompanySettingsDto | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly msg = signal('');
  /** What is typed in the cash-out limit box: a number with at most two decimals, or nothing for no limit. Kept as text so a half-typed number is never mistaken for "no limit". */
  protected readonly limitText = signal('');
  private readonly limitParsed = computed(() => parseLimit(this.limitText()));
  protected readonly limitProblem = computed(() => { const p = this.limitParsed(); return p.kind === 'bad' ? p.message : null; });
  /** The box was emptied while the company has a limit: saving takes it away (the server is asked to, in so many words). */
  protected readonly limitWillClear = computed(() => this.limitParsed().kind === 'none' && this.s()?.cashOutSupervisorLimit != null);
  /** The same for the second-person limit (goods without an order and stock added by an adjustment above it wait for a second person). */
  protected readonly secondText = signal('');
  private readonly secondParsed = computed(() => parseLimit(this.secondText()));
  protected readonly secondProblem = computed(() => { const p = this.secondParsed(); return p.kind === 'bad' ? p.message : null; });
  protected readonly secondWillClear = computed(() => this.secondParsed().kind === 'none' && this.s()?.secondPersonLimit != null);
  /** How long the words of a sent message are kept: 0 (for ever) or 30 to 3650 whole days. */
  protected readonly retentionProblem = computed(() => {
    const days = this.s()?.messageBodyRetentionDays;
    if (days === undefined) return null;
    return Number.isInteger(days) && (days === 0 || (days >= 30 && days <= 3650)) ? null : 'Type 0 to keep the words for ever, or a whole number of days from 30 to 3650.';
  });
  /** The settings as the server last said them: a save sends only what the person changed among the newer settings (a screen that did not touch one leaves it as it was). */
  private loaded: CompanySettingsDto | null = null;
  protected readonly demoMsg = signal('');
  protected readonly fe = signal<Readonly<Record<string, string>>>({});
  private readonly taxApi = inject(TaxRatesApi);
  /** The company's rates, for the default choice. Read-only here; Tax Rates changes them. Empty if they could not be read: the choice then shows the default the settings name. */
  protected readonly rates = signal<readonly TaxRateDto[]>([]);
  protected readonly pct = percentText;
  protected readonly defaultId = computed(() => this.s()?.defaultTaxRateId ?? this.s()?.defaultTax?.rateId ?? '');
  /** What can be made the default: a rate that is switched on and not Exempt. With no list read, only the default the settings name. */
  protected readonly defaultChoices = computed<readonly { id: string; name: string }[]>(() => {
    const list = this.rates().filter((r) => r.isActive && !r.isExempt);
    if (list.length) return list;
    const d = this.s()?.defaultTax;
    return d?.rateId ? [{ id: d.rateId, name: d.name }] : [];
  });
  protected readonly defaultRate = computed(() => this.rates().find((r) => r.id === this.defaultId()) ?? null);

  async ngOnInit(): Promise<void> {
    try { this.take(await firstValueFrom(this.api.get())); } catch (err) { this.error.set(toApiError(err).message); }
    void this.readRates();
  }

  private async readRates(): Promise<void> {
    try { this.rates.set(await firstValueFrom(this.taxApi.list())); } catch { /* the choice still shows the default the settings name */ }
  }

  protected patch(p: Partial<CompanySettingsDto>): void { this.s.update((v) => (v ? { ...v, ...p } : v)); }

  /** Takes the settings the server sent and shows its cash-out limit in the box. */
  private take(settings: CompanySettingsDto): void {
    this.s.set(settings);
    this.loaded = settings;
    this.secondText.set(settings.secondPersonLimit === null || settings.secondPersonLimit === undefined ? '' : String(settings.secondPersonLimit));
    this.limitText.set(settings.cashOutSupervisorLimit === null || settings.cashOutSupervisorLimit === undefined ? '' : String(settings.cashOutSupervisorLimit));
  }

  protected async save(): Promise<void> {
    const v = this.s();
    if (!v) return;
    const limit = this.limitParsed();
    if (limit.kind === 'bad') { this.msg.set(limit.message); return; }
    const second = this.secondParsed();
    if (second.kind === 'bad') { this.msg.set(second.message); return; }
    if (this.retentionProblem()) { this.msg.set(this.retentionProblem()!); return; }
    // The cash-out limit goes as a number to set it, as a request to take it away when the box was emptied (a number or null alone only keeps or sets it), and not at all when there was none and there is none.
    // The four settings of the second-person batch go only when they changed (left out means kept, so a person who did not touch one never sends it): the second-person limit as a number to set it or as a request to
    // take it away, the table-menu stock marks, the days the words of a sent message are kept, and the screen-capture switch.
    const { cashOutSupervisorLimit: had, secondPersonLimit: hadSecond, showStockOnTableMenu, messageBodyRetentionDays, blockScreenCapture, ...rest } = v;
    const was = this.loaded;
    const changed: Partial<UpdateCompanySettingsRequest> = {
      ...(second.kind === 'ok' ? (second.value !== (hadSecond ?? null) ? { secondPersonLimit: second.value } : {}) : hadSecond !== null && hadSecond !== undefined ? { clearSecondPersonLimit: true } : {}),
      ...(showStockOnTableMenu !== undefined && showStockOnTableMenu !== was?.showStockOnTableMenu ? { showStockOnTableMenu } : {}),
      ...(messageBodyRetentionDays !== undefined && messageBodyRetentionDays !== was?.messageBodyRetentionDays ? { messageBodyRetentionDays } : {}),
      ...(blockScreenCapture !== undefined && blockScreenCapture !== was?.blockScreenCapture ? { blockScreenCapture } : {})
    };
    const body: UpdateCompanySettingsRequest = { ...rest, ...changed, ...(limit.kind === 'ok' ? { cashOutSupervisorLimit: limit.value } : had !== null && had !== undefined ? { clearCashOutSupervisorLimit: true } : {}) };
    this.saving.set(true);
    this.fe.set({});
    this.msg.set('');
    try {
      const saved = await firstValueFrom(this.api.update(body));
      this.take(saved);
      void this.readRates();
      this.bar.setEnabled(saved.barManMethodEnabled); // this device follows the switch at once; others pick it up when they next open the app
      this.msg.set('Saved.');
      this.toast.success('Settings saved.');
    } catch (err) {
      const e = toApiError(err);
      this.fe.set(Object.fromEntries(Object.entries(e.fieldErrors).map(([k, x]) => [k, x[0] ?? ''])));
      this.msg.set(e.message);
    } finally { this.saving.set(false); }
  }

  protected async seed(): Promise<void> {
    try { this.demoMsg.set(await firstValueFrom(this.api.seedDemo())); } catch (err) { this.demoMsg.set(toApiError(err).message); }
  }

  protected async clear(): Promise<void> {
    if (!(await this.confirm.ask({ title: 'Remove demonstration data?', message: 'The sample products, stock items and supplier will be removed. Real bills and stock history are not touched.', confirmLabel: 'Remove', danger: true }))) return;
    try { this.demoMsg.set(`${await firstValueFrom(this.api.clearDemo())} demonstration record(s) removed.`); } catch (err) { this.demoMsg.set(toApiError(err).message); }
  }
}
