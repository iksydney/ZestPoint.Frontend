import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { REGISTER_URL } from '../site';
import { FAQ_GROUPS } from '../seo/faq.data';

/**
 * The public FAQ. Every question and answer is shown in full (nothing is collapsed or hidden) and comes from seo/faq.data.ts, the same list the page's
 * FAQPage structured data is built from, so the two always say the same words.
 */
@Component({
    selector: 'zp-faq-page',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink],
    template: `
    <section class="container-page pb-6 pt-16 text-center sm:pt-24">
      <p class="eyebrow">FAQ</p>
      <h1 class="mx-auto mt-3 max-w-3xl text-4xl font-bold sm:text-5xl">Frequently asked questions about ZestPoint</h1>
      <p class="mx-auto mt-5 max-w-2xl text-lg text-slate-700 dark:text-slate-300">
        Straight answers about the POS, stock control, working offline, card payments and the phone app, including what ZestPoint does not do yet.
      </p>
      <nav aria-label="Question groups" class="mt-8 flex flex-wrap justify-center gap-2">
        @for (g of groups; track g.id) {
          <a
            [href]="'#' + g.id"
            (click)="jump($event, g.id)"
            class="rounded-full border border-line-light px-4 py-1.5 text-sm font-medium text-navy-900 hover:border-brand hover:text-brand dark:border-line-dark dark:text-slate-200 dark:hover:border-glow-400 dark:hover:text-glow-400"
          >{{ g.title }}</a>
        }
      </nav>
    </section>

    <div class="container-page mx-auto max-w-4xl space-y-12 pb-16 pt-6">
      @for (g of groups; track g.id) {
        <section [id]="g.id" class="scroll-mt-24" [attr.aria-labelledby]="g.id + '-heading'">
          <h2 [id]="g.id + '-heading'" class="text-2xl font-bold sm:text-3xl">{{ g.title }}</h2>
          <div class="mt-5 space-y-4">
            @for (e of g.entries; track e.id) {
              <article [id]="e.id" class="scroll-mt-24 zp-card">
                <h3 class="text-lg font-semibold text-navy-900 dark:text-white">{{ e.question }}</h3>
                <p class="mt-2 text-slate-700 dark:text-slate-300">{{ e.answer }}</p>
              </article>
            }
          </div>
        </section>
      }
    </div>

    <section class="container-page pb-24 text-center" aria-labelledby="faq-cta">
      <h2 id="faq-cta" class="text-3xl font-bold">Still have a question?</h2>
      <p class="mx-auto mt-3 max-w-xl text-slate-700 dark:text-slate-300">
        Read what each kind of business can do with ZestPoint, compare the plans, or ask us to show it running.
      </p>
      <p class="mt-4 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm font-medium">
        <a routerLink="/industries/restaurant-pos" class="text-brand underline dark:text-glow-400">Restaurant POS</a>
        <a routerLink="/industries/bar-pos" class="text-brand underline dark:text-glow-400">Bar POS</a>
        <a routerLink="/industries/retail-pos" class="text-brand underline dark:text-glow-400">Retail and supermarket POS</a>
        <a routerLink="/industries/multi-branch-pos" class="text-brand underline dark:text-glow-400">Multi-branch POS</a>
        <a routerLink="/pricing" class="text-brand underline dark:text-glow-400">Plans and pricing</a>
      </p>
      <div class="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
        <a [routerLink]="register" class="zp-btn zp-btn-primary zp-btn-lg">Start Free Trial</a>
        <a routerLink="/contact" class="zp-btn zp-btn-secondary zp-btn-lg">Book a Live Demo</a>
      </div>
    </section>
  `
})
export class FaqPageComponent {
  protected readonly groups = FAQ_GROUPS;
  protected readonly register = REGISTER_URL;

  protected jump(event: Event, id: string): void {
    event.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  }
}
