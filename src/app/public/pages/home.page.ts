import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { INDUSTRIES } from '../seo/industries.data';
import { ComparisonTableComponent } from './comparison-table.component';
import { FeatureGridComponent } from './feature-grid.component';
import { HeroSectionComponent } from './hero-section.component';
import { NewsletterBoxComponent } from './newsletter-box.component';
import { PricingPreviewComponent } from './pricing-preview.component';

@Component({
    selector: 'zp-home-page',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink, HeroSectionComponent, FeatureGridComponent, ComparisonTableComponent, PricingPreviewComponent, NewsletterBoxComponent],
    template: `
    <zp-hero-section />
    <zp-feature-grid />
    <section class="section pt-0" aria-labelledby="industries-heading">
      <div class="container-page">
        <div class="mx-auto max-w-2xl text-center">
          <p class="eyebrow">Industries</p>
          <h2 id="industries-heading" class="mt-3 text-3xl font-bold sm:text-4xl">POS software for your kind of business</h2>
          <p class="mt-3 text-slate-700 dark:text-slate-300">See what a restaurant, a bar, a shop or a business with several branches can do with ZestPoint today. Or browse <a routerLink="/features" class="text-brand underline dark:text-glow-400">all the features</a> and the <a routerLink="/faq" class="text-brand underline dark:text-glow-400">frequently asked questions</a>.</p>
        </div>
        <ul class="mt-10 grid gap-6 sm:grid-cols-2">
          @for (i of industries; track i.slug) {
            <li>
              <a [routerLink]="'/industries/' + i.slug" class="zp-card block h-full hover:-translate-y-1 hover:border-brand/50 dark:hover:border-glow-400/50">
                <h3 class="text-lg font-semibold">{{ i.menuLabel }}</h3>
                <p class="mt-2 text-slate-700 dark:text-slate-300">{{ i.summary }}</p>
                <span class="mt-3 inline-block text-sm font-semibold text-brand dark:text-glow-400">{{ i.eyebrow }} &rarr;</span>
              </a>
            </li>
          }
        </ul>
      </div>
    </section>
    <zp-comparison-table />
    <zp-pricing-preview />
    <zp-newsletter-box />
  `
})
export class HomePageComponent {
  protected readonly industries = INDUSTRIES;
}
