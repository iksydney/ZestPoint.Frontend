import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { HubConnection, HubConnectionBuilder, HubConnectionState, LogLevel } from '@microsoft/signalr';
import { Observable, Subject, firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiEnvelope } from '../models/api.model';
import { BarOrderDto, BarOrderNotice, KitchenBoardDto } from '../models/ops.model';
import { FEATURES, SCREEN_PERMISSIONS } from '../models/rbac.model';
import { onBarScreen } from '../station-screens';
import { tableWording } from '../table-wording';
import { AccessService } from './access.service';
import { toApiError, unwrap } from './api.util';
import { AuthService } from './auth.service';
import { BranchContextService } from './branch-context.service';
import { OperationSettingsApi } from './ops.services';
import { SessionScope } from './session-scope.service';
import { StationsService } from './stations.service';

/** The `screen` query parameter of the ticket lists: `bar` = the stations shown on Bar Orders, `kitchen` = those shown on the Kitchen Display. */
export type TicketScreen = 'bar' | 'kitchen';

/**
 * What a station's "Can't make" box asks for. `settle` is how the screen that sends it tells the box the answer: the server's sentence when it was refused (the box stays open and
 * shows it, with the numbers as they were typed), or null when it was done (the box closes).
 */
export interface CantMakeRequest {
  id: string;
  itemIds: string[];
  parts: { itemId: string; quantity: number }[];
  reason: string;
  settle: (problem: string | null) => void;
}

/**
 * The bar man method. The bar man's calls need `pos.bar_order.fulfil`; the attendant's (`mine`, `acknowledge`) need `pos.order.edit`.
 * All of them need a connection: an order cannot be taken or dispatched offline.
 */
@Injectable({ providedIn: 'root' })
export class BarOrdersApi {
  private readonly http = inject(HttpClient);

  /**
   * The branch's queue (waiting and being prepared, oldest first), or everything sent in the last 24 hours. `screen` keeps only the tickets
   * of stations shown on that screen (the Bar Orders screen and the floating panel ask for `bar`); without it every ticket comes back.
   */
  list(branchId: string, history = false, screen?: TicketScreen): Observable<BarOrderDto[]> {
    let params = new HttpParams().set('branchId', branchId).set('history', String(history));
    if (screen) params = params.set('screen', screen);
    return this.http.get<ApiEnvelope<BarOrderDto[]>>('/api/v1/bar-orders', { params }).pipe(unwrap());
  }

  /** The kitchen display's feed: the tickets still to make and the ones made in the last 30 minutes (for calling back). The display asks for `kitchen`. */
  board(branchId: string, stationId: string | null, screen?: TicketScreen): Observable<KitchenBoardDto> {
    let params = new HttpParams().set('branchId', branchId);
    if (stationId) params = params.set('stationId', stationId);
    if (screen) params = params.set('screen', screen);
    return this.http.get<ApiEnvelope<KitchenBoardDto>>('/api/v1/kitchen/board', { params }).pipe(unwrap());
  }

  /** Ticks an item of a ticket you are making as made, or unticks it. */
  prepared(id: string, itemId: string, prepared: boolean): Observable<BarOrderDto> { return this.post(`/api/v1/kitchen/tickets/${id}/items/${itemId}/prepared`, { prepared }); }

  /** Calls back a ticket marked ready by mistake (a kitchen's, within 30 minutes, before it is collected). */
  recall(id: string): Observable<BarOrderDto> { return this.post(`/api/v1/kitchen/tickets/${id}/recall`); }

  take(id: string): Observable<BarOrderDto> { return this.post(`/api/v1/bar-orders/${id}/take`); }
  release(id: string): Observable<BarOrderDto> { return this.post(`/api/v1/bar-orders/${id}/release`); }
  /** A supervisor (a holder of `pos.void.approve`) takes over a ticket somebody else has taken: it becomes theirs and the person who had it is told "Your order was taken over". */
  takeOver(id: string): Observable<BarOrderDto> { return this.post(`/api/v1/bar-orders/${id}/take-over`); }
  ready(id: string): Observable<BarOrderDto> { return this.post(`/api/v1/bar-orders/${id}/ready`); }

  /** No item ids means every item still waiting on the order. */
  cantMake(id: string, itemIds: string[], reason: string, parts: { itemId: string; quantity: number }[] = []): Observable<BarOrderDto> { return this.post(`/api/v1/bar-orders/${id}/cant-make`, { itemIds, parts, reason }); }

  /** What I sent to the bar that is still in progress or needs me. */
  mine(branchId: string): Observable<BarOrderDto[]> {
    return this.http.get<ApiEnvelope<BarOrderDto[]>>('/api/v1/orders/bar-requests', { params: new HttpParams().set('branchId', branchId) }).pipe(unwrap());
  }

  /** A ready order becomes Collected; "can't make" items are marked as seen. */
  acknowledge(id: string): Observable<BarOrderDto> { return this.post(`/api/v1/orders/bar-requests/${id}/acknowledge`); }

  private post(url: string, body: unknown = null): Observable<BarOrderDto> {
    return this.http.post<ApiEnvelope<BarOrderDto>>(url, body).pipe(unwrap());
  }
}

export type LiveState = 'off' | 'connecting' | 'live' | 'reconnecting';

/**
 * The live connection to the API (SignalR). It only RECEIVES "a bar order changed" notices carrying ids; everything shown on screen is
 * then read through the normal API, which checks tenant, branch and permission as always. The server closes the connection when the
 * access token expires and this reconnects with the current one, so the person's right to listen is checked again every few minutes.
 */
@Injectable({ providedIn: 'root' })
export class FloorLiveService {
  private readonly auth = inject(AuthService);
  private connection: HubConnection | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;

  private readonly _state = signal<LiveState>('off');
  readonly state = this._state.asReadonly();

  /** A bar order changed. */
  readonly notices = new Subject<BarOrderNotice>();
  /** The connection is (back) up: anything that happened while it was down must be re-read. */
  readonly connected = new Subject<void>();

  constructor() {
    // Another person (or nobody) signing in ends the connection: it was opened with the last person's token, and nothing is left listening for the next one.
    inject(SessionScope).register('FloorLiveService', () => void this.stop());
  }

  /** Starts the connection once; safe to call again. A failed start (no network) is retried quietly. */
  start(): void {
    if (this.connection || !this.auth.isAuthenticated()) return;

    const url = (environment.apiBaseUrl ? environment.apiBaseUrl : '/api') + '/v1/hubs/floor';
    const connection = new HubConnectionBuilder()
      .withUrl(url, { accessTokenFactory: () => this.currentToken() })
      .withAutomaticReconnect({ nextRetryDelayInMilliseconds: (ctx) => [0, 2000, 5000, 10_000][ctx.previousRetryCount] ?? 15_000 })
      .configureLogging(LogLevel.Error)
      .build();

    connection.on('barOrderChanged', (notice: BarOrderNotice) => this.notices.next(notice));
    connection.onreconnecting(() => this._state.set('reconnecting'));
    connection.onreconnected(() => { this._state.set('live'); this.connected.next(); });
    // Automatic reconnect only gives up when a reconnect is refused outright (signed out, switched off); keep trying while signed in.
    connection.onclose(() => { if (this.connection === connection) { this._state.set('reconnecting'); this.scheduleStart(connection); } });

    this.connection = connection;
    void this.begin(connection);
  }

  async stop(): Promise<void> {
    const connection = this.connection;
    this.connection = null;
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    this._state.set('off');
    if (connection) await connection.stop().catch(() => undefined);
  }

  private async begin(connection: HubConnection): Promise<void> {
    if (this.connection !== connection || connection.state !== HubConnectionState.Disconnected) return;
    this._state.update((s) => (s === 'off' ? 'connecting' : s));
    try {
      await connection.start();
      if (this.connection !== connection) return void connection.stop().catch(() => undefined);
      this._state.set('live');
      this.connected.next();
    } catch {
      // No network or the API is restarting: the screens keep their last data and say they are not live; try again shortly.
      if (this.connection === connection) { this._state.set('reconnecting'); this.scheduleStart(connection); }
    }
  }

  private scheduleStart(connection: HubConnection): void {
    if (this.retry) clearTimeout(this.retry);
    this.retry = setTimeout(() => void this.begin(connection), 10_000);
  }

  /** The access token for a (re)connect, refreshed first when it is about to run out. */
  private async currentToken(): Promise<string> {
    const expires = Date.parse(this.auth.session()?.accessTokenExpiresAtUtc ?? '');
    if (!Number.isNaN(expires) && expires - Date.now() < 10_000) await this.auth.refresh();
    return this.auth.token() ?? '';
  }
}

/**
 * State of the bar man method on this device: whether the company uses it, the bar's queue (for a bar man), the orders this person
 * sent (for an attendant), and which of them just arrived or just need attention. Started by the application shell.
 */
@Injectable({ providedIn: 'root' })
export class BarStore {
  private readonly api = inject(BarOrdersApi);
  private readonly settingsApi = inject(OperationSettingsApi);
  private readonly auth = inject(AuthService);
  private readonly access = inject(AccessService);
  private readonly branches = inject(BranchContextService);
  private readonly live = inject(FloorLiveService);
  private readonly scope = inject(SessionScope);
  private readonly stations = inject(StationsService);

  private readonly _enabled = signal(false);
  private readonly _queue = signal<readonly BarOrderDto[]>([]);
  private readonly _mine = signal<readonly BarOrderDto[]>([]);
  private readonly _arrivals = signal<readonly BarOrderDto[]>([]);
  private readonly _error = signal<string | null>(null);
  private readonly _now = signal(Date.now());
  private readonly _changes = signal(0);

  private startedFor: string | null = null;
  private loadedBranch: string | null = null;
  private refreshing: Promise<void> | null = null;
  private again = false;
  /** Orders already known to this device, so only a genuinely new one pops up and sounds. */
  private readonly seenQueue = new Set<string>();
  private readonly seenAttention = new Set<string>();

  /** The company uses the bar man method. */
  readonly enabled = this._enabled.asReadonly();
  /**
   * The person works a ticket station that is shown on Bar Orders: the bar side of the method (the floating panel's queue, the bell's count, the prompts).
   * A person whose stations are all on the Kitchen Display (a cook) is not one: the station list says which screen each is on (`screenInEffect`, `worksHere`),
   * and the panel for them would be empty (FND-179). Until the list has been read it is not known, so a person who may open Bar Orders is taken to work there:
   * a tool is never taken away on a guess. UX only: the server re-checks the permission and the plan on every call.
   *
   * A person who may open Bar Orders only through the right to approve voids (the seeded Supervisor, FND-335) is NOT a bar man here, on purpose: they are not counted in the bell, get no pop-up prompts and no sound,
   * and this store does not read the queue for them, because there is nothing for them to take. Since backend batch B10 (FND-343) the server tells them every ticket's change live (the hub puts a void-right holder in the bar's groups),
   * so the store LISTENS for them (`isLooker`, `listening`): when a ticket changes it reads its lists again and bumps `changes`, and the Bar Orders screen, which reads the looker's list itself, reads it again on that.
   */
  readonly isBarMan = computed(() => this.mayOpenBarOrders() && this.worksAtABarStation());
  /** The person may open Bar Orders: the right, the plan, and the screen not withheld. */
  private readonly mayOpenBarOrders = computed(() => this._enabled() && this.auth.hasPermission(SCREEN_PERMISSIONS.POS_BAR_ORDER_FULFIL)
    && this.access.actionAllowed(SCREEN_PERMISSIONS.POS_BAR_ORDER_FULFIL) && this.access.screenAllowed('pos.bar') && this.auth.accessModeFor('core_pos') === 'full');
  /**
   * A "looker": the person may open Bar Orders through the right to approve voids and does not hold the bar right. The store listens for them so the screen can follow the bar (backend B10, FND-343), but they are never a bar man:
   * `isBarMan`, `bellCount` and the prompts keep the bar right, so a looker is not counted and nothing rings for them. UX only: the server decides what they may read and do.
   */
  readonly isLooker = computed(() => this._enabled() && !this.auth.hasPermission(SCREEN_PERMISSIONS.POS_BAR_ORDER_FULFIL) && this.auth.hasPermission(SCREEN_PERMISSIONS.POS_VOID_APPROVE)
    && this.access.actionAllowed(SCREEN_PERMISSIONS.POS_VOID_APPROVE) && this.access.screenAllowed('pos.bar') && this.auth.accessModeFor('core_pos') !== 'locked');
  /** The person may open the Kitchen Display: the same right, the Kitchen display module not locked, and the screen not withheld. */
  private readonly mayOpenKitchenDisplay = computed(() => this._enabled() && this.auth.hasPermission(SCREEN_PERMISSIONS.POS_BAR_ORDER_FULFIL)
    && this.access.actionAllowed(SCREEN_PERMISSIONS.POS_BAR_ORDER_FULFIL) && this.access.screenAllowed('pos.kitchen') && this.auth.accessModeFor(FEATURES.KDS) !== 'locked'
    && this.auth.accessModeFor('core_pos') !== 'locked');
  private readonly worksAtABarStation = computed(() => !this.stations.loaded() || this.stations.list().some((s) => s.worksHere && s.screenInEffect === 'BarOrders'));
  readonly isAttendant = computed(() => this._enabled() && this.auth.hasPermission(SCREEN_PERMISSIONS.POS_ORDER_EDIT) && this.auth.accessModeFor('core_pos') !== 'locked');
  /** A locked workspace keeps only its subscription screens, so nothing of the bar is offered there. The floating button, the bell and the room left for them follow this. */
  readonly active = computed(() => !this.auth.locked() && (this.isBarMan() || this.isAttendant()));
  /**
   * The live connection runs, and the lists and the change count are kept up to date, for a person who may open Bar Orders OR the Kitchen Display (or sends orders, or looks at Bar Orders through the right to approve voids):
   * the Kitchen Display follows `changes` too, so it must not depend on Bar Orders being allowed (FND-178). `active` is only what is SHOWN (the button and the bell).
   */
  readonly listening = computed(() => !this.auth.locked() && (this.mayOpenBarOrders() || this.mayOpenKitchenDisplay() || this.isAttendant() || this.isLooker()));

  /** Waiting and being prepared at the branch, oldest first. */
  readonly queue = this._queue.asReadonly();
  readonly waiting = computed(() => this._queue().filter((o) => o.status === 'New'));

  /** Raised by the bell in the header: the floating panel opens (bar-dock listens). */
  readonly panelRequests = signal(0);
  openPanel(): void { this.panelRequests.update((n) => n + 1); }

  /** The number on the bell: orders waiting for a bar man to take, plus the person's own orders that are ready or could not be made. */
  readonly bellCount = computed(() => (this.isBarMan() ? this.waiting().length : 0) + this.attention().length);
  /** What I sent that is still in progress or needs me. */
  readonly mine = this._mine.asReadonly();
  readonly attention = computed(() => this._mine().filter((o) => o.needsAttention));
  /** Orders that reached the bar since this device last looked: shown as pop-up prompts until opened or dismissed. */
  readonly arrivals = this._arrivals.asReadonly();
  readonly error = this._error.asReadonly();
  readonly liveState = this.live.state;
  /** Ticks every 30 seconds so "4 min ago" stays true without a reload. */
  readonly now = this._now.asReadonly();
  /** Increases whenever anything about bar orders changed; screens that keep their own list (history) reload on it. */
  readonly changes = this._changes.asReadonly();
  readonly myId = computed(() => this.auth.membership()?.id ?? null);

  private readonly _muted = signal(readMuted());
  readonly muted = this._muted.asReadonly();

  constructor() {
    this.live.notices.subscribe((n) => { if (n.branchId === this.branches.activeId()) void this.refresh(); });
    this.live.connected.subscribe(() => void this.refresh());
    setInterval(() => this._now.set(Date.now()), 30_000);
    // The method may be switched on (or off) while this person is already signed in: look again every two minutes and whenever the
    // window is looked at again, so their device shows the bell and the prompts without signing in again.
    setInterval(() => void this.recheck(), 120_000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void this.recheck(); });

    // Another branch has another bar: forget what was seen and read that branch's orders.
    effect(() => {
      const branch = this.branches.activeId();
      const listening = this.listening();
      untracked(() => { if (listening && branch && branch !== this.loadedBranch) void this.refresh(); });
    }, { allowSignalWrites: true });

    // Another person signs in, or nobody: nothing of the previous person stays on screen (the orders they sent and the queue they saw are theirs).
    this.scope.register('BarStore', () => this.reset());
  }

  /** Called by the shell once the person is signed in: finds out whether the company uses the method and, if so, starts listening. */
  async start(): Promise<void> {
    const tenant = this.auth.tenantId();
    if (!tenant || this.startedFor === tenant) return;
    this.startedFor = tenant;
    const generation = this.scope.generation;
    try {
      const enabled = (await firstValueFrom(this.settingsApi.get())).barManMethodEnabled;
      if (this.scope.isCurrent(generation)) this.setEnabled(enabled);
    } catch {
      this.startedFor = null; // offline at sign-in: try again when the shell is next shown
    }
  }

  private lastCheck = 0;

  /** Reads the company's setting again (at most every twenty seconds) and follows it. */
  async recheck(): Promise<void> {
    if (!this.auth.isAuthenticated() || this.auth.locked() || Date.now() - this.lastCheck < 20_000) return;
    this.lastCheck = Date.now();
    const generation = this.scope.generation;
    try {
      const enabled = (await firstValueFrom(this.settingsApi.get())).barManMethodEnabled;
      if (this.scope.isCurrent(generation)) this.follow(enabled);
    } catch { /* offline: the next look will do */ }
  }

  /** Something that has just read the company's settings (the till) passes on what it saw. */
  follow(enabled: boolean): void {
    if (enabled !== this._enabled()) this.setEnabled(enabled);
  }

  /** The operations settings screen calls this after saving, so the owner's own device follows the switch at once. */
  setEnabled(enabled: boolean): void {
    this._enabled.set(enabled);
    if (enabled && this.listening()) {
      this.live.start();
      void this.branches.load().then(() => this.refresh());
    } else if (!enabled) {
      void this.live.stop();
      this.clearLists();
    }
  }

  /** Re-reads both lists. Calls made while one is running are folded into a single follow-up read. */
  refresh(): Promise<void> {
    if (this.refreshing) { this.again = true; return this.refreshing; }
    this.refreshing = this.load().finally(() => {
      this.refreshing = null;
      if (this.again) { this.again = false; void this.refresh(); }
    });
    return this.refreshing;
  }

  dismissArrival(id: string): void { this._arrivals.update((list) => list.filter((o) => o.id !== id)); }

  toggleMute(): void {
    this._muted.update((m) => !m);
    try { localStorage.setItem(MUTE_KEY, this._muted() ? '1' : '0'); } catch { /* storage may be blocked */ }
  }

  // ---- Actions: each returns null on success or the message to show ---------------------------

  take(id: string): Promise<string | null> { return this.act(this.api.take(id), id); }
  release(id: string): Promise<string | null> { return this.act(this.api.release(id)); }
  takeOver(id: string): Promise<string | null> { return this.act(this.api.takeOver(id)); }
  ready(id: string): Promise<string | null> { return this.act(this.api.ready(id)); }
  cantMake(id: string, itemIds: string[], reason: string, parts: { itemId: string; quantity: number }[] = []): Promise<string | null> { return this.act(this.api.cantMake(id, itemIds, reason, parts)); }
  acknowledge(id: string): Promise<string | null> { return this.act(this.api.acknowledge(id)); }

  private async act(call: Observable<BarOrderDto>, dismiss?: string): Promise<string | null> {
    try {
      await firstValueFrom(call);
      if (dismiss) this.dismissArrival(dismiss);
      await this.refresh();
      return null;
    } catch (err) {
      const e = toApiError(err);
      if (e.code === 'not_entitled') this.access.noteRefusal();
      void this.refresh(); // someone else may have got there first: show what is true now
      return e.message;
    }
  }

  private async load(): Promise<void> {
    const branch = this.branches.activeId();
    if (!branch || !this.listening()) return;
    const generation = this.scope.generation;
    if (branch !== this.loadedBranch) {
      this.seenQueue.clear();
      this.seenAttention.clear();
      this._arrivals.set([]);
    }
    const first = branch !== this.loadedBranch;

    try {
      // The queue, the prompts, the bell and the sound are the Bar Orders side: a ticket of a station shown on the Kitchen Display never reaches them
      // (the server leaves it out; the second filter is for a ticket whose station says otherwise). What this person sent (`mine`) is their own
      // work, whichever screen the station is on: the food they sent is still theirs to collect.
      const [queue, mine] = await Promise.all([
        this.isBarMan() ? firstValueFrom(this.api.list(branch, false, 'bar')).then((l) => l.filter(onBarScreen)) : Promise.resolve<BarOrderDto[]>([]),
        this.isAttendant() ? firstValueFrom(this.api.mine(branch)) : Promise.resolve<BarOrderDto[]>([])
      ]);
      if (branch !== this.branches.activeId() || !this.scope.isCurrent(generation)) return; // the branch, or the person, changed while this was loading
      this.loadedBranch = branch;
      this._error.set(null);

      // Pop up (and sound) only for what is new since the last look. The first look after sign-in shows what is already there quietly.
      const arrived = queue.filter((o) => o.status === 'New' && !this.seenQueue.has(o.id));
      queue.forEach((o) => this.seenQueue.add(o.id));
      const calling = mine.filter((o) => o.needsAttention && !this.seenAttention.has(attentionKey(o)));
      mine.filter((o) => o.needsAttention).forEach((o) => this.seenAttention.add(attentionKey(o)));

      this._queue.set(queue);
      this._mine.set(mine);
      const open = new Set(queue.filter((o) => o.status === 'New').map((o) => o.id));
      this._arrivals.update((list) => [...list.filter((o) => open.has(o.id)), ...(first ? [] : arrived)]);
      this._changes.update((n) => n + 1);
      if (!first && (arrived.length > 0 || calling.length > 0) && !this._muted()) chime(calling.length > 0 && arrived.length === 0);
    } catch (err) {
      if (!this.scope.isCurrent(generation)) return;
      const e = toApiError(err);
      if (e.code === 'not_entitled') this.access.noteRefusal();
      this._error.set(e.status === 0 ? 'Offline: bar orders are not up to date. They refresh when the connection returns.' : e.message);
    }
  }

  private clearLists(): void {
    this._queue.set([]);
    this._mine.set([]);
    this._arrivals.set([]);
    this._error.set(null);
    this.loadedBranch = null;
    this.seenQueue.clear();
    this.seenAttention.clear();
  }

  private reset(): void {
    this._enabled.set(false);
    this.startedFor = null;
    this.lastCheck = 0;
    this.clearLists();
  }
}

/** One key per thing that calls the attendant: the order becoming ready, and each item that cannot be made. */
function attentionKey(o: BarOrderDto): string {
  return `${o.id}:${o.status}:${o.items.filter((i) => i.status === 'CantMake' && !i.acknowledged).map((i) => i.id).join(',')}`;
}

const MUTE_KEY = 'zp.bar.muted';

function readMuted(): boolean {
  try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; }
}

/**
 * A short two-note sound made in the browser (no audio file to load, so it also works offline): rising for a new order at the bar,
 * falling for "your order is ready". Browsers only allow sound after the person has touched the page; a refusal is simply silent.
 */
export function chime(falling: boolean): void {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const notes = falling ? [880, 660] : [660, 880];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      osc.connect(gain);
      gain.connect(ctx.destination);
      const at = ctx.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.25, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);
      osc.start(at);
      osc.stop(at + 0.17);
    });
    setTimeout(() => void ctx.close().catch(() => undefined), 800);
  } catch { /* sound is a convenience; the prompt on screen is what matters */ }
}

/** "just now", "4 min", "1 h 20 min": how long ago something happened, for a queue where minutes matter. */
export function elapsed(fromUtc: string | null, now: number): string {
  if (!fromUtc) return '';
  const start = Date.parse(fromUtc.endsWith('Z') || /[+-]\d\d:\d\d$/.test(fromUtc) ? fromUtc : `${fromUtc}Z`);
  if (Number.isNaN(start)) return '';
  const minutes = Math.max(0, Math.floor((now - start) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** Where to take it: "Table 12", else the tab or guest name, else the bill number. */
export function placeOf(o: BarOrderDto): string {
  if (o.tableLabel) return tableWording(o.tableLabel);
  return o.label ?? o.customerName ?? `Bill #${o.orderNumber}`;
}
