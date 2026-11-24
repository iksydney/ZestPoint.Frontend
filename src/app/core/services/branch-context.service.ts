import { Injectable, computed, inject, signal } from '@angular/core';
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

  readonly branches = this._branches.asReadonly();
  readonly activeId = this._activeId.asReadonly();
  readonly active = computed(() => this._branches().find((b) => b.id === this._activeId()) ?? null);

  constructor() {
    this.scope.register('BranchContextService', () => {
      this._branches.set([]);
      this._activeId.set(null);
      this.loaded = null;
      this.loadedFor = null;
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
  }
}
