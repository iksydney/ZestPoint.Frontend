import { ChangeDetectionStrategy, Component } from '@angular/core';
import { Building2, Droplets, KeyRound, LucideAngularModule, LucideIconData, Truck, WifiOff, Wine } from 'lucide-angular';

interface Pillar {
  icon: LucideIconData;
  title: string;
  body: string;
}

@Component({
    selector: 'zp-feature-grid',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [LucideAngularModule],
    template: `
    <section class="section" aria-labelledby="pillars-heading">
      <div class="container-page">
        <div class="mx-auto max-w-2xl text-center">
          <p class="eyebrow">Core pillars</p>
          <h2 id="pillars-heading" class="mt-3 text-3xl font-bold sm:text-4xl">Everything a high-volume venue needs, nothing it doesn't</h2>
        </div>
        <ul class="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          @for (p of pillars; track p.title) {
            <li>
              <div class="zp-card h-full hover:-translate-y-1 hover:border-brand/50 dark:hover:border-glow-400/50 dark:hover:shadow-glow-sm">
                <span class="mb-4 grid h-12 w-12 place-items-center rounded-xl bg-brand-50 text-brand dark:bg-glow-400/10 dark:text-glow-400">
                  <lucide-icon [img]="p.icon" [size]="24" aria-hidden="true" />
                </span>
                <h3 class="text-lg font-semibold">{{ p.title }}</h3>
                <p class="mt-2 text-slate-700 dark:text-slate-300">{{ p.body }}</p>
              </div>
            </li>
          }
        </ul>
      </div>
    </section>
  `
})
export class FeatureGridComponent {
  protected readonly pillars: readonly Pillar[] = [
    { icon: Wine, title: 'Fast Checkout, Tabs and Split Bills', body: 'Open tabs on tables, split a bill onto new bills, merge bills or move one to another table, and scan barcodes at the till, without slowing the line.' },
    { icon: Droplets, title: 'Recipes and Stock Control', body: 'Recipes use up ingredients in millilitres, grams or each as you sell. Stock is kept by item with units, packages, bins and expiry dates, and every movement is written down.' },
    { icon: Truck, title: 'Purchasing and Goods Receiving', body: 'Purchase orders that a second person approves, goods received against the order with their expiry dates, and supplier payments recorded.' },
    { icon: KeyRound, title: 'Staff Roles, PINs and an Audit Trail', body: 'Roles list exactly which screens and actions each person may use, checked again on the server, and every void, discount and refund is written to an activity log.' },
    { icon: Building2, title: 'Branches and Head Office', body: 'Run one branch or many. Head Office shows your branches side by side and sets prices from one place, and each person sees only the branches they work at.' },
    { icon: WifiOff, title: 'Cash Sales That Survive an Outage', body: 'The till and the phone app keep taking cash when the connection drops and send the sales in order when it returns, so nothing is lost or counted twice.' }
  ];
}
