import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiEnvelope } from '../models/api.model';
import { PagedResult } from '../models/staff.model';
import { unwrap, unwrapWithMessage } from './api.util';

export type LedgerAccountType = 'Asset' | 'Liability' | 'Equity' | 'Income' | 'Expense';

export const LEDGER_ACCOUNT_TYPES: readonly { value: LedgerAccountType; label: string; hint: string }[] = [
  { value: 'Asset', label: 'Asset', hint: 'What the company has: cash, bank, stock.' },
  { value: 'Liability', label: 'Liability', hint: 'What the company owes: suppliers, tax, tips.' },
  { value: 'Equity', label: 'Equity', hint: 'Opening balances and the owner’s stake.' },
  { value: 'Income', label: 'Income', hint: 'Sales.' },
  { value: 'Expense', label: 'Expense', hint: 'Cost of goods sold, losses and other costs.' }
];

export interface LedgerAccountDto {
  id: string;
  code: string;
  name: string;
  type: LedgerAccountType;
  description: string | null;
  isActive: boolean;
  /** The system posts to this account itself: it cannot be switched off or change kind. */
  isSystem: boolean;
  /**
   * Who keeps this account when an entry typed by hand cannot use it ("Stock", "the Tips register", "the system"); null for an ordinary account. A server that does not send it (an older one)
   * means none: the server refuses a hand entry on such an account whatever a list shows, and its sentence is what is then shown (FND-243).
   */
  keptBy?: string | null;
  /** The server's own sentence for a hand entry on this account ("This account is kept by Stock. Change it there."); null when `keptBy` is. */
  keptByMessage?: string | null;
  /** Its balance today, the natural way round for its kind. */
  balance: number;
  rowVersion: string;
}

/** An account as the pick-lists on the stock card and the stock group need it. */
export interface LedgerAccountOptionDto { id: string; code: string; name: string; type: LedgerAccountType; isDefaultSales: boolean; isDefaultStock: boolean }

export interface SaveLedgerAccountRequest { code: string; name: string; type: LedgerAccountType; description: string | null; isActive: boolean; rowVersion?: string | null }

/** Where the ledger stands (mirrors `LedgerStatusDto`). Reading it posts nothing. `lockedThroughDate` is a company day, `yyyy-MM-dd`. */
export interface LedgerStatusDto { caughtUp: boolean; lastSyncedAtUtc: string | null; journalCount: number; posted: number; lockedThroughDate: string | null }

// ---- The period lock (mirrors `LedgerLockDto`) ------------------------------------------------------------------------------------------------

export interface LedgerLockChangeDto { changedAtUtc: string; byName: string; previousDate: string | null; newDate: string | null; reason: string }

export interface LedgerLockDto {
  lockedThroughDate: string | null;
  lockedAtUtc: string | null;
  byName: string | null;
  reason: string | null;
  /** False while past activity is still being posted. Closing further brings it up to date first, so this is a hint, not a refusal. */
  caughtUp: boolean;
  /** Yesterday on the company's calendar: the latest day the books can be closed through. */
  latestAllowed: string;
  history: LedgerLockChangeDto[];
}

export interface SetLedgerLockRequest { date: string | null; reason: string }

// ---- Entries typed by hand (mirrors `JournalEntryDto` and the request classes of ZestPoint.Data/ViewModel/LedgerModels.cs) --------------------

export type LedgerEntryKind = 'opening' | 'deposit' | 'tax' | 'expense' | 'journal' | 'reversal';
export type LedgerEntryStatus = 'live' | 'reversed' | 'reversal';

export const LEDGER_ENTRY_KINDS: readonly { value: LedgerEntryKind; label: string }[] = [
  { value: 'opening', label: 'Opening balances' },
  { value: 'deposit', label: 'Bank deposit' },
  { value: 'tax', label: 'Tax paid' },
  { value: 'expense', label: 'Expense' },
  { value: 'journal', label: 'Journal' },
  { value: 'reversal', label: 'Reversal' }
];

export interface JournalEntryLineDto { accountId: string; code: string; name: string; debit: number; credit: number }

export interface JournalEntryDto {
  id: string;
  number: number;
  /** The company day it is dated, `yyyy-MM-dd`. */
  date: string;
  kind: LedgerEntryKind;
  what: string;
  reason: string | null;
  reference: string | null;
  amount: number;
  branchId: string | null;
  branchName: string | null;
  postedByName: string | null;
  postedAtUtc: string;
  status: LedgerEntryStatus;
  reversesNumber: number | null;
  reversedByNumber: number | null;
  lines: JournalEntryLineDto[];
}

export interface LedgerEntryQuery { kind?: LedgerEntryKind; from?: string; to?: string; status?: LedgerEntryStatus; page?: number; pageSize?: number }

/** What every entry carries. `id` is a new Guid for each entry the person means to make: sending it again never posts a second one. */
interface HandEntryBase { id: string; date: string; branchId: string | null; reference: string | null; reason: string }

export interface OpeningBalancesBody extends HandEntryBase { rows: { accountId: string; amount: number }[]; confirmWarnings: boolean }
export interface BankDepositBody extends HandEntryBase { from: 'cash' | 'card' | 'transfer'; amount: number; fee: number | null; confirmWarnings: boolean }
/** `taxAccountId`: the account the tax is settled from. Null settles Tax collected (the server's default); the server also accepts an account that one of the company's tax rates keeps its tax in (FND-262). */
export interface TaxPaymentBody extends HandEntryBase { taxAccountId: string | null; taxSettled: number; inputTaxClaimed: number | null; paidFrom: 'cash' | 'bank'; confirmWarnings: boolean }
export interface ExpenseBody extends HandEntryBase { expenseAccountId: string; amount: number; tax: number | null; paidFrom: 'cash' | 'bank'; payee: string | null; confirmWarnings: boolean }
export interface JournalBody extends HandEntryBase { what: string; lines: { accountId: string; debit: number; credit: number }[] }
export interface ReverseBody { id: string; date: string | null; reason: string }

/**
 * The Tips register's own request (the same one `TipsApi.create` sends), reached from the ledger by a shortcut for people who hold both rights. `id` is required: a new Guid for each payout, kept across
 * a lost answer, so that sending it again pays once and answers "That payout was already recorded.".
 */
export interface TipPayoutBody { id: string; branchId: string; kind: 'Staff'; membershipId: string; beneficiary: null; amount: number; paidOn: string; method: 'Cash' | 'Bank' | 'Other'; reference: string | null; note: string | null }

/** What the Tips register answers (the fields the ledger screen shows). */
export interface TipPayoutResult { id: string; number: number; branchName: string; staffName: string | null; amount: number; paidOn: string }

/** The recorded payout and the server's own sentence ("Recorded.", or "That payout was already recorded." for a repeat). */
export interface PaidTips { readonly payout: TipPayoutResult; readonly message: string | null }

/** The result of a post and the server's own sentence: a replay answers 200 with "That entry was already posted." and the screen shows it. */
export interface PostedEntry { readonly entry: JournalEntryDto; readonly message: string | null }

@Injectable({ providedIn: 'root' })
export class LedgerApi {
  private readonly http = inject(HttpClient);

  accounts(includeInactive = false): Observable<LedgerAccountDto[]> {
    return this.http.get<ApiEnvelope<LedgerAccountDto[]>>('/api/v1/ledger/accounts', { params: { includeInactive } }).pipe(unwrap());
  }

  saveAccount(id: string | null, body: SaveLedgerAccountRequest): Observable<LedgerAccountDto> {
    return id
      ? this.http.put<ApiEnvelope<LedgerAccountDto>>(`/api/v1/ledger/accounts/${id}`, body).pipe(unwrap())
      : this.http.post<ApiEnvelope<LedgerAccountDto>>('/api/v1/ledger/accounts', body).pipe(unwrap());
  }

  /** Posts whatever has happened since the ledger was last brought up to date, including history not posted yet. ZestPoint also does this by itself every few minutes. */
  sync(): Observable<LedgerStatusDto> {
    return this.http.post<ApiEnvelope<LedgerStatusDto>>('/api/v1/ledger/accounts/sync', {}).pipe(unwrap());
  }

  /** Where the ledger stands: posted up to when, caught up or not, closed through which day. Read only. */
  status(): Observable<LedgerStatusDto> {
    return this.http.get<ApiEnvelope<LedgerStatusDto>>('/api/v1/ledger/accounts/status').pipe(unwrap());
  }

  /** The accounts a stock card or a stock group can be pointed at (needs only the right to see inventory). */
  options(): Observable<LedgerAccountOptionDto[]> {
    return this.http.get<ApiEnvelope<LedgerAccountOptionDto[]>>('/api/v1/inventory/account-options').pipe(unwrap());
  }

  // ---- The period lock ----

  lock(): Observable<LedgerLockDto> {
    return this.http.get<ApiEnvelope<LedgerLockDto>>('/api/v1/ledger/lock').pipe(unwrap());
  }

  /** Closes the books through a date, or (no date) opens them completely. The server decides who may: anyone who may post and works at every branch can close, only the owner can open again. */
  setLock(body: SetLedgerLockRequest): Observable<LedgerLockDto> {
    return this.http.put<ApiEnvelope<LedgerLockDto>>('/api/v1/ledger/lock', body).pipe(unwrap());
  }

  // ---- Entries typed by hand ----

  entries(q: LedgerEntryQuery): Observable<PagedResult<JournalEntryDto>> {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== '') params = params.set(k, String(v));
    return this.http.get<ApiEnvelope<PagedResult<JournalEntryDto>>>('/api/v1/ledger/entries', { params }).pipe(unwrap());
  }

  entry(id: string): Observable<JournalEntryDto> {
    return this.http.get<ApiEnvelope<JournalEntryDto>>(`/api/v1/ledger/entries/${id}`).pipe(unwrap());
  }

  postOpening(body: OpeningBalancesBody): Observable<PostedEntry> { return this.post('opening-balances', body); }
  postDeposit(body: BankDepositBody): Observable<PostedEntry> { return this.post('bank-deposit', body); }
  postTax(body: TaxPaymentBody): Observable<PostedEntry> { return this.post('tax-payment', body); }
  postExpense(body: ExpenseBody): Observable<PostedEntry> { return this.post('expense', body); }
  postJournal(body: JournalBody): Observable<PostedEntry> { return this.post('journal', body); }

  /** Undoes an entry typed by hand with a mirror entry, once. `id` is the reversal's own Guid. */
  reverse(entryId: string, body: ReverseBody): Observable<PostedEntry> { return this.post(`${entryId}/reverse`, body); }

  /** The Tips register's own payout, for someone who holds both `ledger.post` and the tips right. The ledger posts it from the register by itself, like any other tips payout. */
  payOutTips(body: TipPayoutBody): Observable<PaidTips> {
    return this.http.post<ApiEnvelope<TipPayoutResult>>('/api/v1/ledger/entries/tip-payout', body).pipe(unwrapWithMessage(), map((r) => ({ payout: r.result, message: r.message })));
  }

  private post(path: string, body: object): Observable<PostedEntry> {
    return this.http.post<ApiEnvelope<JournalEntryDto>>(`/api/v1/ledger/entries/${path}`, body).pipe(unwrapWithMessage(), map((r) => ({ entry: r.result, message: r.message })));
  }
}
