import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { PriceLookupApi } from '../../core/services/price-lookup.service';
import { ZpIconComponent } from '../../shared/ui/zp-icon.component';

/**
 * An item's picture on the price look-up, or a plain neutral placeholder when it has none (never a broken image). The picture is an authorised image, so it is fetched as a blob with the
 * signed-in session and shown from an object address that is revoked when the picture is replaced or the screen goes: the token is never put into an address. It fills the box the parent gives it.
 */
@Component({
  selector: 'zp-lookup-picture',
  imports: [ZpIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (src(); as address) {
      <img class="h-full w-full object-contain" [src]="address" [alt]="name()" data-testid="lookup-picture-image" />
    } @else {
      <span class="grid h-full w-full place-items-center text-ink/50" aria-hidden="true" data-testid="lookup-picture-placeholder"><zp-icon name="box" [size]="iconSize()" /></span>
    }
  `,
  styles: [':host { display: block; width: 100%; height: 100%; }']
})
export class LookupPictureComponent {
  private readonly api = inject(PriceLookupApi);

  readonly itemId = input.required<string>();
  readonly branchId = input.required<string>();
  readonly name = input.required<string>();
  /** The server says the item has a picture (`hasPicture`); when it does not, nothing is asked for. */
  readonly has = input.required<boolean>();
  readonly iconSize = input(40);

  protected readonly src = signal<string | null>(null);

  constructor() {
    effect((onCleanup) => {
      const id = this.itemId();
      const branch = this.branchId();
      const has = this.has();
      this.src.set(null);
      if (!has) return;
      let address: string | null = null;
      let gone = false;
      const request = this.api.picture(id, branch).subscribe({
        next: (blob) => { if (!gone) { address = URL.createObjectURL(blob); this.src.set(address); } },
        // A picture that cannot be read leaves the placeholder: the item is still priced, and the price is what the screen is for.
        error: () => undefined
      });
      onCleanup(() => { gone = true; request.unsubscribe(); if (address) URL.revokeObjectURL(address); });
    });
  }
}
