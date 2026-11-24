import { Injectable } from '@angular/core';

/**
 * The one place that knows WHO is signed in on this page and makes everything that holds somebody's data let go of it the moment that changes.
 *
 * Why it exists: the application is one page. Signing out is a navigation inside it, and a refresh that finds another person's cookie (another
 * tab signed in as someone else) replaces the session with no sign-out at all. A root-provided service lives for the whole page, so what it held
 * for the last person or company was still there, and shown, to the next one until something happened to read it again (FND-176, FND-188).
 *
 * How it works: `AuthService` calls `switchTo` with the identity (`<company>:<person>`, or null for nobody) BEFORE it makes a new session visible,
 * so by the time anything can read the new person's session every registered store has already been emptied. It is synchronous on purpose: an
 * effect on the session would run after the change and leave a frame in which the new person is looking at the old one's data.
 *
 * How a store joins (the rule for any store added later): hold something per person or per company in a root-provided service? Register a reset
 * in its constructor, `inject(SessionScope).register('MyStore', () => this.forget())`, and guard each asynchronous read with `generation`, so an
 * answer that arrives after the person changed is thrown away instead of shown (see `isCurrent`). `e2e/session-scope-audit.spec.ts` fails for a
 * root service that keeps state and neither joins nor is listed there with the reason it does not need to.
 *
 * What does NOT belong here: the offline queue and the cached lookups in IndexedDB (tenant- and person-keyed on their own, and a queue of unsynced
 * sales must survive a sign-out), and per-browser preferences (theme choice, muted sound, folded menu, last venue typed at sign-in).
 */
@Injectable({ providedIn: 'root' })
export class SessionScope {
  private readonly resets = new Map<string, () => void>();
  private identity: string | null = null;
  private count = 0;

  /** Goes up every time the signed-in person or company changes (sign-out included). Something started under one number must not show its answer under another. */
  get generation(): number { return this.count; }

  /** True while nobody else has signed in (or out) since `generation` was read: the answer to a request started then still belongs to the person looking. */
  isCurrent(generation: number): boolean { return generation === this.count; }

  /**
   * Registers what to do to forget the last person's data. `name` identifies the store (registering the same name again replaces it, so a store
   * that is created twice, as in a test, is not reset twice). The reset runs synchronously and must leave the store as it is at start-up.
   */
  register(name: string, reset: () => void): void {
    this.resets.set(name, reset);
  }

  /**
   * Called by `AuthService` before a different person (or nobody) becomes the session. Does nothing when it is the same person, so a token renewal
   * or a reload of the session's rights costs nothing. One store failing to reset must not leave the others holding the last person's data, so each
   * is tried and every failure is logged.
   */
  switchTo(identity: string | null): void {
    if (identity === this.identity) return;
    this.identity = identity;
    this.count++;
    for (const [name, reset] of this.resets) {
      try { reset(); } catch (err) { console.error(`SessionScope: ${name} could not forget the previous person's data.`, err); }
    }
  }
}
