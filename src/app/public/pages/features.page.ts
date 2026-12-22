import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Cloud, Droplets, KeyRound, LucideAngularModule, LucideIconData, Network, Wine } from 'lucide-angular';
import { REGISTER_URL } from '../site';

interface Module {
  id: string;
  icon: LucideIconData;
  title: string;
  summary: string;
  points: readonly string[];
}

@Component({
    selector: 'zp-features-page',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink, LucideAngularModule],
    template: `
    <section class="container-page pb-8 pt-16 text-center sm:pt-24">
      <p class="eyebrow">Platform</p>
      <h1 class="mx-auto mt-3 max-w-3xl text-4xl font-bold sm:text-5xl">POS features for every shift: tills, stock control, kitchen display, purchasing and reports</h1>
      <p class="mx-auto mt-5 max-w-2xl text-lg text-slate-700 dark:text-slate-300">Five modules in one cloud POS platform for restaurants, bars and shops. Adopt what you need today and switch on more as you grow. See what each kind of business can do: <a routerLink="/industries/restaurant-pos" class="underline">restaurants</a>, <a routerLink="/industries/bar-pos" class="underline">bars</a>, <a routerLink="/industries/retail-pos" class="underline">retail</a> and <a routerLink="/industries/multi-branch-pos" class="underline">multi-branch businesses</a>.</p>
      <nav aria-label="Modules" class="mt-8 flex flex-wrap justify-center gap-2">
        @for (m of modules; track m.id) {
          <a
            [href]="'#module-' + m.id"
            (click)="jump($event, m.id)"
            class="rounded-full border border-line-light px-4 py-1.5 text-sm font-medium text-navy-900 hover:border-brand hover:text-brand dark:border-line-dark dark:text-slate-200 dark:hover:border-glow-400 dark:hover:text-glow-400"
          >Module {{ m.id }}</a>
        }
      </nav>
    </section>

    <div class="container-page space-y-6 pb-16">
      @for (m of modules; track m.id) {
        <article [id]="'module-' + m.id" class="scroll-mt-24 rounded-3xl border border-line-light bg-white p-6 shadow-card sm:p-10 dark:border-line-dark dark:bg-navy-900/60 dark:shadow-none">
          <div class="grid gap-8 lg:grid-cols-[1fr_1.2fr]">
            <div>
              <span class="zp-badge">Module {{ m.id }}</span>
              <span class="mt-5 grid h-14 w-14 place-items-center rounded-2xl bg-brand-gradient text-white shadow-glow-sm">
                <lucide-icon [img]="m.icon" [size]="28" aria-hidden="true" />
              </span>
              <h2 class="mt-5 text-2xl font-bold sm:text-3xl">{{ m.title }}</h2>
              <p class="mt-3 text-slate-700 dark:text-slate-300">{{ m.summary }}</p>
            </div>
            <ul class="space-y-3">
              @for (p of m.points; track p) {
                <li class="flex gap-3 rounded-xl border border-line-light bg-slate-50 p-4 dark:border-line-dark dark:bg-surface-dark/60">
                  <span aria-hidden="true" class="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand dark:bg-glow-400"></span>
                  <span>{{ p }}</span>
                </li>
              }
            </ul>
          </div>
        </article>
      }
    </div>

    <section class="container-page pb-24 text-center">
      <h2 class="text-3xl font-bold">Ready to see it in your restaurant, bar or shop?</h2>
      <div class="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
        <a [routerLink]="onboardingUrl" class="zp-btn zp-btn-primary zp-btn-lg">Start Free Trial</a>
        <a routerLink="/contact" class="zp-btn zp-btn-secondary zp-btn-lg">Book a Live Demo</a>
      </div>
    </section>
  `
})
export class FeaturesPageComponent {
  protected readonly onboardingUrl = REGISTER_URL;

  protected readonly modules: readonly Module[] = [
    {
      id: '01',
      icon: Wine,
      title: 'Point of Sale: High-Speed Billing, Barcode Checkout and Kitchen Display Routing',
      summary: 'A touch-first checkout for the pace of a packed bar, a restaurant service and a busy shop counter.',
      points: ['Tabs and bills opened on tables, with options, notes and seat numbers on each item', 'Split a bill onto new bills, merge bills or move a bill to another table', 'Orders routed to the bar, the kitchen and other stations, each with its own ticket on Bar Orders or the Kitchen Display', 'Guests can order, call a waiter or ask for the bill from a QR code on the table (with a plan that includes table ordering)', 'Barcode scanning at the till; receipts printed or shared by WhatsApp, e-mail, SMS or a QR code', 'Gift cards, loyalty points and laybys; cash, card and transfer payments recorded', 'Shifts with cash counts, and a supervisor\'s review of big cash differences']
    },
    {
      id: '02',
      icon: Droplets,
      title: 'Inventory, Recipes and Purchasing: Stock Control and Food Cost',
      summary: 'Know what you hold, what each dish costs and where stock went.',
      points: ['Recipes use up ingredients in millilitres, grams or each as dishes and drinks are sold', 'Stock cards with units, packages, stock groups, bins, shelf and barcode labels, and items added many at a time from a spreadsheet', 'Stock takes counted on the website or on the phone, even without a signal; adjustments with a reason, and a second person above the limit you set', 'Food Cost shows what each dish costs and the price that reaches your target; production batches, prep lists and expiry alerts for the kitchen', 'Purchase orders approved by a second person and shared with the supplier by a link, goods receiving with expiry dates, and supplier payments', 'Bottle audits by weight, typed in by hand or read from a Bluetooth scale that uses the standard weight service, with the difference from the book stock shown', 'An audit trail for every count, adjustment and void']
    },
    {
      id: '03',
      icon: Network,
      title: 'Multi-Branch Management, Head Office and Reporting',
      summary: 'Run one branch or many from a single company.',
      points: ['Head Office shows your branches side by side', 'Prices and menus set for the company, a price list or one branch, now or from a date', 'Each person sees only the branches they work at, and a new branch is not shown to existing staff until you give it to them', 'Your own logo and colours through Branding, and every company sees only its own data', 'A ledger with a profit and loss report, a trial balance and a balance sheet (management accounts, not audited statements)', 'Tax rates by date and branch, with the tax on every bill and report shown rate by rate', 'A business type chosen at registration sets the starting words, modules and roles for a bar, restaurant, supermarket or other shop']
    },
    {
      id: '04',
      icon: Cloud,
      title: 'Offline Selling and the Android Phone App',
      summary: 'Cash sales do not stop when the internet does.',
      points: ['The till and the phone app save cash sales on the device and send them in order when the connection returns', 'Every sale carries an ID made on the device, so a replayed sale is never counted twice', 'A stock take can be counted offline on the phone, and the phone\'s offline database is encrypted', 'Card and bank-transfer payments, loyalty points, gift cards, discounts, voids and refunds need a connection and say so', 'The Android phone app is for waiters, tills, stock counts and owners, with notifications for what needs a person', 'No iPhone app yet']
    },
    {
      id: '05',
      icon: KeyRound,
      title: 'Staff Roles, PINs and Plan-Based Access',
      summary: 'The right access for every role, and the right features for every plan.',
      points: ['Fast sign-in with a staff code and PIN', 'Permissions mapped to explicit screens and actions: voids, discounts, refunds, stock adjustments and approvals', 'Enforced in the screens and independently on the server for every request', 'A supervisor types their own code and PIN to approve every void', 'Plan modules can be full, read-only or locked', 'Two people for the risky things: the person who starts it is often not the one who may finish it']
    }
  ];

  protected jump(event: Event, id: string): void {
    event.preventDefault();
    document.getElementById(`module-${id}`)?.scrollIntoView({ behavior: 'smooth' });
  }
}
