import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiEnvelope } from '../models/api.model';
import { StationDto } from '../models/ops.model';
import { unwrap } from './api.util';
import { AuthService } from './auth.service';
import { SessionScope } from './session-scope.service';

/**
 * The stations in use, by name, for the pickers on the stock group and stock card screens. Read once per signed-in person and kept.
 *
 * The list belongs to a company (names) AND to the person (`worksHere`), and signing out is an in-app navigation that does not reload the page,
 * so a service that kept its first answer for the whole page session showed one company's station names to the next company, or the next person's
 * stations to the one after them (FND-176). It joins `SessionScope`: when anyone else signs in (or out) the list is empty at once and `loaded`
 * is false, the next `load()` reads it again, and an answer that arrives after that is thrown away. Nothing is asked of the server before
 * somebody is signed in.
 */
@Injectable({ providedIn: 'root' })
export class StationsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly scope = inject(SessionScope);
  private readonly _list = signal<readonly StationDto[]>([]);
  private readonly _loaded = signal(false);
  private loading: Promise<void> | null = null;

  readonly list = this._list.asReadonly();
  /** The list was read at least once for this person: until then an empty list means "not known yet", not "no stations". */
  readonly loaded = this._loaded.asReadonly();

  constructor() {
    this.scope.register('StationsService', () => { this._list.set([]); this._loaded.set(false); this.loading = null; });
  }

  load(force = false): Promise<void> {
    if (!this.auth.tenantId()) return Promise.resolve();
    if (this.loading && !force) return this.loading;
    const generation = this.scope.generation;
    this.loading = firstValueFrom(this.http.get<ApiEnvelope<StationDto[]>>('/api/v1/me/stations').pipe(unwrap()))
      .then((l) => { if (this.scope.isCurrent(generation)) { this._list.set(l); this._loaded.set(true); } })   // an answer that arrives after someone else signed in is thrown away
      .catch(() => undefined);
    return this.loading;
  }
}
