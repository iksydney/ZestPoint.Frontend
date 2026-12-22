import { HttpBackend, HttpRequest } from '@angular/common/http';
import { ApplicationConfig, mergeApplicationConfig } from '@angular/core';
import { provideServerRendering, withRoutes } from '@angular/ssr';
import { throwError } from 'rxjs';
import { appConfig } from './app.config';
import { serverRoutes } from './app.routes.server';

/**
 * While the public pages are prerendered nothing may call the API (the build must never reach a live server, and a public page needs no data from it).
 * This backend refuses every request, loudly, so a page that starts to need one shows up in the build log as "[prerender] blocked API call".
 */
const refuseEveryRequest: Pick<HttpBackend, 'handle'> = {
  handle: (req: HttpRequest<unknown>) => {
    console.error(`[prerender] blocked API call: ${req.method} ${req.url}`);
    return throwError(() => new Error(`No API call is made while pages are prerendered: ${req.url}`));
  }
};

const serverConfig: ApplicationConfig = {
  providers: [provideServerRendering(withRoutes(serverRoutes)), { provide: HttpBackend, useValue: refuseEveryRequest }]
};

export const config = mergeApplicationConfig(appConfig, serverConfig);
