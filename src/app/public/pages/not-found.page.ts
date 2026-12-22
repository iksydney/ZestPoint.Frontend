import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { INDUSTRIES } from '../seo/industries.data';

/**
 * What a visitor sees at an address that does not exist. It is prerendered, and the build copies it to 404.html: the host serves that file with the
 * status 404 for any address that is not a page, a file or a private screen (vercel.json), so a search engine learns the address is gone.
 * It carries `noindex` (seo-pages.ts: notFound).
 */
@Component({
    selector: 'zp-not-found-page',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink],
    template: `
    <section class="container-page py-24 text-center">
      <p class="eyebrow">404</p>
      <h1 class="mx-auto mt-3 max-w-2xl text-4xl font-bold sm:text-5xl">This page does not exist</h1>
      <p class="mx-auto mt-4 max-w-xl text-lg text-slate-700 dark:text-slate-300">The address may be mistyped or the page may have moved. These pages will get you going again.</p>
      <ul class="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-3 text-base font-medium">
        <li><a routerLink="/" class="text-brand underline dark:text-glow-400">Home</a></li>
        <li><a routerLink="/features" class="text-brand underline dark:text-glow-400">Features</a></li>
        <li><a routerLink="/pricing" class="text-brand underline dark:text-glow-400">Pricing</a></li>
        <li><a routerLink="/faq" class="text-brand underline dark:text-glow-400">FAQ</a></li>
        <li><a routerLink="/contact" class="text-brand underline dark:text-glow-400">Contact</a></li>
        @for (i of industries; track i.slug) {
          <li><a [routerLink]="'/industries/' + i.slug" class="text-brand underline dark:text-glow-400">{{ i.menuLabel }}</a></li>
        }
      </ul>
    </section>
  `
})
export class NotFoundPageComponent {
  protected readonly industries = INDUSTRIES;
}
