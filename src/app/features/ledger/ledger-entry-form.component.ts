import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { toApiError } from '../../core/services/api.util';
import { AuthService } from '../../core/services/auth.service';
import { BranchContextService } from '../../core/services/branch-context.service';
import { TaxRateDto } from '../../core/models/tax.model';
import { LedgerAccountDto, LedgerApi, LedgerLockDto, PostedEntry } from '../../core/services/ledger.services';
import { TaxRatesApi } from '../../core/services/tax-rates.service';
import { DialogComponent } from '../../shared/ui/feedback';
import { SearchSelectComponent, SelectOption } from '../../shared/ui/search-select.component';
import { Amount, dayProblem, entryDays, formatCents, journalTotals, parseAmount, toNumber } from './ledger-rules';

/** The five forms that post an entry typed by hand (paying out tips is the Tips register's own entry and has its own dialog). */
export type EntryFormKind = 'opening' | 'deposit' | 'tax' | 'expense' | 'journal';

const MAX_LINES = 50;
/** The words of a field error that this form draws beside its field; anything else the server says is shown in one box so nothing is lost. */
const DRAWN = /^(date|branchId|reference|reason|amount|fee|from|taxAccountId|taxSettled|inputTaxClaimed|paidFrom|expenseAccountId|tax|payee|what|rows|rows\[\d+\]\.(amount|accountId)|lines|lines\[\d+\]\.(accountId|debit|credit))$/;

const TITLES: Readonly<Record<EntryFormKind, string>> = {
  opening: 'Opening balances', deposit: 'Bank deposit', tax: 'Pay tax', expense: 'Expense', journal: 'Journal'
};

const INTROS: Readonly<Record<EntryFormKind, string>> = {
  opening: 'What the books held on the day you start. Cash, bank, loans and other plain accounts only: stock, what customers and suppliers owe, tips and gift cards are kept by their own screens, so those accounts are greyed in the list and cannot be chosen here. The difference goes to Opening balances.',
  deposit: 'Money taken to the bank, or a card or transfer settlement that arrived in it, with the bank\'s fee if it kept one.',
  tax: 'Records a tax payment you have already made. ZestPoint pays nothing: pay the tax authority yourself, then record it here.',
  expense: 'A running cost you paid: rent, wages, utilities and the like, with the tax on it if there was any.',
  journal: 'Any entry you can write as debits and credits. It must balance exactly. Accounts that another screen keeps (stock, customer bills, suppliers owed, tips owed, gift cards, consignment, drawer cash) are greyed at the foot of the list, with a note on where to change them, and cannot be chosen.'
};

interface OpeningRow { accountId: string; amount: string }
interface JournalLine { accountId: string; debit: string; credit: string }

/**
 * One window for the five forms that post an entry typed by hand (owner's decisions, FND-089). The server decides everything and its sentences are what is shown when it
 * refuses (a locked day, a control account, a line that does not balance); this form only lets a person fill the fields in and see the figures that follow from them.
 *
 * - Every try carries an id (a new Guid when the form opens). It is kept until the server has read the request and refused it for another entry's sake (a 409), so a repeat after a
 *   lost answer is the same entry and is posted once; the server then says "That entry was already posted." and that is what is shown.
 * - A warning (the account holds less than is being banked, cash that no drawer count knows of) comes back as a refusal under `confirm`: it is shown, and the same entry is sent
 *   again with `confirmWarnings` once the person says it is right. Changing any field takes the warnings away, because they may no longer apply.
 * - Nothing is queued: an entry is desk work and needs the server.
 */
@Component({
    selector: 'zp-ledger-entry-form',
    imports: [FormsModule, DialogComponent, SearchSelectComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
    <zp-dialog [open]="kind() !== null" [title]="title()" [wide]="true" [phoneFull]="true" (closed)="close()">
      @if (kind(); as k) {
        <form class="space-y-3" (submit)="$event.preventDefault(); submit()" novalidate data-testid="entry-form" [attr.data-kind]="k">
          <p class="text-sm text-ink/80" data-testid="entry-intro">{{ intro() }}</p>

          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label class="app-label" for="ef-date">{{ k === 'opening' ? 'Balances as at' : 'Date' }}</label>
              <input id="ef-date" type="date" class="app-input" data-testid="entry-date" [min]="limits().min ?? ''" [max]="limits().today ?? ''" [attr.aria-invalid]="dateError() ? 'true' : null"
                     [ngModel]="date()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="set(date, $event)" />
              @if (dateError(); as d) { <p class="app-error" role="alert" data-testid="error-date">{{ d }}</p> }
              @else { <p class="mt-1 text-xs text-ink/70" data-testid="entry-date-hint">{{ dateHint() }}</p> }
            </div>
            <div>
              <label class="app-label" for="ef-branch">Branch</label>
              <zp-search-select inputId="ef-branch" testId="entry-branch" noun="branch" placeholder="Search branches" [emptyLabel]="allBranches() ? 'The whole company' : null"
                                [options]="branchOptions()" [value]="branchId()" [error]="fe('branchId')" (valueChange)="set(branchId, $event)" />
              <p class="mt-1 text-xs text-ink/70">{{ allBranches() ? 'Choose a branch only when the entry belongs to one.' : 'An entry for the whole company needs access to every branch, so choose yours.' }}</p>
            </div>
          </div>

          @switch (k) {
            @case ('opening') {
              <fieldset class="space-y-2">
                <legend class="app-label">What the books held</legend>
                @for (row of rows(); track $index; let i = $index) {
                  <div class="grid items-start gap-2 sm:grid-cols-[1fr_9rem_auto]" [attr.data-testid]="'opening-row-' + i">
                    <div>
                      <zp-search-select [ariaLabel]="'Account of row ' + (i + 1)" [testId]="'opening-account-' + i" noun="account" placeholder="Search accounts by code or name" emptyLabel="Choose an account..."
                                        [options]="openingOptions()" [value]="row.accountId" [error]="fe('rows[' + i + '].accountId')" (valueChange)="setRow(i, { accountId: $event })" />
                      @if (row.accountId) { <p class="mt-1 text-xs text-ink/70" [attr.data-testid]="'opening-side-' + i">{{ sideOf(row.accountId) }}</p> }
                    </div>
                    <div>
                      <input type="text" inputmode="decimal" autocomplete="off" class="app-input text-right font-mono" [attr.aria-label]="'Amount of row ' + (i + 1)" [attr.data-testid]="'opening-amount-' + i" placeholder="0.00"
                             [attr.aria-invalid]="rowAmountError(row.amount, i) ? 'true' : null" [ngModel]="row.amount" [ngModelOptions]="{ standalone: true }" (ngModelChange)="setRow(i, { amount: $event })" />
                      @if (rowAmountError(row.amount, i); as m) { <p class="app-error" role="alert" [attr.data-testid]="'error-opening-amount-' + i">{{ m }}</p> }
                    </div>
                    <button type="button" class="btn-ghost px-2 py-2 text-sm" [attr.data-testid]="'opening-remove-' + i" [disabled]="rows().length < 2" [attr.aria-label]="'Remove row ' + (i + 1)" (click)="removeRow(i)">Remove</button>
                  </div>
                }
                @if (fe('rows'); as m) { <p class="app-error" role="alert" data-testid="error-rows">{{ m }}</p> }
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <button type="button" class="btn-outline px-3 py-2 text-sm" data-testid="opening-add" [disabled]="rows().length >= 49" (click)="addRow()">Add an account</button>
                  <p class="text-sm" role="status" data-testid="opening-summary">{{ openingSummary() }}</p>
                </div>
              </fieldset>
            }
            @case ('deposit') {
              <div class="grid gap-3 sm:grid-cols-3">
                <div>
                  <label class="app-label" for="ef-from">Money came from</label>
                  <select id="ef-from" class="app-input" data-testid="deposit-from" [ngModel]="from()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="set(from, $event)">
                    <option value="cash">Cash on hand</option><option value="card">Card takings</option><option value="transfer">Transfer takings</option></select>
                  @if (fe('from'); as m) { <p class="app-error" role="alert" data-testid="error-from">{{ m }}</p> }
                </div>
                <div>
                  <label class="app-label" for="ef-amount">Amount banked</label>
                  <input id="ef-amount" type="text" inputmode="decimal" autocomplete="off" class="app-input text-right font-mono" data-testid="entry-amount" placeholder="0.00" [attr.aria-invalid]="amountError(amount(), 'amount', false) ? 'true' : null"
                         [ngModel]="amount()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="set(amount, $event)" />
                  @if (amountError(amount(), 'amount', false); as m) { <p class="app-error" role="alert" data-testid="error-amount">{{ m }}</p> }
                </div>
                <div>
                  <label class="app-label" for="ef-fee">Bank's fee (optional)</label>
                  <input id="ef-fee" type="text" inputmode="decimal" autocomplete="off" class="app-input text-right font-mono" data-testid="deposit-fee" placeholder="0.00" [attr.aria-invalid]="amountError(fee(), 'fee', true) ? 'true' : null"
                         [ngModel]="fee()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="set(fee, $event)" />
                  @if (amountError(fee(), 'fee', true); as m) { <p class="app-error" role="alert" data-testid="error-fee">{{ m }}</p> }
                </div>
              </div>
              <p class="text-sm" role="status" data-testid="deposit-summary">{{ depositSummary() }}</p>
            }
            @case ('tax') {
              @if (taxAccountChoices().length > 0) {
                <div>
                  <label class="app-label" for="ef-taxaccount">Tax settled from</label>
                  <select id="ef-taxaccount" class="app-input" data-testid="tax-account" [attr.aria-invalid]="fe('taxAccountId') ? 'true' : null" [ngModel]="taxAccountId()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="set(taxAccountId, $event)">
                    <option value="">Tax collected (where a rate's tax goes unless it has an account of its own)</option>
                    @for (c of taxAccountChoices(); track c.id) { <option [value]="c.id">{{ c.label }} (kept for {{ c.rates }})</option> }
                  </select>
                  @if (fe('taxAccountId'); as m) { <p class="app-error" role="alert" data-testid="error-taxAccountId">{{ m }}</p> }
                </div>
              }
              @if (ratesProblem(); as note) { <p class="text-sm text-ink/80" role="status" data-testid="tax-accounts-note">{{ note }}</p> }
              <div class="grid gap-3 sm:grid-cols-3">
                <div>
                  <label class="app-label" for="ef-settled">Tax settled</label>
                  <input id="ef-settled" type="text" inputmode="decimal" autocomplete="off" class="app-input text-right font-mono" data-testid="tax-settled" placeholder="0.00" [attr.aria-invalid]="amountError(settled(), 'taxSettled', false) ? 'true' : null"
                         [ngModel]="settled()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="set(settled, $event)" />
                  @if (amountError(settled(), 'taxSettled', false); as m) { <p class="app-error" role="alert" data-testid="error-taxSettled">{{ m }}</p> }
                </div>
                <div>
                  <label class="app-label" for="ef-claimed">Tax on purchases claimed back (optional)</label>
                  <input id="ef-claimed" type="text" inputmode="decimal" autocomplete="off" class="app-input text-right font-mono" data-testid="tax-claimed" placeholder="0.00" [attr.aria-invalid]="amountError(claimed(), 'inputTaxClaimed', true) ? 'true' : null"
                         [ngModel]="claimed()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="set(claimed, $event)" />
                  @if (amountError(claimed(), 'inputTaxClaimed', true); as m) { <p class="app-error" role="alert" data-testid="error-inputTaxClaimed">{{ m }}</p> }
                </div>
                <div>
                  <label class="app-label" for="ef-taxpaid">Paid from</label>
                  <select id="ef-taxpaid" class="app-input" data-testid="tax-paid-from" [ngModel]="paidFrom()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="set(paidFrom, $event)">
                    <option value="bank">Bank</option><option value="cash">Cash on hand</option></select>
                  @if (fe('paidFrom'); as m) { <p class="app-error" role="alert" data-testid="error-paidFrom">{{ m }}</p> }
                </div>
              </div>
              <p class="text-sm" role="status" data-testid="tax-summary">{{ taxSummary() }}</p>
            }
            @case ('expense') {
              <div>
                <label class="app-label" for="ef-expense">Expense account</label>
                <zp-search-select inputId="ef-expense" testId="expense-account" noun="expense account" placeholder="Search accounts by code or name" emptyLabel="Choose an account..."
                                  [options]="expenseOptions()" [value]="expenseAccountId()" [error]="fe('expenseAccountId')" (valueChange)="set(expenseAccountId, $event)" />
                @if (expenseOptions().length === 0) { <p class="mt-1 text-xs text-ink/70" data-testid="expense-no-accounts">There are no running-cost accounts to choose from. Ask the owner or an administrator to add one on Chart of Accounts.</p> }
              </div>
              <div class="grid gap-3 sm:grid-cols-3">
                <div>
                  <label class="app-label" for="ef-eamount">Amount, before tax</label>
                  <input id="ef-eamount" type="text" inputmode="decimal" autocomplete="off" class="app-input text-right font-mono" data-testid="entry-amount" placeholder="0.00" [attr.aria-invalid]="amountError(amount(), 'amount', false) ? 'true' : null"
                         [ngModel]="amount()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="set(amount, $event)" />
                  @if (amountError(amount(), 'amount', false); as m) { <p class="app-error" role="alert" data-testid="error-amount">{{ m }}</p> }
                </div>
                <div>
                  <label class="app-label" for="ef-etax">Tax on it (optional)</label>
                  <input id="ef-etax" type="text" inputmode="decimal" autocomplete="off" class="app-input text-right font-mono" data-testid="expense-tax" placeholder="0.00" [attr.aria-invalid]="amountError(tax(), 'tax', true) ? 'true' : null"
                         [ngModel]="tax()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="set(tax, $event)" />
                  @if (amountError(tax(), 'tax', true); as m) { <p class="app-error" role="alert" data-testid="error-tax">{{ m }}</p> }
                </div>
                <div>
                  <label class="app-label" for="ef-epaid">Paid from</label>
                  <select id="ef-epaid" class="app-input" data-testid="expense-paid-from" [ngModel]="paidFrom()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="set(paidFrom, $event)">
                    <option value="bank">Bank</option><option value="cash">Cash on hand</option></select>
                  @if (fe('paidFrom'); as m) { <p class="app-error" role="alert" data-testid="error-paidFrom">{{ m }}</p> }
                </div>
              </div>
              <div>
                <label class="app-label" for="ef-payee">Paid to (optional)</label>
                <input id="ef-payee" class="app-input" maxlength="100" data-testid="expense-payee" [ngModel]="payee()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="set(payee, $event)" />
                @if (fe('payee'); as m) { <p class="app-error" role="alert">{{ m }}</p> }
              </div>
              <p class="text-sm" role="status" data-testid="expense-summary">{{ expenseSummary() }}</p>
            }
            @case ('journal') {
              <div>
                <label class="app-label" for="ef-what">What it is</label>
                <input id="ef-what" class="app-input" maxlength="200" data-testid="journal-what" placeholder="For example: Electricity bill, not yet paid" [attr.aria-invalid]="fe('what') ? 'true' : null"
                       [ngModel]="what()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="set(what, $event)" />
                @if (fe('what'); as m) { <p class="app-error" role="alert" data-testid="error-what">{{ m }}</p> }
              </div>
              <fieldset class="space-y-2">
                <legend class="app-label">Lines</legend>
                @for (line of lines(); track $index; let i = $index) {
                  <div class="grid grid-cols-2 items-start gap-2 sm:grid-cols-[1fr_7rem_7rem_auto]" [attr.data-testid]="'journal-line-' + i">
                    <div class="col-span-2 sm:col-span-1">
                      <zp-search-select [ariaLabel]="'Account of line ' + (i + 1)" [testId]="'journal-account-' + i" noun="account" placeholder="Search accounts by code or name" emptyLabel="Choose an account..."
                                        [options]="journalOptions()" [value]="line.accountId" [error]="fe('lines[' + i + '].accountId')" (valueChange)="setLine(i, { accountId: $event })" />
                    </div>
                    <div>
                      <input type="text" inputmode="decimal" autocomplete="off" class="app-input text-right font-mono" [attr.aria-label]="'Debit of line ' + (i + 1)" [attr.data-testid]="'journal-debit-' + i" placeholder="Debit"
                             [attr.aria-invalid]="lineError(line, i, 'debit') ? 'true' : null" [ngModel]="line.debit" [ngModelOptions]="{ standalone: true }" (ngModelChange)="setLine(i, { debit: $event })" />
                      @if (lineError(line, i, 'debit'); as m) { <p class="app-error" role="alert" [attr.data-testid]="'error-journal-debit-' + i">{{ m }}</p> }
                    </div>
                    <div>
                      <input type="text" inputmode="decimal" autocomplete="off" class="app-input text-right font-mono" [attr.aria-label]="'Credit of line ' + (i + 1)" [attr.data-testid]="'journal-credit-' + i" placeholder="Credit"
                             [attr.aria-invalid]="lineError(line, i, 'credit') ? 'true' : null" [ngModel]="line.credit" [ngModelOptions]="{ standalone: true }" (ngModelChange)="setLine(i, { credit: $event })" />
                      @if (lineError(line, i, 'credit'); as m) { <p class="app-error" role="alert" [attr.data-testid]="'error-journal-credit-' + i">{{ m }}</p> }
                    </div>
                    <button type="button" class="btn-ghost px-2 py-2 text-sm" [attr.data-testid]="'journal-remove-' + i" [disabled]="lines().length < 3" [attr.aria-label]="'Remove line ' + (i + 1)" (click)="removeLine(i)">Remove</button>
                  </div>
                }
                @if (fe('lines'); as m) { <p class="app-error" role="alert" data-testid="error-lines">{{ m }}</p> }
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <button type="button" class="btn-outline px-3 py-2 text-sm" data-testid="journal-add" [disabled]="lines().length >= maxLines" (click)="addLine()">Add a line</button>
                  <p class="text-sm font-medium" role="status" data-testid="journal-totals" [attr.data-balanced]="totals().balanced ? 'yes' : 'no'">{{ totalsText() }}</p>
                </div>
              </fieldset>
            }
          }

          <div class="grid gap-3 sm:grid-cols-[1fr_2fr]">
            <div>
              <label class="app-label" for="ef-ref">Reference (optional)</label>
              <input id="ef-ref" class="app-input" maxlength="60" data-testid="entry-reference" placeholder="Slip or invoice number" [ngModel]="reference()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="set(reference, $event)" />
              @if (fe('reference'); as m) { <p class="app-error" role="alert">{{ m }}</p> }
            </div>
            <div>
              <label class="app-label" for="ef-reason">Why (it is kept with the entry)</label>
              <input id="ef-reason" class="app-input" maxlength="500" data-testid="entry-reason" autocomplete="off" [attr.aria-invalid]="reasonError() ? 'true' : null"
                     [ngModel]="reason()" [ngModelOptions]="{ standalone: true }" (ngModelChange)="set(reason, $event)" />
              @if (reasonError(); as m) { <p class="app-error" role="alert" data-testid="error-reason">{{ m }}</p> }
            </div>
          </div>

          @if (warnings().length > 0) {
            <div class="sys-alert sys-alert-warning space-y-1" role="alert" data-testid="entry-warnings">
              <p class="font-semibold">Check this before it is posted</p>
              <ul class="list-disc space-y-1 pl-5">@for (w of warnings(); track $index) { <li [attr.data-testid]="'entry-warning-' + $index">{{ w }}</li> }</ul>
              <p>If that is right, press <strong>Post anyway</strong>. Changing anything on this form takes these notes away.</p>
            </div>
          }
          @if (problem(); as p) { <p class="sys-alert sys-alert-danger" role="alert" data-testid="entry-problem">{{ p }}</p> }

          <div class="flex justify-end gap-2">
            <button type="button" class="btn-ghost" data-testid="entry-cancel" (click)="close()">Cancel</button>
            <button type="submit" class="btn-primary" data-testid="entry-submit" [disabled]="!canSubmit()">{{ busy() ? 'Posting...' : warnings().length > 0 ? 'Post anyway' : 'Post the entry' }}</button>
          </div>
        </form>
      }
    </zp-dialog>
  `
})
export class LedgerEntryFormComponent {
  private readonly api = inject(LedgerApi);
  private readonly auth = inject(AuthService);
  private readonly branches = inject(BranchContextService);
  private readonly taxRates = inject(TaxRatesApi);

  /** Which form is open; null while it is shut. */
  readonly kind = input<EntryFormKind | null>(null);
  readonly accounts = input.required<readonly LedgerAccountDto[]>();
  readonly lock = input<LedgerLockDto | null>(null);
  readonly closed = output<void>();
  /** An entry was posted (or was already): the entry and the server's own sentence. */
  readonly posted = output<PostedEntry>();

  protected readonly maxLines = MAX_LINES;

  protected readonly date = signal('');
  protected readonly branchId = signal('');
  protected readonly reference = signal('');
  protected readonly reason = signal('');
  protected readonly rows = signal<OpeningRow[]>([{ accountId: '', amount: '' }]);
  protected readonly from = signal<'cash' | 'card' | 'transfer'>('cash');
  protected readonly amount = signal('');
  protected readonly fee = signal('');
  protected readonly settled = signal('');
  /** The account the tax is settled from: empty is Tax collected (the server's default), otherwise one a tax rate keeps its tax in. */
  protected readonly taxAccountId = signal('');
  private readonly rates = signal<readonly TaxRateDto[]>([]);
  protected readonly ratesProblem = signal<string | null>(null);
  protected readonly claimed = signal('');
  protected readonly paidFrom = signal<'cash' | 'bank'>('bank');
  protected readonly expenseAccountId = signal('');
  protected readonly tax = signal('');
  protected readonly payee = signal('');
  protected readonly what = signal('');
  protected readonly lines = signal<JournalLine[]>([{ accountId: '', debit: '', credit: '' }, { accountId: '', debit: '', credit: '' }]);

  protected readonly busy = signal(false);
  protected readonly problem = signal<string | null>(null);
  protected readonly warnings = signal<readonly string[]>([]);
  private readonly fieldErrors = signal<Readonly<Record<string, readonly string[]>>>({});
  /** One id for one entry: kept while the answer may have been lost, renewed when the server says the id belongs to a different entry. */
  private entryId = '';

  protected readonly title = computed(() => TITLES[this.kind() ?? 'journal']);
  protected readonly intro = computed(() => INTROS[this.kind() ?? 'journal']);
  protected readonly allBranches = computed(() => this.auth.session()?.hasAllBranches ?? false);
  protected readonly branchOptions = computed<readonly SelectOption[]>(() => this.branches.branches().map((b) => ({ value: b.id, label: b.name })));
  protected readonly lockedThrough = computed(() => this.lock()?.lockedThroughDate ?? null);
  protected readonly limits = computed(() => entryDays(this.lock()?.latestAllowed ?? null, this.lockedThrough()));

  private readonly byId = computed(() => new Map(this.accounts().map((a) => [a.id, a])));
  /**
   * An account another screen keeps is shown greyed, with the server's own sentence, and cannot be chosen (FND-243): the server refuses a hand entry on it whatever this list shows, and its
   * sentence is still what is shown if it refuses one (a list from a server that does not say who keeps an account offers every account, as it always did).
   */
  private static readonly option = (a: LedgerAccountDto): SelectOption => (a.keptBy
    ? { value: a.id, label: `${a.code} ${a.name}`, description: `${a.type}. ${a.keptByMessage ?? `This account is kept by ${a.keptBy}.`}`, disabled: true }
    : { value: a.id, label: `${a.code} ${a.name}`, description: a.type });
  protected readonly openingOptions = computed<readonly SelectOption[]>(() => this.accounts().filter((a) => a.isActive && (a.type === 'Asset' || a.type === 'Liability')).map(LedgerEntryFormComponent.option));
  protected readonly expenseOptions = computed<readonly SelectOption[]>(() => this.accounts().filter((a) => a.isActive && a.type === 'Expense' && !a.isSystem).map(LedgerEntryFormComponent.option));
  protected readonly journalOptions = computed<readonly SelectOption[]>(() => this.accounts().filter((a) => a.isActive).map(LedgerEntryFormComponent.option));
  /**
   * The accounts a tax payment may settle besides Tax collected: each account that one of the company's tax rates keeps its tax in, once (several rates may share one), with the rates that use it.
   * The server accepts no other account for this entry and says so; a company whose rates have no account of their own is offered nothing to choose.
   */
  protected readonly taxAccountChoices = computed(() => {
    const byAccount = new Map<string, { label: string; rates: string[] }>();
    for (const r of this.rates()) {
      if (!r.outputAccountId) continue;
      const known = this.byId().get(r.outputAccountId);
      const entry = byAccount.get(r.outputAccountId) ?? { label: known ? `${known.code} ${known.name}` : r.outputAccountName ?? 'An account of a rate', rates: [] };
      entry.rates.push(r.name);
      byAccount.set(r.outputAccountId, entry);
    }
    return [...byAccount].map(([id, e]) => ({ id, label: e.label, rates: e.rates.join(', ') }));
  });
  private readonly taxAccountLabel = computed(() => this.taxAccountChoices().find((c) => c.id === this.taxAccountId())?.label ?? null);

  /** The form's own check of the day first (the lock and today, from the server's last answer); the server's sentence when it refused a day the form had let through (the lock was moved meanwhile). */
  protected readonly dateError = computed(() => (this.date() === '' ? null : dayProblem(this.date(), this.limits(), this.lockedThrough())) ?? this.fe('date'));
  protected readonly dateHint = computed(() => {
    const through = this.lockedThrough();
    return through ? `The books are closed through ${through}: choose a later day, up to today.` : 'Any day up to today.';
  });
  protected readonly reasonError = computed(() => {
    const r = this.reason().trim();
    return this.fe('reason') ?? (r.length > 0 && r.length < 5 ? 'Say why, in at least 5 characters.' : null);
  });

  protected readonly totals = computed(() => journalTotals(this.lines()));
  protected readonly totalsText = computed(() => {
    const t = this.totals();
    const head = `Debits ${formatCents(t.debit)}, credits ${formatCents(t.credit)}`;
    if (t.debit === 0 && t.credit === 0) return head;
    return t.balanced ? `${head}. In balance.` : `${head}. Not in balance yet: the difference is ${formatCents(Math.abs(t.difference))}.`;
  });

  protected readonly openingSummary = computed(() => {
    let assets = 0;
    let liabilities = 0;
    for (const r of this.rows()) {
      const a = parseAmount(r.amount);
      const type = this.byId().get(r.accountId)?.type;
      if (a.kind !== 'ok') continue;
      if (type === 'Asset') assets += a.cents; else if (type === 'Liability') liabilities += a.cents;
    }
    const left = assets - liabilities;
    const side = left > 0 ? `${formatCents(left)} goes to Opening balances as a credit` : left < 0 ? `${formatCents(-left)} goes to Opening balances as a debit` : 'nothing goes to Opening balances';
    return `The company has ${formatCents(assets)} and owes ${formatCents(liabilities)}: ${side}.`;
  });

  protected readonly depositSummary = computed(() => {
    const a = parseAmount(this.amount());
    const f = parseAmount(this.fee());
    if (a.kind !== 'ok') return 'The bank receives the amount banked less its fee.';
    const fee = f.kind === 'ok' ? f.cents : 0;
    return fee >= a.cents ? 'The fee must be less than the amount banked.' : `The bank receives ${formatCents(a.cents - fee)}${fee > 0 ? ` and ${formatCents(fee)} is booked as bank and card charges` : ''}.`;
  });

  protected readonly taxSummary = computed(() => {
    const s = parseAmount(this.settled());
    const c = parseAmount(this.claimed());
    if (s.kind !== 'ok') return 'The money paid is the tax settled less the tax claimed back.';
    const claimed = c.kind === 'ok' ? c.cents : 0;
    const account = this.taxAccountLabel();
    return claimed > s.cents ? 'The tax claimed back cannot be more than the tax settled.' : `Money paid from ${this.paidFrom() === 'cash' ? 'cash' : 'the bank'}: ${formatCents(s.cents - claimed)}.${account ? ` The tax is taken off ${account}.` : ''}`;
  });

  protected readonly expenseSummary = computed(() => {
    const a = parseAmount(this.amount());
    const t = parseAmount(this.tax());
    if (a.kind !== 'ok') return 'Paid in all: the amount plus its tax.';
    return `Paid in all: ${formatCents(a.cents + (t.kind === 'ok' ? t.cents : 0))}.`;
  });

  protected readonly canSubmit = computed(() => {
    const k = this.kind();
    if (!k || this.busy()) return false;
    if (this.date() === '' || this.dateError() || this.reason().trim().length < 5) return false;
    if (!this.allBranches() && this.branchId() === '') return false;
    const ok = (text: string, mayBeZero = false): boolean => { const a = parseAmount(text); return a.kind === 'ok' && (mayBeZero || a.cents > 0); };
    const optional = (text: string): boolean => text.trim() === '' || ok(text, true);
    switch (k) {
      case 'opening': {
        const rows = this.rows();
        const ids = rows.map((r) => r.accountId);
        return rows.length > 0 && rows.every((r) => r.accountId !== '' && ok(r.amount)) && new Set(ids).size === ids.length;
      }
      case 'deposit': {
        const a = parseAmount(this.amount());
        const f = parseAmount(this.fee());
        return a.kind === 'ok' && a.cents > 0 && optional(this.fee()) && !(f.kind === 'ok' && f.cents >= a.cents);
      }
      case 'tax': {
        const s = parseAmount(this.settled());
        const c = parseAmount(this.claimed());
        return s.kind === 'ok' && s.cents > 0 && optional(this.claimed()) && !(c.kind === 'ok' && c.cents > s.cents);
      }
      case 'expense':
        return this.expenseAccountId() !== '' && ok(this.amount()) && optional(this.tax());
      case 'journal': {
        const lines = this.lines();
        return this.what().trim().length >= 3 && lines.length >= 2 && lines.every((l) => l.accountId !== '' && this.sideOk(l));
      }
    }
  });

  constructor() {
    effect(() => {
      const k = this.kind();
      untracked(() => { if (k) this.reset(); if (k === 'tax') void this.readRateAccounts(); });
    });
  }

  /** The tax rates are read each time the Pay tax form opens (an account may have been given to a rate since the last time). Not being able to read them does not stop the entry: it settles Tax collected, and says so. */
  private async readRateAccounts(): Promise<void> {
    this.ratesProblem.set(null);
    try {
      this.rates.set(await firstValueFrom(this.taxRates.list()));
    } catch {
      this.rates.set([]);
      this.ratesProblem.set('The accounts that your tax rates keep their tax in could not be read, so this entry settles Tax collected. Close this window and open it again to try once more.');
    }
  }

  /** The server's own words for a field, or nothing. */
  protected fe(name: string): string | null { return this.fieldErrors()[name]?.[0] ?? null; }

  /** A field changed: the notes that came back before no longer apply, and a refusal that named this field is stale. */
  protected set<T>(field: { set(value: T): void }, value: T): void {
    field.set(value);
    this.edited();
  }

  private edited(): void {
    this.warnings.set([]);
    this.problem.set(null);
    this.fieldErrors.set({});
  }

  protected amountError(text: string, field: string, mayBeZero: boolean): string | null {
    const a = parseAmount(text);
    if (a.kind === 'bad') return a.why;
    if (a.kind === 'ok' && !mayBeZero && a.cents === 0) return 'Enter an amount greater than zero.';
    return this.fe(field);
  }

  protected rowAmountError(text: string, i: number): string | null {
    const a = parseAmount(text);
    if (a.kind === 'bad') return a.why;
    if (a.kind === 'ok' && a.cents === 0) return 'Enter an amount greater than zero.';
    return this.fe(`rows[${i}].amount`);
  }

  /** A journal line carries one side only. Its own words come first; the server's after a refusal. */
  protected lineError(l: JournalLine, i: number, side: 'debit' | 'credit'): string | null {
    const mine = parseAmount(side === 'debit' ? l.debit : l.credit);
    const other = parseAmount(side === 'debit' ? l.credit : l.debit);
    if (mine.kind === 'bad') return mine.why;
    if (mine.kind === 'ok' && mine.cents > 0 && other.kind === 'ok' && other.cents > 0) return 'A line is a debit or a credit, not both.';
    return this.fe(`lines[${i}].${side}`);
  }

  private sideOk(l: JournalLine): boolean {
    const d: Amount = parseAmount(l.debit);
    const c: Amount = parseAmount(l.credit);
    if (d.kind === 'bad' || c.kind === 'bad') return false;
    const debit = d.kind === 'ok' ? d.cents : 0;
    const credit = c.kind === 'ok' ? c.cents : 0;
    return (debit > 0) !== (credit > 0);
  }

  protected sideOf(accountId: string): string {
    const a = this.byId().get(accountId);
    return a?.type === 'Asset' ? 'What the company has' : a?.type === 'Liability' ? 'What the company owes' : '';
  }

  protected setRow(i: number, patch: Partial<OpeningRow>): void { this.rows.update((r) => r.map((x, n) => (n === i ? { ...x, ...patch } : x))); this.edited(); }
  protected addRow(): void { this.rows.update((r) => [...r, { accountId: '', amount: '' }]); this.edited(); }
  protected removeRow(i: number): void { this.rows.update((r) => (r.length > 1 ? r.filter((_, n) => n !== i) : r)); this.edited(); }
  protected setLine(i: number, patch: Partial<JournalLine>): void { this.lines.update((r) => r.map((x, n) => (n === i ? { ...x, ...patch } : x))); this.edited(); }
  protected addLine(): void { this.lines.update((r) => (r.length < MAX_LINES ? [...r, { accountId: '', debit: '', credit: '' }] : r)); this.edited(); }
  protected removeLine(i: number): void { this.lines.update((r) => (r.length > 2 ? r.filter((_, n) => n !== i) : r)); this.edited(); }

  protected close(): void { this.closed.emit(); }

  private reset(): void {
    this.entryId = crypto.randomUUID();
    this.date.set(this.limits().today ?? '');
    this.branchId.set(this.allBranches() ? '' : this.branches.activeId() ?? '');
    this.reference.set('');
    this.reason.set('');
    this.rows.set([{ accountId: '', amount: '' }]);
    this.from.set('cash');
    this.amount.set('');
    this.fee.set('');
    this.settled.set('');
    this.taxAccountId.set('');
    this.claimed.set('');
    this.paidFrom.set('bank');
    this.expenseAccountId.set('');
    this.tax.set('');
    this.payee.set('');
    this.what.set('');
    this.lines.set([{ accountId: '', debit: '', credit: '' }, { accountId: '', debit: '', credit: '' }]);
    this.busy.set(false);
    this.problem.set(null);
    this.warnings.set([]);
    this.fieldErrors.set({});
  }

  protected async submit(): Promise<void> {
    const k = this.kind();
    if (!k || !this.canSubmit()) return;
    this.busy.set(true);
    this.problem.set(null);
    this.fieldErrors.set({});
    // Sent again after the warnings were read: the same entry, now with the person's yes.
    const confirmWarnings = this.warnings().length > 0;
    try {
      const result = await firstValueFrom(this.call(k, confirmWarnings));
      this.posted.emit(result);
    } catch (err) {
      const e = toApiError(err);
      if (e.status === 0) {
        // The answer may have been lost after the server posted it: the same id goes again, so a repeat is the same entry and is posted once.
        this.problem.set(`${e.message} Trying again is safe: the entry is posted once.`);
      } else if (e.status === 400 && (e.fieldErrors['confirm']?.length ?? 0) > 0) {
        this.warnings.set([...e.fieldErrors['confirm']!]);
      } else {
        this.fieldErrors.set(e.fieldErrors);
        const unplaced = Object.entries(e.fieldErrors).filter(([key]) => !DRAWN.test(key)).flatMap(([, messages]) => messages);
        const placed = Object.keys(e.fieldErrors).length > 0 && unplaced.length === 0;
        this.problem.set(unplaced.length > 0 ? unplaced.join(' ') : placed ? null : e.message);
        if (e.status === 409) {
          // The server knows this id for a different entry (an earlier try of this form that was posted, then changed): say so, and use a new id for what is on screen.
          this.problem.set(`${e.message} An earlier try of this form may already be in the list of entries: look there before you post it again.`);
          this.entryId = crypto.randomUUID();
        }
      }
    } finally {
      this.busy.set(false);
    }
  }

  /** The request for the form that is open. Amounts are read from what was typed into whole cents, so what the server gets is exactly what the person typed. */
  private call(k: EntryFormKind, confirmWarnings: boolean) {
    const base = { id: this.entryId, date: this.date(), branchId: this.branchId() || null, reference: this.reference().trim() || null, reason: this.reason().trim() };
    const money = (text: string): number => { const a = parseAmount(text); return a.kind === 'ok' ? toNumber(a.cents) : 0; };
    const optionalMoney = (text: string): number | null => (text.trim() === '' ? null : money(text));
    switch (k) {
      case 'opening': return this.api.postOpening({ ...base, rows: this.rows().map((r) => ({ accountId: r.accountId, amount: money(r.amount) })), confirmWarnings });
      case 'deposit': return this.api.postDeposit({ ...base, from: this.from(), amount: money(this.amount()), fee: optionalMoney(this.fee()), confirmWarnings });
      case 'tax': return this.api.postTax({ ...base, taxAccountId: this.taxAccountId() || null, taxSettled: money(this.settled()), inputTaxClaimed: optionalMoney(this.claimed()), paidFrom: this.paidFrom(), confirmWarnings });
      case 'expense': return this.api.postExpense({ ...base, expenseAccountId: this.expenseAccountId(), amount: money(this.amount()), tax: optionalMoney(this.tax()), paidFrom: this.paidFrom(), payee: this.payee().trim() || null, confirmWarnings });
      case 'journal': return this.api.postJournal({ ...base, what: this.what().trim(), lines: this.lines().map((l) => ({ accountId: l.accountId, debit: money(l.debit), credit: money(l.credit) })) });
    }
  }
}
