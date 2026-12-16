import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { itemDiscountOf, itemDiscountPerUnit, lineKey, percentOf2, recalculate, round2, sum2, times2 } from '../offline/order-calc';
import { lineTaxFor } from '../offline/till-tax';
import {
  CategoryDto, CompanySettingsDto, LocalOrder, OrderDto, OrderKind, OrderLineDto, PayRequest, PaymentMethod, ProductDto, SellingUnitDto, VoidAuthorizer
} from '../models/ops.model';
import { BranchRoundingDto, STANDARD_BRANCH_ROUNDING } from '../models/tax.model';
import { ApiError, toApiError } from './api.util';
import { AuthService } from './auth.service';
import { BranchContextService } from './branch-context.service';
import { LocalOrderRow, OfflineDbService } from './offline-db.service';
import { CatalogApi, OperationSettingsApi, OrdersApi } from './ops.services';
import { SessionScope } from './session-scope.service';
import { BranchesApiService } from './staff.services';
import { SyncAgentService } from './sync-agent.service';

/** One row of the open-bills list: server bills plus bills that only exist on this device so far. */
export interface OpenBill {
  id: string;
  number: number;
  numberPending: boolean;
  label: string | null;
  tableLabel: string | null;
  kind: OrderKind;
  status: string;
  total: number;
  balance: number;
  itemCount: number;
  pendingSync: boolean;
}

// A gift card's code is in the one answer that issued it and is never stored on the device.
const fromServer = (o: OrderDto): LocalOrder => ({ ...o, issuedGiftCards: null, pendingSync: false, numberPending: false });

/**
 * Offline-first POS state. Every sale-floor change (open a bill, add or change items, send, discount, tip, take cash, request a
 * void) is applied to the bill on screen immediately AND appended to a durable queue that syncs idempotently. The server then
 * recomputes the totals and its answer replaces the local figures. Card and transfer payments, splits, merges, refunds and
 * receipts need the server and say so.
 *
 * Everything held here belongs to the signed-in person and company: the catalogue and settings (a company's), the open-bills list and the bill on
 * screen (a person's). All of it is dropped the moment anyone else signs in (or out) on the same page (`SessionScope`), and an answer to a read
 * made for the last person is thrown away, so the next person never sees the last one's till. What is on the device (the queue of unsynced
 * operations, the stored bills and the cached lookups, all keyed by company and person) is left alone: nothing unsynced is lost by signing out.
 */
/** How often an open till reads the catalogue again, and the shortest gap between two reads: a window that is focused again and again must not ask each time (FND-105.4). */
const CATALOG_REFRESH_MS = 5 * 60_000;
const CATALOG_MIN_GAP_MS = 30_000;
/** The catalogue is read in pages of this many items (the server's most) until every one the branch sells has come (FND-233); a safety stop keeps a server that never says it is done from being asked for ever. */
const CATALOG_PAGE_SIZE = 500;
const CATALOG_MAX_PAGES = 200;

export type CatalogStatus = 'loading' | 'ready' | 'failed';

/** Quantities are kept to three decimals, like the server. */
const round3 = (value: number): number => Math.round(value * 1000) / 1000;

@Injectable({ providedIn: 'root' })
export class PosStore {
  private readonly auth = inject(AuthService);
  private readonly db = inject(OfflineDbService);
  private readonly sync = inject(SyncAgentService);
  private readonly catalogApi = inject(CatalogApi);
  private readonly ordersApi = inject(OrdersApi);
  private readonly settingsApi = inject(OperationSettingsApi);
  private readonly branchesApi = inject(BranchesApiService);
  private readonly branchContext = inject(BranchContextService);
  private readonly scope = inject(SessionScope);

  private readonly _products = signal<readonly ProductDto[]>([]);
  private readonly _categories = signal<readonly CategoryDto[]>([]);
  private readonly _settings = signal<CompanySettingsDto | null>(null);
  private readonly _rounding = signal<BranchRoundingDto | null>(null);
  private readonly _bills = signal<readonly OpenBill[]>([]);
  private readonly _current = signal<LocalOrder | null>(null);
  private readonly _catalogOffline = signal(false);
  private readonly _catalogStatus = signal<CatalogStatus>('loading');
  private readonly _catalogProblem = signal<string | null>(null);
  private readonly _billsProblem = signal<string | null>(null);

  readonly products = this._products.asReadonly();
  readonly categories = this._categories.asReadonly();
  readonly settings = this._settings.asReadonly();
  /** How the branch the till is at rounds tax and the bill's total, as the server last said (or the device's copy); a new bill takes it when it opens. Null until a branch's rule has been read. */
  readonly rounding = this._rounding.asReadonly();
  readonly bills = this._bills.asReadonly();
  readonly current = this._current.asReadonly();
  /** True when the catalogue on screen came from the device cache, not the server. */
  readonly catalogFromCache = this._catalogOffline.asReadonly();
  /** Whether the first answer to the catalogue read has come: `loading` until the server (or, with no connection, the device's saved copy) has answered, `failed` when it could not be read and nothing is saved on the device (FND-305). */
  readonly catalogStatus = this._catalogStatus.asReadonly();
  /** Why the catalogue could not be read, in words for the person; set only while `catalogStatus` is `failed`. */
  readonly catalogProblem = this._catalogProblem.asReadonly();
  /** Why the list of open bills could not be read when the cause was not a lost connection (a server fault, a refusal); null otherwise. The list is left as it was and says so above it (FND-311). */
  readonly billsProblem = this._billsProblem.asReadonly();
  readonly currency = computed(() => this._current()?.currencyCode ?? this._settings()?.currencyCode ?? 'USD');

  private branchId: string | null = null;
  /** When the catalogue was last asked for and whether a read is on its way: the periodic reload never overlaps one or follows one too closely. */
  private catalogAskedAt = 0;
  private catalogReading = false;
  /**
   * How many changes have been made to each bill on this device. What the server says about a bill is a picture of the bill at the moment it was
   * read: an answer to a read that began before the latest change is older than the screen, and must not replace it (FND-180). Every read of a bill
   * notes this number before it asks and drops its answer if the number has gone up since; the change's own sync brings a newer answer.
   */
  private readonly edits = new Map<string, number>();
  private editsOf(orderId: string): number { return this.edits.get(orderId) ?? 0; }

  constructor() {
    // When the server confirms changes to an order, take its figures.
    this.sync.orderTouched.subscribe((id) => void this.reconcile(id));
    this.sync.flushed.subscribe(() => void this.refreshBills());
    this.scope.register('PosStore', () => this.forget());
  }

  /** Back to the state at start-up, for whoever signs in next. */
  private forget(): void {
    this._products.set([]);
    this._categories.set([]);
    this._settings.set(null);
    this._rounding.set(null);
    this._bills.set([]);
    this._current.set(null);
    this._catalogOffline.set(false);
    this._catalogStatus.set('loading');
    this._catalogProblem.set(null);
    this._billsProblem.set(null);
    this.branchId = null;
    this.catalogAskedAt = 0;
    this.catalogReading = false;
    this.edits.clear();
    this.editing = Promise.resolve();
  }

  private get tenantId(): string {
    const t = this.auth.tenantId();
    if (!t) throw new Error('Sign in first.');
    return t;
  }

  // ---- Catalogue and settings --------------------------------------------------------------------

  /**
   * Reads the catalogue and the settings for the branch. `background` is the till reading them again by itself while it is open (`keepCatalogFresh`): a read that
   * fails then leaves what is on screen as it is, instead of swapping it for the device's copy and saying the catalogue is from the device. It never touches a bill,
   * so what the person has just tapped (the edit counting of FND-180) is not affected by when the answer arrives.
   */
  async loadCatalog(branchId: string, background = false): Promise<void> {
    this.branchId = branchId;
    const tenant = this.tenantId;
    const generation = this.scope.generation;
    this.catalogAskedAt = Date.now();
    this.catalogReading = true;
    if (!background) this._catalogStatus.set('loading');
    try {
      const [products, categories, settings, branches] = await Promise.all([
        this.readAllProducts(branchId),
        firstValueFrom(this.catalogApi.categories()),
        firstValueFrom(this.settingsApi.get()),
        firstValueFrom(this.branchesApi.list())
      ]);
      if (!this.scope.isCurrent(generation)) return;   // someone else signed in while this was loading: it is not their catalogue
      if (this.branchId !== branchId) return;          // the till moved to another branch while this was loading: it is not that branch's catalogue
      // A server that does not say how the branch rounds (an older one) leaves the till on the standard rule, as it always was.
      const rounding = branches.find((b) => b.id === branchId)?.rounding ?? STANDARD_BRANCH_ROUNDING;
      this._products.set(products);
      this._categories.set(categories.filter((c) => c.isActive));
      this._settings.set(settings);
      this._rounding.set(rounding);
      this._catalogOffline.set(false);
      this._catalogStatus.set('ready');
      this._catalogProblem.set(null);
      await Promise.all([
        this.db.cache(`${tenant}:products`, products),
        this.db.cache(`${tenant}:categories`, categories),
        this.db.cache(`${tenant}:settings`, settings),
        this.db.cache(`${tenant}:rounding:${branchId}`, rounding)
      ]);
    } catch (err) {
      if (toApiError(err).status === 0) this.sync.markOffline();
      if (background) {
        if (toApiError(err).status !== 0) console.error('PosStore: the catalogue could not be read again; the one on screen is kept.', err);
        return;
      }
      const [products, categories, settings, rounding] = await Promise.all([
        this.db.cached<ProductDto[]>(`${tenant}:products`), this.db.cached<CategoryDto[]>(`${tenant}:categories`), this.db.cached<CompanySettingsDto>(`${tenant}:settings`),
        this.db.cached<BranchRoundingDto>(`${tenant}:rounding:${branchId}`)
      ]);
      if (!this.scope.isCurrent(generation)) return;
      this._products.set(products ?? []);
      this._categories.set((categories ?? []).filter((c) => c.isActive));
      this._settings.set(settings);
      // Offline: the rule the device last read for this branch, else the one in the branch list it kept at sign-in, else the standard rule.
      this._rounding.set(rounding ?? this.branchContext.branches().find((b) => b.id === branchId)?.rounding ?? null);
      if (products === null) {
        // The read failed and the device has no saved copy: there is no catalogue to show, and the person is told why instead of a grid that says nothing matches (FND-305).
        const e = toApiError(err);
        this._catalogOffline.set(false);
        this._catalogProblem.set(e.status === 0
          ? 'The items could not be read: there is no connection to the server, and this device holds no saved copy of them yet.'
          : `The items could not be read: ${e.message}`);
        this._catalogStatus.set('failed');
      } else {
        this._catalogOffline.set(true);
        this._catalogStatus.set('ready');
        this._catalogProblem.set(null);
      }
    } finally {
      if (this.scope.isCurrent(generation)) this.catalogReading = false;
    }
  }

  /**
   * Every item the branch sells, read page by page (`catalog/products?branchId&activeOnly=true&page=N&pageSize=500`) until the items collected reach the `total` the server gave, so a shop with more than 500
   * items can sell the 501st (FND-233: the till read one page of 500 and stopped). The server's order is the name and then the id, so a page never repeats or drops an item; an item met twice (one added while the
   * pages were being read) is kept once. A page that fails fails the whole read: half a catalogue is never shown or saved as if it were all of it.
   */
  private async readAllProducts(branchId: string): Promise<ProductDto[]> {
    const collected = new Map<string, ProductDto>();
    for (let page = 1; page <= CATALOG_MAX_PAGES; page++) {
      const answer = await firstValueFrom(this.catalogApi.products({ branchId, activeOnly: true, page, pageSize: CATALOG_PAGE_SIZE }));
      for (const p of answer.items) collected.set(p.id, p);
      if (answer.items.length === 0 || collected.size >= answer.total) break;
    }
    return [...collected.values()];
  }

  /**
   * An item whose barcode is not among those read: the server is asked (`catalog/products/barcode/{code}?branchId`), because an item made a moment ago on another screen is not in what this till read yet.
   * What it finds is added to what the till shows and sells, so it can be tapped and added to again; the next full read holds it anyway. The server's answer that no item has that barcode (404), or that the branch does not sell it, and a lost
   * connection are thrown as they are, for the till to word. Null only when the person signed out or moved to another branch while it was asked.
   */
  async productByBarcode(code: string): Promise<ProductDto | null> {
    const branchId = this.branchId;
    const generation = this.scope.generation;
    try {
      const found = await firstValueFrom(this.catalogApi.byBarcode(code, branchId ?? undefined));
      if (!this.scope.isCurrent(generation) || this.branchId !== branchId) return null;
      if (!this._products().some((p) => p.id === found.id)) this._products.update((list) => [...list, found]);
      return found;
    } catch (err) {
      if (toApiError(err).status === 0) this.sync.markOffline();
      throw err;
    }
  }

  /**
   * An open till reads the catalogue again every five minutes while it is online, and when the window is focused again or the tab comes back to the front (not more often than
   * every thirty seconds), so a price changed elsewhere reaches the tile without a reload (FND-105.4). Returns the function that stops it; the till calls it when it closes.
   */
  keepCatalogFresh(): () => void {
    const refresh = (): void => { void this.refreshCatalog(); };
    const onVisible = (): void => { if (document.visibilityState === 'visible') refresh(); };
    const timer = setInterval(refresh, CATALOG_REFRESH_MS);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }

  /** The person asks again after the catalogue could not be read (FND-305): the same read as when the till opened. */
  async retryCatalog(): Promise<void> {
    if (this.branchId) await this.loadCatalog(this.branchId);
  }

  private async refreshCatalog(): Promise<void> {
    const branchId = this.branchId;
    if (!branchId || !this.auth.tenantId() || !this.sync.online() || this.catalogReading) return;
    if (Date.now() - this.catalogAskedAt < CATALOG_MIN_GAP_MS) return;
    await this.loadCatalog(branchId, true);
  }

  // ---- Bills --------------------------------------------------------------------------------------

  async refreshBills(): Promise<void> {
    if (!this.auth.tenantId() || !this.branchId) return;
    const branchId = this.branchId;
    const tenant = this.tenantId;
    const generation = this.scope.generation;

    const local = await this.db.orders.where('tenantId').equals(tenant).filter((r) => r.branchId === branchId).toArray();
    const localById = new Map(local.map((r) => [r.id, r]));
    const rows = new Map<string, OpenBill>();

    try {
      const page = await firstValueFrom(this.ordersApi.list({ branchId, openOnly: true, pageSize: 100 }));
      if (this.scope.isCurrent(generation)) this._billsProblem.set(null);
      for (const s of page.items) {
        // A bill with unsynced local changes shows the local figures until the server has caught up.
        const l = localById.get(s.id);
        rows.set(s.id, l?.dirty ? this.billOf(l.order) : { ...s, numberPending: false, pendingSync: false });
      }
    } catch (err) {
      const e = toApiError(err);
      if (e.status === 0) {
        this.sync.markOffline();
        if (this.scope.isCurrent(generation)) this._billsProblem.set(null);   // a lost connection is shown by the till's offline mark, not as a fault
      } else if (this.scope.isCurrent(generation)) {
        // A server fault or a refusal: the list below is only what this device holds, and the person is told so instead of seeing "No open bills." (FND-311).
        this._billsProblem.set(`The open bills could not be read: ${e.message}`);
      }
    }

    for (const r of local) {
      const editable = r.order.status === 'Open' || r.order.status === 'PartiallyPaid';
      if ((r.dirty && editable) || (!rows.has(r.id) && editable && !this.sync.online())) rows.set(r.id, this.billOf(r.order));
    }
    if (!this.scope.isCurrent(generation)) return;
    this._bills.set([...rows.values()].sort((a, b) => b.number - a.number || a.label?.localeCompare(b.label ?? '') || 0));
  }

  private billOf(o: LocalOrder): OpenBill {
    return {
      id: o.id, number: o.number, numberPending: o.numberPending, label: o.label, tableLabel: o.tableLabel, kind: o.kind, status: o.status,
      total: o.total, balance: o.balance, itemCount: o.lines.filter((l) => l.status === 'Active').length, pendingSync: o.pendingSync
    };
  }

  async open(id: string): Promise<void> {
    const generation = this.scope.generation;
    const seen = this.editsOf(id);
    const row = await this.db.orders.get(id);
    if (!this.scope.isCurrent(generation) || this.editsOf(id) !== seen) return;   // changed since the look began: the screen already has the newer bill
    if (row?.dirty) {
      this._current.set(row.order);
      return;
    }
    try {
      const server = fromServer(await firstValueFrom(this.ordersApi.get(id)));
      if (this.editsOf(id) !== seen) return;   // a change was made while the server was answering: its answer is older than the bill on screen
      await this.save(server, false);
      if (this.scope.isCurrent(generation) && this.editsOf(id) === seen) this._current.set(server);
    } catch (err) {
      if (!this.scope.isCurrent(generation) || this.editsOf(id) !== seen) return;
      if (row) this._current.set(row.order);
      else throw toApiError(err);
    }
  }

  close(): void {
    this._current.set(null);
  }

  /** A bill the server made (a gift card sale): it is kept like any bill and made the current one. */
  async openServerBill(server: OrderDto): Promise<void> {
    await this.adopt(server, this.editsOf(server.id));
    await this.open(server.id);
  }

  async create(kind: OrderKind, label: string | null, tableLabel: string | null): Promise<void> {
    if (!this.branchId) throw new Error('Choose a branch first.');
    const s = this._settings();
    const me = this.auth.membership();
    const order: LocalOrder = recalculate({
      id: crypto.randomUUID(), branchId: this.branchId, number: 0, kind, status: 'Open', label, tableLabel, customerName: null, notes: null,
      ownerMembershipId: me?.id ?? '', ownerName: me?.displayName ?? null, taxName: s?.taxName ?? 'Tax', taxRatePercent: s?.taxRatePercent ?? 0,
      taxInclusive: s?.taxInclusive ?? false, rounding: { ...(this._rounding() ?? STANDARD_BRANCH_ROUNDING) },   // the branch's rule is copied when the bill opens, so a later change never touches it
      currencyCode: s?.currencyCode ?? this.auth.tenant()?.currencyCode ?? 'USD', subtotal: 0,
      discountTotal: 0, orderDiscount: 0, taxTotal: 0, tipAmount: 0, total: 0, amountPaid: 0, refundedTotal: 0, balance: 0,
      openedAtUtc: new Date().toISOString(), closedAtUtc: null, mergedIntoOrderId: null, lines: [], payments: [], hasPendingVoids: false,
      rowVersion: '', pendingSync: true, numberPending: true
    });
    await this.commit(order, 'order.create', { id: order.id, branchId: order.branchId, kind, label, tableLabel }, `Open ${label ?? 'bill'}`);
  }

  // ---- Editing (offline-first) ----------------------------------------------------------------------

  /** `unit` sells one of the product's selling units (a case): its price is the item's price times what it holds, as the server will set it. */
  addProduct(product: ProductDto, quantity: number, modifierIds: string[] = [], seat: number | null = null, serialNumber: string | null = null, unit: SellingUnitDto | null = null): Promise<void> {
    return this.oneAtATime(() => this.addProductNow(product, quantity, modifierIds, seat, serialNumber, unit));
  }

  /**
   * Adds more of what a line already holds (the bill's quantity box, when part of the row has been sent and cannot be changed). The
   * extra units go on as a line of their own, at today's price, and only they are sent.
   */
  addMore(line: OrderLineDto, quantity: number): Promise<void> {
    const product = this._products().find((p) => p.id === line.productId);
    if (!product) return Promise.reject(new ApiError(`${line.productName} is no longer on sale here, so no more can be added.`, 0, 'validation', {}));
    const unit = line.sellingUnitId ? product.sellingUnits?.find((u) => u.id === line.sellingUnitId) ?? null : null;
    if (line.sellingUnitId && !unit) return Promise.reject(new ApiError(`${line.productName} is no longer sold that way, so no more can be added.`, 0, 'validation', {}));
    return this.addProduct(product, quantity, line.modifiers.map((m) => m.id), line.seat, null, unit);
  }

  /** Edits to the bill run one after another, so two quick taps on a product make 2, not 1. */
  private editing: Promise<unknown> = Promise.resolve();
  /** Resolves when every change to the bill that was asked for has been applied, so a figure read afterwards is the true one. */
  settled(): Promise<void> { return this.editing.then(() => undefined); }

  private oneAtATime<T>(work: () => Promise<T>): Promise<T> {
    const run = this.editing.then(work, work);
    this.editing = run.catch(() => undefined);
    return run;
  }

  private async addProductNow(product: ProductDto, quantity: number, modifierIds: string[], seat: number | null, serialNumber: string | null, unit: SellingUnitDto | null): Promise<void> {
    const o = this.requireEditable();
    const mods = product.modifiers.filter((m) => modifierIds.includes(m.id) && m.isActive);
    // The moment the line is priced is the device's own time: the rate in force then is the one the line takes (a change that starts later is not applied before it starts), and the same moment is
    // what the operation is stamped with when it is sent, so the server is told which time the till used.
    const at = new Date();
    const taxed = lineTaxFor(product, at.getTime());
    const line: OrderLineDto = {
      id: crypto.randomUUID(), productId: product.id, productName: unit ? `${product.name} (${unit.name} of ${unit.size})` : product.name,
      unitPrice: unit ? times2(product.price, unit.size) : product.price, sellingUnitId: unit?.id ?? null, unitSize: unit?.size ?? null, quantity, seat, serialNumber, notes: null,
      modifiers: mods.map((m) => ({ id: m.id, name: m.name, priceDelta: m.priceDelta })), modifierTotal: sum2(...mods.map((m) => m.priceDelta)),
      discountAmount: 0, lineTotal: 0, status: 'Active', confirmed: false, voidReason: null, voidPending: false,
      taxExempt: product.taxExempt ?? taxed.tax?.isExempt ?? false, tax: taxed.tax, onSpecial: product.onSpecial ?? false, blockDiscount: product.blockDiscount ?? false,
      package: product.package ? { ...product.package, parts: [...taxed.parts] } : null
    };
    // The item's own discount, as the server will set it: a percentage off the price charged, never below the minimum price.
    const perUnit = product.package ? 0 : itemDiscountPerUnit(line.unitPrice, product.discountPercent ?? 0, product.minimumPrice ?? null, unit?.size ?? 1);
    line.itemDiscountPerUnit = perUnit;
    line.itemDiscountPercent = perUnit > 0 ? product.discountPercent ?? 0 : 0;
    line.discountAmount = times2(perUnit, quantity);

    // The same thing again joins the line it is already on, unless that line has been sent or carries a serial number.
    const mate = serialNumber ? undefined
      : o.lines.find((l) => l.status === 'Active' && !l.confirmed && !l.serialNumber && lineKey(l) === lineKey(line));
    if (mate) { await this.setQuantityNow(mate.id, round3(mate.quantity + quantity)); return; }
    await this.commit(
      recalculate({ ...o, lines: [...o.lines, line] }), 'order.line.add',
      { orderId: o.id, id: line.id, productId: product.id, quantity, seat, notes: null, modifierIds, serialNumber, sellingUnitId: unit?.id ?? null }, `Add ${line.productName}${serialNumber ? ' (' + serialNumber + ')' : ''} x${quantity}`, at
    );
  }

  setQuantity(lineId: string, quantity: number): Promise<void> {
    return this.oneAtATime(() => this.setQuantityNow(lineId, quantity));
  }

  private async setQuantityNow(lineId: string, quantity: number): Promise<void> {
    const o = this.requireEditable();
    const line = o.lines.find((l) => l.id === lineId);
    if (!line || line.confirmed) return;
    // The item's own discount follows the quantity; a discount given at the till on this line stays as it was (same rule as the server).
    const discountAmount = sum2(itemDiscountOf(line, quantity), Math.max(0, sum2(line.discountAmount, -itemDiscountOf(line, line.quantity))));
    await this.commit(
      recalculate({ ...o, lines: o.lines.map((l) => (l.id === lineId ? { ...l, quantity, discountAmount } : l)) }), 'order.line.update',
      { orderId: o.id, lineId, quantity, seat: line.seat, notes: line.notes }, `Change ${line.productName} to x${quantity}`
    );
  }

  removeLine(lineId: string): Promise<void> {
    return this.oneAtATime(() => this.removeLineNow(lineId));
  }

  private async removeLineNow(lineId: string): Promise<void> {
    const o = this.requireEditable();
    const line = o.lines.find((l) => l.id === lineId);
    if (!line || line.confirmed) return;
    await this.commit(
      recalculate({ ...o, lines: o.lines.map((l) => (l.id === lineId ? { ...l, status: 'Voided' as const, voidReason: 'Removed before sending' } : l)) }),
      'order.line.remove', { orderId: o.id, lineId }, `Remove ${line.productName}`
    );
  }

  /** Send waits its turn behind line edits still being applied (a quantity typed a moment ago), so it sends what is on screen. */
  confirm(): Promise<void> {
    return this.oneAtATime(() => this.confirmNow());
  }

  private async confirmNow(): Promise<void> {
    const o = this.requireEditable();
    if (!o.lines.some((l) => l.status === 'Active' && !l.confirmed)) return;
    await this.commit(
      { ...o, lines: o.lines.map((l) => (l.status === 'Active' ? { ...l, confirmed: true } : l)) }, 'order.confirm', { orderId: o.id }, 'Send order'
    );
  }

  async setTip(amount: number): Promise<void> {
    const o = this.requireEditable();
    await this.commit(recalculate({ ...o, tipAmount: round2(amount) }), 'order.tip', { orderId: o.id, amount: round2(amount) }, 'Set tip');
  }

  async setOrderDiscount(input: { amount?: number; percent?: number; reason: string }): Promise<void> {
    const o = this.requireEditable();
    const basis = sum2(o.subtotal, -o.discountTotal);
    const amount = input.amount ?? percentOf2(basis, input.percent ?? 0);
    await this.commit(
      recalculate({ ...o, orderDiscount: amount }), 'order.discount',
      { orderId: o.id, amount: input.amount ?? null, percent: input.percent ?? null, reason: input.reason }, 'Apply discount'
    );
  }

  /**
   * A discount above the company's limit, given by a person who may not approve it: a supervisor's (or an administrator's) details are typed for this discount and the server checks them.
   * Never queued: the details are checked at that moment and kept nowhere on the device, so it needs a connection and a bill the server already has (as a void does). A refusal comes back
   * as the server's own sentence (wrong details, not allowed, locked) and the bill is left as it was.
   */
  async setOrderDiscountAuthorised(input: { amount?: number; percent?: number; reason: string }, authorizer: VoidAuthorizer): Promise<void> {
    this.requireEditable();
    await this.serverAction((id) => firstValueFrom(this.ordersApi.setDiscount(id, { percent: input.percent, amount: input.amount, reason: input.reason, authorizer })), 'Discounts above the limit');
  }

  /**
   * Cash is single-phase and works offline; the change is the tendered amount minus what was due.
   * While the till has a connection it refuses an amount above what the bill still needs (with the tip typed with the payment): every payment goes through the sync, so the server cannot tell this
   * payment from one replayed after an outage and keeps whatever it is sent (FND-256). Offline the amount is taken and the server records any excess for a manager when it syncs.
   * The payment says what the till showed for the bill before the tip typed with it (`totalSeen`), so a till that charged less than the server works out is flagged and not mistaken for a part payment.
   */
  async payCash(amount: number, tendered: number, tip: number): Promise<void> {
    const o = this.requireEditable();
    const due = round2(sum2(o.balance, tip));
    if (this.sync.online() && round2(amount) > due)
      throw new ApiError(`That is more than the bill's balance. The bill needs ${due.toFixed(2)}${tip > 0 ? ' with the tip' : ''}; to give change, type the cash handed over, not a bigger amount.`, 400, 'validation', {});
    const key = `pay-${crypto.randomUUID()}`;
    const totalSeen = o.total;
    const withTip = tip > 0 ? { ...o, tipAmount: sum2(o.tipAmount, tip) } : o;
    const payment = {
      id: crypto.randomUUID(), method: 'Cash' as PaymentMethod, status: 'Succeeded' as const, amount, tipAmount: tip, cashTendered: tendered,
      changeGiven: sum2(tendered, -amount), provider: 'cash', providerReference: null, failureReason: null, isDemo: false,
      completedAtUtc: new Date().toISOString(), refunded: 0
    };
    const next = recalculate({
      ...withTip, amountPaid: sum2(o.amountPaid, amount), payments: [...o.payments, payment],
      lines: o.lines.map((l) => (l.status === 'Active' ? { ...l, confirmed: true } : l))
    });
    await this.commit(next, 'payment.cash', { orderId: o.id, method: 'Cash', amount, tip, cashTendered: tendered, totalSeen, idempotencyKey: key }, `Cash payment ${amount.toFixed(2)}`);
  }

  /**
   * Voids a sent item, or the whole bill when no line is given. Never queued: a supervisor's or an administrator's credentials are checked
   * by the server for this void, so it needs a connection and a bill the server already has. The credentials are passed straight through.
   */
  async voidWithAuthoriser(lineId: string | null, reason: string, wasted: boolean, authorizer: VoidAuthorizer): Promise<void> {
    this.requireEditable();
    const body = { reason, wasted, authorizer };
    await this.serverAction((id) => firstValueFrom(lineId ? this.ordersApi.voidLine(id, lineId, body) : this.ordersApi.voidOrder(id, body)), 'Voids');
    await this.refreshBills();
  }

  /**
   * Voids so many units of a row, under one authorisation. The row may be several lines underneath (sent at different times): the most
   * recently sent go first, a whole line where it fits and part of one for the rest.
   */
  async voidUnits(lines: readonly OrderLineDto[], quantity: number, reason: string, wasted: boolean, authorizer: VoidAuthorizer): Promise<void> {
    this.requireEditable();
    let left = round3(quantity);
    for (const line of [...lines].reverse()) {
      if (left <= 0) break;
      const take = Math.min(left, line.quantity);
      const body = { reason, wasted, authorizer, ...(take < line.quantity ? { quantity: take } : {}) };
      await this.serverAction((id) => firstValueFrom(this.ordersApi.voidLine(id, line.id, body)), 'Voids');
      left = round3(left - take);
    }
    await this.refreshBills();
  }

  // ---- Server-only actions ----------------------------------------------------------------------------

  /** Card / transfer: needs the network and a bill the server already knows. Throws an ApiError with a plain message otherwise. */
  async payOnline(input: { method: PaymentMethod; amount: number; tip: number; token: string | null; customerCode?: string | null; authorizer?: VoidAuthorizer | null; giftCardCode?: string | null; cashTendered?: number | null }): Promise<OrderDto> {
    const o = this.requireEditable();
    const seen = this.editsOf(o.id);
    await this.ensureSynced(o.id, 'Card, transfer and points payments');
    const body: PayRequest = {
      method: input.method, amount: input.amount, tip: input.tip, cashTendered: input.cashTendered ?? null, token: input.token, customerCode: input.customerCode ?? null, authorizer: input.authorizer ?? null, giftCardCode: input.giftCardCode ?? null, idempotencyKey: `pay-${crypto.randomUUID()}`, rowVersion: null
    };
    try {
      const server = await firstValueFrom(this.ordersApi.pay(o.id, body));
      await this.adopt(server, seen);
      return server;
    } catch (err) {
      const e = toApiError(err);
      if (e.status === 0) this.sync.markOffline();
      // A declined card still leaves a failed payment on the bill; show it.
      await this.reload(o.id);
      throw e;
    }
  }

  /** Runs a server action (split, merge, transfer, void bill, refund) on a synced bill and adopts the result. */
  async serverAction(run: (id: string) => Promise<OrderDto>, what: string): Promise<OrderDto> {
    const o = this._current();
    if (!o) throw new Error('Open a bill first.');
    const seen = this.editsOf(o.id);
    await this.ensureSynced(o.id, what);
    try {
      const server = await run(o.id);
      await this.adopt(server, seen);
      return server;
    } catch (err) {
      const e = toApiError(err);
      if (e.status === 0) this.sync.markOffline();
      throw e;
    }
  }

  async reload(id: string): Promise<void> {
    const seen = this.editsOf(id);
    try {
      await this.adopt(await firstValueFrom(this.ordersApi.get(id)), seen);
    } catch { /* keep what we have */ }
  }

  // ---- internals ----------------------------------------------------------------------------------------

  private requireEditable(): LocalOrder {
    const o = this._current();
    if (!o) throw new Error('Open or start a bill first.');
    if (o.status !== 'Open' && o.status !== 'PartiallyPaid') throw new ApiError(`This bill is ${o.status.toLowerCase()} and cannot be changed.`, 409, 'conflict', {});
    return o;
  }

  /** Applies a change locally, stores it, and queues the matching operation. */
  private async commit(order: LocalOrder, kind: Parameters<SyncAgentService['enqueue']>[0], payload: unknown, summary: string, at?: Date): Promise<void> {
    this.edits.set(order.id, this.editsOf(order.id) + 1);   // before anything is awaited: a read that began earlier now knows it is out of date
    const next = { ...order, pendingSync: true };
    const generation = this.scope.generation;
    await this.save(next, true);
    if (this.scope.isCurrent(generation)) this._current.set(next);   // the change is stored and queued for whoever made it; it is only SHOWN to them
    await this.sync.enqueue(kind, payload, summary, order.id, at);
    await this.refreshBills();
  }

  private async save(order: LocalOrder, dirty: boolean): Promise<void> {
    const row: LocalOrderRow = { id: order.id, tenantId: this.tenantId, branchId: order.branchId, order, dirty };
    await this.db.orders.put(row);
  }

  private async hasQueued(orderId: string): Promise<boolean> {
    const me = this.auth.membership()?.id;
    return (await this.db.queue.where('orderId').equals(orderId).filter((q) => q.membershipId === me).count()) > 0;
  }

  private async ensureSynced(orderId: string, what: string): Promise<void> {
    if (await this.hasQueued(orderId)) {
      await this.sync.flush();
      if (await this.hasQueued(orderId))
        throw new ApiError(`${what} need a connection and this bill to be fully synced first. Try again in a moment.`, 0, 'offline', {});
    }
  }

  /** Replaces the local bill with the server's version once nothing is waiting to sync for it. */
  private async reconcile(orderId: string): Promise<void> {
    if (!this.auth.tenantId()) return;
    if (await this.hasQueued(orderId)) return;
    await this.reload(orderId);
  }

  /**
   * Takes the server's version of a bill. `seen` is the number of changes made to the bill (`edits`) when the question that this answers was
   * asked: if the bill has been changed on this device since, the answer cannot know about the change and is dropped (the change is on its way to
   * the server, and its own sync is followed by a read that does). The same when changes are still waiting in the queue.
   */
  private async adopt(server: OrderDto, seen: number): Promise<void> {
    const local = fromServer(server);
    const generation = this.scope.generation;
    if (await this.hasQueued(server.id) || this.editsOf(server.id) !== seen) return; // newer local edits are still waiting; the next sync will bring the server's answer
    await this.save(local, false);
    if (this.scope.isCurrent(generation) && this._current()?.id === server.id && this.editsOf(server.id) === seen) this._current.set(local);
    await this.refreshBills();
  }
}
