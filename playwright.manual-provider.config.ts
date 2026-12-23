import { defineConfig } from '@playwright/test';
import { apiProject, e2eConnectionString } from './e2e/e2e-database';
import { MANUAL_PROVIDER_SPECS } from './e2e/spec-stacks';

/**
 * The spec that needs the record-only payment provider (`Payments__Provider: manual`, the one a real company runs on): `npx playwright test --config playwright.manual-provider.config.ts`.
 * A card or transfer typed in offline is accepted only by that provider (backend batch B3b), and the default stack uses the stub. The stack is otherwise the default one (same ports, same throw-away
 * database), started fresh for this run and stopped at its end. The default configuration leaves this spec out.
 *
 * End-to-end tests drive the REAL stack: the Angular dev server (proxying /api) and the ASP.NET Core API against a
 * throw-away PostgreSQL database (zestpoint_e2e, created by the API's startup migrations on first run), using the Microsoft
 * Edge that ships with Windows. Connection and API location rules, and why the database name is locked, are in e2e/e2e-database.ts.
 */
const API_PORT = 5250;
const WEB_PORT = 4300;

export default defineConfig({
  testDir: './e2e',
  testMatch: MANUAL_PROVIDER_SPECS,
  globalSetup: './e2e/global-setup.ts',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    channel: 'msedge',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  webServer: [
    {
      command: `dotnet run --project "${apiProject()}" --no-launch-profile`,
      url: `http://localhost:${API_PORT}/runtime`,
      timeout: 240_000,
      reuseExistingServer: false, // a server left over from the default stack would run on the stub provider
      env: {
        ASPNETCORE_ENVIRONMENT: 'Development',
        Payments__Provider: 'manual',
        ASPNETCORE_URLS: `http://localhost:${API_PORT}`,
        ConnectionStrings__DefaultConnection: e2eConnectionString(),
        Database__MigrateOnStartup: 'true', // creates zestpoint_e2e on the first run and brings it up to date on later ones
        RateLimiting__AuthPerMinute: '100000',
        RateLimiting__GlobalPerMinute: '100000',
        Cors__AllowedOrigins__0: `http://localhost:${WEB_PORT}`,
        Storage__RootPath: 'App_Data/e2e-uploads',
        Subscriptions__WorkerEnabled: 'false', // the tests change subscription state through the platform interface and read it back immediately
        Platform__BootstrapEmail: 'operator@zestpoint.e2e',
        Platform__BootstrapPassword: 'Operat0r-E2E-Passw0rd!',
        // The console's sign-in screens know only the password step: a Relaxed backend signs in with it alone and the bootstrap operator is not made to change it (until the screens for the new steps exist)
        Platform__SecurityMode: 'Relaxed',
        Platform__BootstrapMustChangePassword: 'false'
      }
    },
    {
      command: `npx ng serve --configuration e2e --port ${WEB_PORT} --proxy-config proxy.e2e.conf.json`,
      url: `http://localhost:${WEB_PORT}`,
      timeout: 240_000,
      reuseExistingServer: false
    }
  ]
});
