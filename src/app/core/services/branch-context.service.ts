import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { BranchDto } from '../models/staff.model';
import { AuthService } from './auth.service';
import { OfflineDbService } from './offline-db.service';
import { SessionScope } from './session-scope.service';
import { BranchesApiService } from './staff.services';

/**
 * The branch the person is working at. Stock, orders and audits are per branch, so every POS and inventory screen reads this.
 * The list is cached so the choice survives a dropped connection. The server still checks branch access on every call.
 *
 * The list is filtered by what THIS person may use and the choice is this person's, so both belong to the person and not to the company: when
 * anyone else signs in (or out) on the same page they are dropped at once (`SessionScope`), and the next `load()` reads them again.
 *
 * It loads itself: the first time anything reads the list, the choice or the branch, for a signed-in person, the list is read (FND-166). Before
 * that only a screen that called `load()` filled it, so a screen that did not (the Staff screen's Add staff form, Market runs, Production, Store
 * issues) opened with no branch for a person nothing else had loaded it for. A screen that must wait for the answer (a form that starts with the
 * branch) still awaits `load()`; every other screen simply reads, and is redrawn when the list arrives.
 *
 * Which branches a person may use can change while they are signed in (an administrator switches them to one branch, or gives them another: nobody may change their own).
 * The browser learns it when the session is renewed, which brings the server's current answer (`hasAllBranches`, `branchIds`); the list is read again then (FND-159 item 5),
 * so the picker does not go on offering a branch the person no longer has, or hide one they were given, until the page is reloaded.
 */
@Injectable({ providedIn: 'root' })
export class BranchContextService {
  private readonly auth = inject(AuthService);
  private readonly api = inject(BranchesApiService);
  private readonly db = inject(OfflineDbService);
  private readonly scope = inject(SessionScope);

  private readonly _branches = signal<readonly BranchDto[]>([]);
  private readonly _activeId = signal<string | null>(null);
  private loaded: Promise<void> | null = null;
  private loadedFor: string | null = null;
  /** The branch access (`accessKey`) the list was read for; a renewal that brings another one reads the list again. Null until a list has been read. */
  private loadedKey: string | null = null;
  /** The signed-in person's branch access as the server last said it: every branch, or the ones listed. Null when nobody is signed in. */
  private readonly accessKey = computed(() => {
    const s = this.auth.session();
    return s ? `${s.hasAllBranches ? 'all' : 'some'}:${[...s.branchIds].sort().join(',')}` : null;
  });

  /** The branches this person may use. Reading it starts the load when it has not been made (see the class comment). */
  readonly branches = computed(() => { this.loadOnFirstRead(); return this._branches(); });
  /** The branch the person is working at; null until the list has been read. Reading it starts the load when it has not been made. */
  readonly activeId = computed(() => { this.loadOnFirstRead(); return this._activeId(); });
  readonly active = computed(() => this.branches().find((b) => b.id === this.activeId()) ?? null);

  constructor() {
    this.scope.register('BranchContextService', () => {
      this._branches.set([]);
      this._activeId.set(null);
      this.loaded = null;
      this.loadedFor = null;
      this.loadedKey = null;
    });
    effect(() => {
      const key = this.accessKey();
      untracked(() => { if (key !== null && this.loadedKey !== null && key !== this.loadedKey) this.reread(); });
    });
  }

  /** Loads the branches the caller may use (once per person) and restores their last choice. */
  load(): Promise<void> {
    const tenantId = this.auth.tenantId();
    if (!tenantId) return Promise.resolve();
    if (this.loadedFor !== tenantId) {
      this.loadedFor = tenantId;
      this.loaded = this.fetch(tenantId);
    }
    return this.loaded!;
  }

  /** Reads the list again for the same person (their branch access changed). What is on screen stays until the answer comes, so nothing flickers. */
  private reread(): void {
    this.loadedFor = null;
    void this.load();
  }

  /**
   * Starts the load for whoever is signed in when nothing has asked for it yet. Called from the signals above, which may be read inside a
   * `computed` or an effect where signals cannot be written and the request's own interceptors write some (the loading mark), so the load
   * is begun on the next microtask. Reading the signed-in company here makes a reader that was drawn before sign-in start the load when it arrives.
   */
  private loadOnFirstRead(): void {
    const tenantId = this.auth.tenantId();
    if (tenantId && this.loadedFor !== tenantId) queueMicrotask(() => void this.load());
  }

  select(id: string): void {
    this._activeId.set(id);
    const key = this.key();
    if (key) try { sessionStorage.setItem(key, id); } catch { /* storage may be blocked */ }
  }

  /** The remembered choice is the person's own: a colleague who signs in on the same tab starts from their own default. */
  private key(): string | null {
    const tenantId = this.auth.tenantId();
    const person = this.auth.membership()?.id;
    return tenantId && person ? `zp.branch.${tenantId}:${person}` : null;
  }

  private async fetch(tenantId: string): Promise<void> {
    const generation = this.scope.generation;
    const access = this.accessKey();
    let list: readonly BranchDto[];
    try {
      list = await firstValueFrom(this.api.list());
      await this.db.cache(`${tenantId}:branches`, list);
    } catch {
      list = (await this.db.cached<BranchDto[]>(`${tenantId}:branches`)) ?? [];
    }
    if (!this.scope.isCurrent(generation)) return;   // somebody else signed in while this was loading: the answer is not theirs

    const session = this.auth.session();
    const usable = list.filter((b) => b.isActive && (session?.hasAllBranches || session?.branchIds.includes(b.id)));
    this._branches.set(usable);

    let saved: string | null = null;
    const key = this.key();
    if (key) try { saved = sessionStorage.getItem(key); } catch { /* ignore */ }
    const pick = usable.find((b) => b.id === saved) ?? usable.find((b) => b.isHeadOffice) ?? usable[0] ?? null;
    this._activeId.set(pick?.id ?? null);
    this.loadedKey = access;
    if (this.accessKey() !== access) this.reread();   // a renewal brought another answer while this one was on its way
  }
}
