import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { REGISTER_URL } from '../site';
import { INDUSTRIES, industryBySlug } from '../seo/industries.data';

/**
 * One page for the four industry pages (/industries/restaurant-pos, bar-pos, retail-pos, multi-branch-pos). The route's `data.industry` picks the
 * words from seo/industries.data.ts (route data is bound to this input by withComponentInputBinding).
 */
@Component({
    selector: 'zp-industry-page',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink],
    template: `
    @if (page(); as p) {
      <nav aria-label="Breadcrumb" class="container-page pt-8 text-sm text-slate-600 dark:text-slate-400">
        <ol class="flex flex-wrap items-center gap-2">
          <li><a routerLink="/" class="hover:underline">Home</a></li>
          <li aria-hidden="true">/</li>
          <li aria-current="page">{{ p.eyebrow }}</li>
        </ol>
      </nav>

      <section class="container-page pb-8 pt-10 text-center sm:pt-16">
        <p class="eyebrow">{{ p.eyebrow }}</p>
        <h1 class="mx-auto mt-3 max-w-4xl text-4xl font-bold sm:text-5xl">{{ p.h1 }}</h1>
        <p class="mx-auto mt-5 max-w-3xl text-lg text-slate-700 dark:text-slate-300">{{ p.lede }}</p>
        <div class="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <a [routerLink]="register" class="zp-btn zp-btn-primary zp-btn-lg">Start Free Trial</a>
          <a routerLink="/contact" class="zp-btn zp-btn-secondary zp-btn-lg">Book a Live Demo</a>
        </div>
      </section>

      <div class="container-page mx-auto max-w-4xl space-y-6 pb-12">
        @for (s of p.sections; track s.heading) {
          <article class="zp-card sm:p-8">
            <h2 class="text-2xl font-bold">{{ s.heading }}</h2>
            @for (para of s.paragraphs; track para) {
              <p class="mt-3 text-slate-700 dark:text-slate-300">{{ para }}</p>
            }
            @if (s.points) {
              <ul class="mt-4 space-y-2">
                @for (pt of s.points; track pt) {
                  <li class="flex gap-3">
                    <span aria-hidden="true" class="mt-2 h-2 w-2 shrink-0 rounded-full bg-brand dark:bg-glow-400"></span>
                    <span>{{ pt }}</span>
                  </li>
                }
              </ul>
            }
          </article>
        }

        <aside class="zp-card sm:p-8" aria-labelledby="good-to-know">
          <h2 id="good-to-know" class="text-2xl font-bold">Good to know</h2>
          <ul class="mt-4 space-y-2">
            @for (g of p.goodToKnow; track g) {
              <li class="flex gap-3">
                <span aria-hidden="true" class="mt-2 h-2 w-2 shrink-0 rounded-full bg-slate-500"></span>
                <span>{{ g }}</span>
              </li>
            }
          </ul>
          <p class="mt-4 text-sm text-slate-600 dark:text-slate-400">The full list is in the <a routerLink="/faq" class="underline">frequently asked questions</a>.</p>
        </aside>
      </div>

      <section class="container-page pb-24 text-center" aria-labelledby="industry-cta">
        <h2 id="industry-cta" class="text-3xl font-bold">{{ p.ctaHeading }}</h2>
        <div class="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <a [routerLink]="register" class="zp-btn zp-btn-primary zp-btn-lg">Start Free Trial</a>
          <a routerLink="/contact" class="zp-btn zp-btn-secondary zp-btn-lg">Book a Live Demo</a>
        </div>
        <nav aria-label="Related pages" class="mt-8">
          <p class="text-sm font-semibold uppercase tracking-wider text-navy-900 dark:text-white">Related</p>
          <ul class="mt-3 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm font-medium">
            @for (l of p.related; track l.path) {
              <li><a [routerLink]="l.path" class="text-brand underline dark:text-glow-400">{{ l.label }}</a></li>
            }
          </ul>
        </nav>
      </section>
    }
  `
})
export class IndustryPageComponent {
  /** The slug the route puts in its `data` (see app.routes.ts). */
  readonly industry = input<string>('');
  protected readonly register = REGISTER_URL;
  protected readonly page = computed(() => industryBySlug(this.industry()) ?? INDUSTRIES[0]);
}
