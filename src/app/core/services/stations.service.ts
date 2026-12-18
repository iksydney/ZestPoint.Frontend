import { HttpClient } from '@angular/common/http';
import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiEnvelope } from '../models/api.model';
import { StationDto } from '../models/ops.model';
import { unwrap } from './api.util';
import { AuthService } from './auth.service';
import { BranchContextService } from './branch-context.service';
import { SessionScope } from './session-scope.service';

/**
 * The stations in use, by name, for the pickers on the stock group and stock card screens. Read once per signed-in person and kept.
 *
 * The list belongs to a company (names) AND to the person (`worksHere`), and signing out is an in-app navigation that does not reload the page,
 * so a service that kept its first answer for the whole page session showed one company's station names to the next company, or the next person's
 * stations to the one after them (FND-176). It joins `SessionScope`: when anyone else signs in (or out) the list is empty at once and `loaded`
 * is false, the next `load()` reads it again, and an answer that arrives after that is thrown away. Nothing is asked of the server before
 * somebody is signed in.
 *
 * Which screen a station's tickets show on depends on the branch (the plan or an operator's access rule may hold the Kitchen Display at one branch and not at another), so the list is asked for the
 * branch the person is working at (`?branchId=`, FND-191) and read again when they pick another. A company with no branch asks with none (the whole company, as before).
 */
@Injectable({ providedIn: 'root' })
export class StationsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly scope = inject(SessionScope);
  private readonly branches = inject(BranchContextService);
  private readonly _list = signal<readonly StationDto[]>([]);
  private readonly _loaded = signal(false);
  private loading: Promise<void> | null = null;
  /** The branch the list in hand was asked for (null: none was named); undefined: not read yet. */
  private readFor: string | null | undefined = undefined;

  readonly list = this._list.asReadonly();
  /** The list was read at least once for this person: until then an empty list means "not known yet", not "no stations". */
  readonly loaded = this._loaded.asReadonly();

  constructor() {
    this.scope.register('StationsService', () => { this._list.set([]); this._loaded.set(false); this.loading = null; this.readFor = undefined; });
    effect(() => {
      const branch = this.branches.activeId();
      untracked(() => { if (this._loaded() && branch !== null && branch !== this.readFor) void this.load(true); });
    });
  }

  load(force = false): Promise<void> {
    if (!this.auth.tenantId()) return Promise.resolve();
    if (this.loading && !force) return this.loading;
    const generation = this.scope.generation;
    this.loading = this.read(generation);
    return this.loading;
  }

  private async read(generation: number): Promise<void> {
    try {
      await this.branches.load();
      const branchId = this.branches.activeId();
      const l = await firstValueFrom(this.http.get<ApiEnvelope<StationDto[]>>('/api/v1/me/stations', branchId ? { params: { branchId } } : {}).pipe(unwrap()));
      if (this.scope.isCurrent(generation)) { this._list.set(l); this._loaded.set(true); this.readFor = branchId; }   // an answer that arrives after someone else signed in is thrown away
    } catch { /* the list stays as it was; "loaded" is not set by a failed read */ }
  }
}
