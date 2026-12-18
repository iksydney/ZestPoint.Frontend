import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiEnvelope } from '../models/api.model';
import { navFor } from '../navigation/app-nav';
import { unwrap } from '../services/api.util';
import { AuthService } from '../services/auth.service';
import { SessionScope } from '../services/session-scope.service';
import { platformTourByKey, platformTourForUrl } from './platform-tours';
import { APP_TOUR, TOURS, TourDefinition, TourStep, stepsSince, tourByKey, tourForNav } from './tours';

interface TourProgressDto { key: string; version: number; skipped: boolean }

export interface ActiveTour {
  readonly tour: TourDefinition;
  readonly steps: readonly TourStep[];
  readonly index: number;
  /** True when only what changed since the person's last visit is being shown. */
  readonly changesOnly: boolean;
}

const AUTO_KEY = 'zp.tours.auto';
/**
 * Where what an operator of the console had seen was kept before the server had a place for it (one entry for each operator); see platform-tours.ts. It is now only the fallback for a server that cannot be
 * reached, and what it holds is sent to the server once, when the server can be reached (FND-326).
 */
const PLATFORM_SEEN_KEY = 'zp.platform.tours.';

/**
 * Runs the guided tours and remembers, on the person's account, which ones they have seen (and at which version).
 *
 * A tour starts by itself the first time: the tour of the application after the first sign-in, and a screen's own tour the first time
 * that screen is opened. If a tour has changed since the person took it, they are shown only what changed. Anything can be taken again
 * from Help. If what the person has seen cannot be read from the server, nothing starts by itself: a tour is never forced on someone
 * who may already have taken it.
 */
@Injectable({ providedIn: 'root' })
export class TourService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly scope = inject(SessionScope);

  private readonly seen = signal<ReadonlyMap<string, number> | null>(null);
  private loadedFor: string | null = null;
  private loading: Promise<void> | null = null;

  private readonly _active = signal<ActiveTour | null>(null);
  readonly active = this._active.asReadonly();
  readonly step = computed<TourStep | null>(() => { const a = this._active(); return a ? a.steps[a.index] ?? null : null; });
  /** The step on show lives in the side menu, which on a phone is a drawer that has to be opened for it. */
  readonly wantsMenu = computed(() => this.step()?.menu === true);
  /** Steps that should have been on screen and were not, in the tour now running. More than none means a tour is out of date. */
  readonly missing = signal<readonly string[]>([]);

  constructor() {
    // Which tours a person has seen, and the tour on screen, are theirs: anyone else signing in on the same page starts with neither.
    this.scope.register('TourService', () => { this.seen.set(null); this.loadedFor = null; this.loading = null; this._active.set(null); this.missing.set([]); });
  }

  /**
   * Tours start by themselves everywhere except the automated browser tests, where one popping up would get in the way of every other
   * test; the tour's own test switches them on for itself.
   */
  private autoEnabled(): boolean {
    try { if (localStorage.getItem(AUTO_KEY) === 'on') return true; } catch { /* storage may be blocked */ }
    return (environment as { toursAutoStart?: boolean }).toursAutoStart !== false;
  }

  /** What this person has seen, read once per sign-in. */
  private load(): Promise<void> {
    const who = this.auth.membership()?.id ?? null;
    if (!who) return Promise.resolve();
    if (this.loadedFor !== who || !this.loading) {
      this.loadedFor = who;
      this.seen.set(null);
      const generation = this.scope.generation;
      this.loading = firstValueFrom(this.http.get<ApiEnvelope<TourProgressDto[]>>('/api/v1/me/tours').pipe(unwrap()))
        .then((rows) => { if (this.scope.isCurrent(generation)) this.seen.set(new Map(rows.map((r) => [r.key, r.version]))); })
        .catch(() => { if (this.scope.isCurrent(generation)) this.seen.set(null); });
    }
    return this.loading;
  }

  /** The tour of the screen at this address, if it has one. */
  screenTour(url: string): TourDefinition | null {
    return tourForNav(navFor(url)?.key);
  }

  /** Called when the person lands on a screen: starts what they have not seen yet, if anything. */
  async arrived(url: string): Promise<void> {
    if (!this.autoEnabled() || this._active()) return;
    await this.load();
    const seen = this.seen();
    if (!seen || this._active()) return;
    for (const tour of [tourByKey(APP_TOUR), this.screenTour(url)]) {
      if (!tour) continue;
      const version = seen.get(tour.key) ?? null;
      if (version !== null && version >= tour.version) continue;
      const steps = stepsSince(tour, version);
      // A newer version with nothing to show (a correction to the wording, say) is simply marked as seen.
      if (steps.length === 0) { void this.remember(tour, false); continue; }
      this.begin(tour, steps, version !== null);
      return;
    }
  }

  /** Starts a tour from the beginning because the person asked for it. */
  start(key: string): void {
    const tour = tourByKey(key);
    if (tour) this.begin(tour, tour.steps, false);
  }

  // ---- the operator console's tours (platform-tours.ts): the same host and the same steps, but what an operator has seen is kept on the server for their account (`/api/v1/platform/me/tours`, FND-326) ----

  /** The tour of the console screen at this address, if it has one. */
  platformScreenTour(url: string): TourDefinition | null {
    return platformTourForUrl(url);
  }

  /** Called when an operator lands on a console screen: starts its tour if they have not seen it (or only what changed since they did). */
  async arrivedPlatform(url: string, operator: string | null): Promise<void> {
    if (!operator || !this.autoEnabled() || this._active()) return;
    const tour = platformTourForUrl(url);
    if (!tour) return;
    this.platformOperator = operator;
    const seen = await this.loadPlatform(operator);
    // Neither the server nor this browser's storage can say what was seen, or the operator has gone from the console meanwhile: nothing starts by itself, as with the company tours.
    if (!seen || this.platformOperator !== operator || this._active()) return;
    const version = seen.get(tour.key) ?? null;
    if (version !== null && version >= tour.version) return;
    const steps = stepsSince(tour, version);
    if (steps.length === 0) { void this.rememberPlatform(tour, false); return; }
    this.begin(tour, steps, version !== null);
  }

  /** Starts a console tour from the beginning because the operator asked for it. */
  startPlatform(key: string, operator: string | null): void {
    const tour = platformTourByKey(key);
    if (!tour || !operator) return;
    this.platformOperator = operator;
    this.begin(tour, tour.steps, false);
  }

  /** The operator leaves the console (or signs out): a console tour on screen is put away without being counted as seen. */
  leavePlatform(): void {
    const a = this._active();
    if (a && platformTourByKey(a.tour.key)) { this._active.set(null); this.missing.set([]); }
    this.platformOperator = null;
    this.platformSeenMap = null;
    this.platformLoadedFor = null;
    this.platformLoading = null;
  }

  private platformOperator: string | null = null;
  /** What the operator in the console has seen, read once for them (null until read, and when nothing could say). */
  private platformSeenMap: Map<string, number> | null = null;
  private platformLoadedFor: string | null = null;
  private platformLoading: Promise<Map<string, number> | null> | null = null;

  /**
   * What this operator has seen, from the server. A server that cannot be reached is not allowed to start a tour the operator may already have taken: this browser's own record (kept by an earlier version of the console, or by
   * a try that could not reach the server) is read instead, and when that cannot be read either the answer is null. What this browser holds is sent up the first time the server can be reached, and then taken out of the browser.
   */
  private loadPlatform(operator: string): Promise<Map<string, number> | null> {
    if (this.platformLoadedFor !== operator || !this.platformLoading) {
      this.platformLoadedFor = operator;
      this.platformSeenMap = null;
      this.platformLoading = this.readPlatform(operator);
    }
    return this.platformLoading;
  }

  private async readPlatform(operator: string): Promise<Map<string, number> | null> {
    const browser = this.browserSeen(operator);
    let seen: Map<string, number>;
    try {
      const rows = await firstValueFrom(this.http.get<ApiEnvelope<TourProgressDto[]>>('/api/v1/platform/me/tours').pipe(unwrap()));
      seen = new Map(rows.map((r) => [r.key, r.version]));
    } catch {
      if (this.platformLoadedFor !== operator) return null;
      this.platformSeenMap = browser;
      return browser;
    }
    if (this.platformLoadedFor !== operator) return null;
    if (browser && browser.size > 0) {
      // One time only: the progress this browser holds goes to the server (the larger version wins there), and the browser's own record is cleared once the server has taken or refused every entry.
      let settled = true;
      for (const [key, version] of browser) {
        if ((seen.get(key) ?? 0) >= version) continue;
        try { await firstValueFrom(this.http.put<ApiEnvelope<TourProgressDto>>(`/api/v1/platform/me/tours/${encodeURIComponent(key)}`, { version, skipped: false }).pipe(unwrap())); seen.set(key, version); }
        catch (err) { const status = (err as { status?: number }).status ?? 0; if (status === 0 || status >= 500) settled = false; }
      }
      if (settled) { try { localStorage.removeItem(PLATFORM_SEEN_KEY + operator); } catch { /* storage may be blocked */ } }
    }
    this.platformSeenMap = seen;
    return seen;
  }

  /** This browser's own record of what an operator has seen: null when the storage cannot be read, an empty map when nothing was kept. */
  private browserSeen(operator: string): Map<string, number> | null {
    try {
      const raw = localStorage.getItem(PLATFORM_SEEN_KEY + operator);
      if (!raw) return new Map();
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return new Map(Object.entries(parsed).filter((e): e is [string, number] => typeof e[1] === 'number'));
    } catch { return null; }
  }

  private async rememberPlatform(tour: TourDefinition, skipped: boolean): Promise<void> {
    const operator = this.platformOperator;
    if (!operator) return;
    const seen = new Map(this.platformSeenMap ?? this.browserSeen(operator) ?? []);
    if ((seen.get(tour.key) ?? 0) >= tour.version) return;
    seen.set(tour.key, tour.version);
    if (this.platformOperator === operator) this.platformSeenMap = seen;
    try { await firstValueFrom(this.http.put<ApiEnvelope<TourProgressDto>>(`/api/v1/platform/me/tours/${encodeURIComponent(tour.key)}`, { version: tour.version, skipped }).pipe(unwrap())); }
    catch {
      // The server could not be reached: this browser keeps it, and sends it up the next time the server can be reached.
      try { localStorage.setItem(PLATFORM_SEEN_KEY + operator, JSON.stringify(Object.fromEntries(seen))); }
      catch { /* not saved: the tour is offered once more */ }
    }
  }

  private begin(tour: TourDefinition, steps: readonly TourStep[], changesOnly: boolean): void {
    this.missing.set([]);
    this._active.set({ tour, steps, index: 0, changesOnly });
  }

  next(): void {
    const a = this._active();
    if (!a) return;
    if (a.index >= a.steps.length - 1) { this.finish(false); return; }
    this._active.set({ ...a, index: a.index + 1 });
  }

  back(): void {
    const a = this._active();
    if (a && a.index > 0) this._active.set({ ...a, index: a.index - 1 });
  }

  /** The step's target is not on screen: it is left out, and noted if it should have been there. */
  skipStep(direction: 1 | -1): void {
    const a = this._active();
    if (!a) return;
    const step = a.steps[a.index];
    if (step && !step.optional && !this.missing().includes(step.id)) this.missing.update((m) => [...m, step.id]);
    const index = a.index + direction;
    if (index < 0) { this.next(); return; }
    if (index > a.steps.length - 1) { this.finish(false); return; }
    this._active.set({ ...a, index });
  }

  /** Ends the tour. Leaving early still counts as seen: nobody is shown the same tour twice unless they ask. */
  finish(skipped: boolean): void {
    const a = this._active();
    if (!a) return;
    this._active.set(null);
    void this.remember(a.tour, skipped);
  }

  private async remember(tour: TourDefinition, skipped: boolean): Promise<void> {
    // A console tour is kept on the server for the operator, through the operator's own routes (an operator's token is not a company's, and the company's tour routes know nothing of it).
    if (platformTourByKey(tour.key)) { await this.rememberPlatform(tour, skipped); return; }
    const seen = new Map(this.seen() ?? []);
    if ((seen.get(tour.key) ?? 0) >= tour.version) return;
    seen.set(tour.key, tour.version);
    this.seen.set(seen);
    try { await firstValueFrom(this.http.put<ApiEnvelope<TourProgressDto>>(`/api/v1/me/tours/${encodeURIComponent(tour.key)}`, { version: tour.version, skipped }).pipe(unwrap())); }
    catch { /* not saved: the worst that happens is the tour is offered once more on another device */ }
  }

  /** Forgets everything this person has seen, so each tour is offered again as they move around. */
  async startOver(): Promise<void> {
    await firstValueFrom(this.http.delete<ApiEnvelope<boolean>>('/api/v1/me/tours').pipe(unwrap()));
    this.seen.set(new Map());
  }

  /** Every tour and whether this person has seen its current version (for the Help menu). */
  readonly catalogue = computed(() => TOURS.map((t) => ({ tour: t, seen: (this.seen()?.get(t.key) ?? 0) >= t.version })));
}
