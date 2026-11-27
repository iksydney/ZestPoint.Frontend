import { DestroyRef, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { InventoryItemDto } from '../../core/models/ops.model';
import { toApiError } from '../../core/services/api.util';
import { InventoryApi } from '../../core/services/ops.services';
import { SelectOption } from './search-select.component';

/** How many items the server is asked for each time. A person who wants one that is not listed types more of its name, code or barcode. */
const LISTED = 50;
/** How many items `ensure` reads at the same time. */
const READ_TOGETHER = 6;
/** Lower case with the accents taken off, so a word typed in any case finds the item (as the searchable list does for the entries it holds). */
const fold = (s: string): string => s.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();
/** How long after the last key the server is asked (nothing typed is asked at once). */
const WAIT_MS = 250;

export interface ItemFinderOptions {
  /** What is asked of the server besides the words typed (the branch whose stock is shown, only the items in use). Read at each search, so a branch that changed is used. */
  readonly ask?: () => { readonly branchId?: string; readonly active?: boolean; readonly tracksSerials?: boolean };
  /** How an item is listed. By default its name, with its part number under it. */
  readonly entry?: (item: InventoryItemDto) => SelectOption;
  /** Items to leave out of the list: the item itself, the ones already chosen, the ones that do not suit this box. Read each time the list is drawn. */
  readonly leave?: (item: InventoryItemDto) => boolean;
  /** How many the server is asked for each time (50 unless said). */
  readonly pageSize?: number;
  /** The line under the entries when the answer was cut short, for a box that leaves out some of what the server gave (`read` items were read of `total` that fit). */
  readonly cutShort?: (read: number, total: number, typed: string) => string;
}

/**
 * Finds stock items for a searchable list that must not be limited to the first 500 (FND-209). The server does the finding: what is typed goes to `GET inventory/items?search=`
 * (a part of the name, part number, barcode, description, group or another part number), a moment after the last key, and an answer to an older word is thrown away. The first
 * ones (nothing typed) are listed with a line that says it is only the first, so a company with thousands of items never has them all brought in.
 *
 * The finder remembers every item the server has given it, so a chosen item stays known (its figures and its name) after a later search no longer lists it, and `ensure` reads
 * the ones a saved record names that were never listed. Use it through `zp-item-select`, which wires it to the searchable list; one finder may serve every box of a table of lines.
 */
export class ItemFinder {
  private readonly known = signal<ReadonlyMap<string, InventoryItemDto>>(new Map());
  private readonly names = signal<ReadonlyMap<string, string>>(new Map());
  private readonly shown = signal<readonly InventoryItemDto[]>([]);
  private readonly note = signal<string | null>(null);
  /** The words the list on show answers (null: nothing yet, or the last ask failed). */
  private readonly asked = signal<string | null>(null);
  private seq = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Ends the promise of an ask that never went out because a newer word came first, so nobody waits for it for ever. */
  private release: (() => void) | null = null;

  /** True while the server is being asked, so the list says "Searching..." and Enter chooses nothing from the answer before. */
  readonly searching = signal(false);
  /** Set when the last search could not be made. */
  readonly failed = signal(false);
  /** The entries for the words typed. */
  readonly options = computed<readonly SelectOption[]>(() => this.shown().filter((i) => !this.leave(i)).map((i) => this.entry(i)));
  /** The line under the entries when the answer was cut short ("Showing the first 50 of 520 items..."). */
  readonly moreText = computed(() => (this.searching() ? null : this.note()));
  /** The server was asked for everything (nothing typed) and no item at all is left to list: the company has none that suits this box. */
  readonly nothing = computed(() => this.asked() === '' && !this.searching() && this.options().length === 0 && this.note() === null);

  constructor(
    private readonly inventory: InventoryApi,
    destroyed: DestroyRef,
    private readonly config: ItemFinderOptions
  ) {
    destroyed.onDestroy(() => { if (this.timer) clearTimeout(this.timer); });
  }

  private entry(item: InventoryItemDto): SelectOption { return (this.config.entry ?? ((i) => ({ value: i.id, label: i.name, description: i.sku ?? undefined })))(item); }
  private leave(item: InventoryItemDto): boolean { return this.config.leave?.(item) ?? false; }

  /** Asks the server which items fit what was typed (nothing typed: the first ones). Resolves when the list on show answers it. */
  find(typed: string): Promise<void> {
    const text = typed.trim();
    if (this.timer) clearTimeout(this.timer);
    this.release?.();
    this.release = null;
    if (text === this.asked() && !this.searching()) return Promise.resolve();   // the list on show already answers it
    const mine = ++this.seq;
    this.searching.set(true);
    return new Promise((done) => {
      this.release = done;
      this.timer = setTimeout(async () => {
        this.release = null;
        try {
          const page = await firstValueFrom(this.inventory.items({ ...this.config.ask?.(), search: text || undefined, pageSize: this.config.pageSize ?? LISTED }));
          if (mine !== this.seq) return;
          this.remember(page.items);
          this.shown.set(page.items);
          this.asked.set(text);
          this.failed.set(false);
          this.note.set(page.total <= page.items.length ? null
            : this.config.cutShort?.(page.items.length, page.total, text) ?? `Showing the first ${page.items.length} of ${page.total}${text ? ' that fit' : ' items'}. Type more of the name, code or barcode to narrow it.`);
        } catch (err) {
          if (mine !== this.seq) return;
          // With no connection a screen that works offline (a measurement saved on the device) can still pick from the items this device has already seen.
          const offline = toApiError(err).status === 0;
          const seen = offline ? this.seen(text) : [];
          this.shown.set(seen);
          this.asked.set(null);
          this.failed.set(true);
          this.note.set(!offline ? 'The items could not be searched. Type again to try once more.'
            : seen.length > 0 ? 'No connection: these are the items this device has already seen.' : 'No connection, and this device has not seen an item like that yet.');
        } finally {
          if (mine === this.seq) this.searching.set(false);
          done();
        }
      }, text === '' ? 0 : WAIT_MS);
    });
  }

  /** The items already known that fit the words (the way the server would look: a part of the name, part number or barcode), for when the server cannot be reached. */
  private seen(text: string): readonly InventoryItemDto[] {
    const terms = fold(text).split(/\s+/).filter(Boolean);
    const onlyActive = this.config.ask?.().active === true;
    return [...this.known().values()]
      .filter((i) => (!onlyActive || i.isActive) && terms.every((t) => fold(`${i.name} ${i.sku ?? ''} ${i.barcode ?? ''}`).includes(t)))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, this.config.pageSize ?? LISTED);
  }

  /** The item as the server last gave it (its figures too), for an id the box holds; null when it was never listed or read. */
  item(id: string | null | undefined): InventoryItemDto | null { return id ? this.known().get(id) ?? null : null; }

  /** What the box says for a chosen item that the list on show no longer holds; null while it is not known. */
  nameOf(id: string | null | undefined): string | null {
    if (!id) return null;
    const item = this.known().get(id);
    return item ? this.entry(item).label : this.names().get(id) ?? null;
  }

  /** Names an item that a saved record gives only by name (a recipe line), so its box can say it before the item is read. */
  name(id: string, text: string): void { this.names.update((m) => new Map(m).set(id, text)); }

  /** Reads the items a saved record names that were never listed (a recipe's substitute, a default bin's item), so the boxes can say their names. Items that cannot be read stay unnamed. */
  async ensure(ids: readonly (string | null | undefined)[]): Promise<void> {
    const missing = [...new Set(ids.filter((id): id is string => !!id && !this.known().has(id)))];
    for (let at = 0; at < missing.length; at += READ_TOGETHER) await Promise.all(missing.slice(at, at + READ_TOGETHER).map((id) => this.reread(id)));   // a few at a time: a record may name hundreds
  }

  /** Reads one item again, for its figures as they are now (the stock on hand after an adjustment). */
  async reread(id: string): Promise<void> {
    try { this.remember([await firstValueFrom(this.inventory.item(id, this.config.ask?.().branchId))]); } catch { /* the item is gone or may not be read: its box stays unnamed */ }
  }

  /** Forgets what was listed, so the next time the box opens it asks again (what it listed may be out of date). What is known about the items already chosen stays. */
  reset(): void {
    if (this.timer) clearTimeout(this.timer);
    this.release?.();
    this.release = null;
    this.seq++;
    this.asked.set(null);
    this.searching.set(false);
    this.failed.set(false);
    this.shown.set([]);
    this.note.set(null);
  }

  /** Forgets what is known about every item too, for a branch that changed: the stock figures it holds are another branch's. */
  forget(): void {
    this.reset();
    this.known.set(new Map());
  }

  private remember(items: readonly InventoryItemDto[]): void { this.known.update((m) => { const next = new Map(m); for (const i of items) next.set(i.id, i); return next; }); }
}

/** A finder for a screen's own use; call it in a field initializer (it needs the injection context). */
export function itemFinder(options: ItemFinderOptions = {}): ItemFinder {
  return new ItemFinder(inject(InventoryApi), inject(DestroyRef), options);
}
