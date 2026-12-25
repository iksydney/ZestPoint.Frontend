import { ChangeDetectionStrategy, Component } from '@angular/core';
import { PricingPreviewComponent } from './pricing-preview.component';

@Component({
    selector: 'zp-pricing-page',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [PricingPreviewComponent],
    template: `
    <section class="container-page pb-2 pt-16 text-center sm:pt-24">
      <h1 class="mx-auto max-w-3xl text-4xl font-bold sm:text-5xl">POS pricing for bars, restaurants and shops</h1>
      <p class="mx-auto mt-5 max-w-2xl text-lg text-slate-700 dark:text-slate-300">Compare the ZestPoint plans, from one site to many, or build your own, and pay monthly or save with a yearly plan. A new company starts on a free trial.</p>
    </section>
    <zp-pricing-preview [full]="true" />`
})
export class PricingPageComponent {}
