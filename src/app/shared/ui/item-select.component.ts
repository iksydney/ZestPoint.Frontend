import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ItemFinder } from './item-finder';
import { SearchSelectComponent } from './search-select.component';

/**
 * The searchable list of stock items for a company whose catalogue may be larger than the 500 a screen can read at once (FND-209): the finder asks the server for what is typed and the
 * box shows what it finds (`zp-search-select` in its remote mode). It takes the same labels and test ids as `zp-search-select`, which is what it draws, so a screen changes only the tag.
 * The box names the chosen item from the finder, so an item chosen earlier, or one a saved record names, is still named after a later search no longer lists it.
 */
@Component({
    selector: 'zp-item-select',
    imports: [SearchSelectComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: 'block' },
    template: `
    <zp-search-select
      [remote]="true" [busy]="finder().searching()" [options]="finder().options()" [moreText]="finder().moreText()" [valueLabel]="finder().nameOf(value())"
      [value]="value()" [label]="label()" [ariaLabel]="ariaLabel()" [inputId]="inputId()" [testId]="testId()" [emptyLabel]="emptyLabel()" [noun]="noun()"
      [placeholder]="placeholder()" [disabled]="disabled()" [error]="error()" [inputClass]="inputClass()"
      (queryChange)="finder().find($event)" (valueChange)="valueChange.emit($event)" (blurred)="blurred.emit()" />
  `
})
export class ItemSelectComponent {
  readonly finder = input.required<ItemFinder>();
  readonly value = input<string | null | undefined>(null);
  readonly label = input('');
  readonly ariaLabel = input<string | null>(null);
  readonly inputId = input<string | null>(null);
  readonly testId = input('item-select');
  readonly emptyLabel = input<string | null>(null);
  readonly noun = input<string | null>('item');
  readonly placeholder = input('Search items by name, code or barcode');
  readonly disabled = input(false);
  readonly error = input<string | null>(null);
  readonly inputClass = input('app-input');

  readonly valueChange = output<string>();
  readonly blurred = output<void>();
}
