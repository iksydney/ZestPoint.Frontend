import { ApplicationConfig, inject, isDevMode, provideAppInitializer, provideZoneChangeDetection } from '@angular/core';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideClientHydration, withEventReplay } from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { routes } from './app.routes';
import { jwtInterceptor } from './core/interceptors/jwt.interceptor';
import { apiBaseUrlInterceptor } from './core/interceptors/api-base-url.interceptor';
import { loadingInterceptor } from './core/services/loading.service';
import { SeoService } from './public/seo/seo.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes, withComponentInputBinding()),
    // The public pages are prerendered at build time (angular.json, production): the browser takes the page over instead of drawing it again. The
    // development and end-to-end builds are not prerendered, so they do not ask for it (it would only log that there is nothing to take over).
    ...(isDevMode() ? [] : [provideClientHydration(withEventReplay())]),
    // Title, description, canonical, robots, Open Graph and structured data of every page, on every navigation (public/seo/seo.service.ts).
    provideAppInitializer(() => inject(SeoService).start()),
    provideHttpClient(withFetch(), withInterceptors([loadingInterceptor, jwtInterceptor, apiBaseUrlInterceptor])),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000'
    })
  ]
};
