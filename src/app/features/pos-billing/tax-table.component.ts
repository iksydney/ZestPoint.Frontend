import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { sum2 } from '../../core/offline/order-calc';
import type { TaxSummaryRowDto } from '../../core/models/tax.model';

/**
 * A bill's tax by rate: the net, the tax and the gross of the lines at each rate, then the totals. Net plus tax is gross on every row and the rows add up to the bill, because the server (and the
 * till's own copy of its maths) cuts the cents that way. Shown only where a bill has more than one rate; a bill with one is told by its single Tax line. The figures are the bill's, never worked
 * out here beyond adding the rows.
 */
@Component({
  selector: 'zp-tax-table',
  standalone: true,
  imports: [DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <table class="w-full table-fixed text-xs" [attr.data-testid]="testId()">
      <caption class="sr-only">Tax by rate</caption>
      <thead>
        <tr class="text-ink/80">
          <th scope="col" class="w-[34%] text-left font-semibold">Rate</th>
          <th scope="col" class="text-right font-semibold">Net</th>
          <th scope="col" class="text-right font-semibold">Tax</th>
          <th scope="col" class="text-right font-semibold">Gross</th>
        </tr>
      </thead>
      <tbody>
        @for (r of rows(); track $index) {
          <tr [attr.data-testid]="'tax-row-' + r.name">
            <th scope="row" class="break-words text-left font-normal">{{ r.name }}@if (!r.isExempt) { {{ r.percent | number: '1.0-4' }}% }</th>
            <td class="text-right" data-col="net">{{ r.net | number: '1.2-2' }}</td>
            <td class="text-right" data-col="tax">{{ r.tax | number: '1.2-2' }}</td>
            <td class="text-right" data-col="gross">{{ r.gross | number: '1.2-2' }}</td>
          </tr>
        }
      </tbody>
      <tfoot>
        <tr class="border-t border-ink/10 font-semibold" [attr.data-testid]="testId() + '-total'">
          <th scope="row" class="text-left">Total</th>
          <td class="text-right" data-col="net">{{ totals().net | number: '1.2-2' }}</td>
          <td class="text-right" data-col="tax">{{ totals().tax | number: '1.2-2' }}</td>
          <td class="text-right" data-col="gross">{{ totals().gross | number: '1.2-2' }}</td>
        </tr>
      </tfoot>
    </table>
  `
})
export class TaxTableComponent {
  readonly rows = input.required<readonly TaxSummaryRowDto[]>();
  readonly testId = input('bill-tax-summary');

  protected readonly totals = computed(() => ({
    net: sum2(...this.rows().map((r) => r.net)),
    tax: sum2(...this.rows().map((r) => r.tax)),
    gross: sum2(...this.rows().map((r) => r.gross))
  }));
}
