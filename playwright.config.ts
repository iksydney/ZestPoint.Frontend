import { defineConfig } from '@playwright/test';
import { apiProject, e2eConnectionString } from './e2e/e2e-database';
import { EMAIL_STACK_SPECS, MANUAL_PROVIDER_SPECS, MOCK_STACK_SPECS, SEO_STACK_SPECS, STRICT_STACK_SPECS } from './e2e/spec-stacks';

/**
 * End-to-end tests drive the REAL stack: the Angular dev server (proxying /api) and the ASP.NET Core API against a
 * throw-away PostgreSQL database (zestpoint_e2e, created by the API's startup migrations on first run), using the Microsoft
 * Edge that ships with Windows. Connection and API location rules, and why the database name is locked, are in e2e/e2e-database.ts.
 */
const API_PORT = 5250;
const WEB_PORT = 4300;

export default defineConfig({
  testDir: './e2e',
  testIgnore: [EMAIL_STACK_SPECS, MANUAL_PROVIDER_SPECS, MOCK_STACK_SPECS, SEO_STACK_SPECS, STRICT_STACK_SPECS], // the mocked-API console specs start nothing but the website (playwright.console-mock.config.ts), the Strict sign-in specs need a server set to Strict with a database of its own (playwright.strict.config.ts), the e-mail console specs change the server-wide mail routing (playwright.email.config.ts), the offline card spec needs the record-only payment provider (playwright.manual-provider.config.ts), the public site's search-engine specs run on a build of the website and need no API (playwright.seo.config.ts): see e2e/spec-stacks.ts; npm run e2e:all runs every configuration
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
      reuseExistingServer: !process.env['CI'],
      env: {
        ASPNETCORE_ENVIRONMENT: 'Development',
        Payments__Provider: 'stub',
        ASPNETCORE_URLS: `http://localhost:${API_PORT}`,
        ConnectionStrings__DefaultConnection: e2eConnectionString(),
        Database__MigrateOnStartup: 'true', // creates zestpoint_e2e on the first run and brings it up to date on later ones
        RateLimiting__AuthPerMinute: '100000',
        RateLimiting__GlobalPerMinute: '100000',
        RateLimiting__PublicReadPerMinute: '100000', // the public price list and quote (30 a minute for one address in real use) are read by many specs from this one address
        Cors__AllowedOrigins__0: `http://localhost:${WEB_PORT}`,
        Storage__RootPath: 'App_Data/e2e-uploads',
        Subscriptions__WorkerEnabled: 'false', // the tests change subscription state through the platform interface and read it back immediately
        Platform__BootstrapEmail: 'operator@zestpoint.e2e',
        Platform__BootstrapPassword: 'Operat0r-E2E-Passw0rd!',
        // Most specs are not about the sign-in, so this server is set to Relaxed: the password alone signs an operator in until they set up a second step, and the bootstrap operator is not made to change it.
        // The sign-in itself, on a server set the way it is by default (Strict), is held by the specs named platform-*-strict.spec.ts (playwright.strict.config.ts, a stack of its own).
        Platform__SecurityMode: 'Relaxed',
        Platform__BootstrapMustChangePassword: 'false',
        // The key that seals an authenticator app's secret (a throw-away one, for this test database only), so that the Security screen's set-up can be tried on a Relaxed server too
        Platform__FactorSecretKey: 'relaxed-e2e-throwaway-factor-key-0123456789abcdef'
      }
    },
    {
      command: `npx ng serve --configuration e2e --port ${WEB_PORT} --proxy-config proxy.e2e.conf.json`,
      url: `http://localhost:${WEB_PORT}`,
      timeout: 240_000,
      reuseExistingServer: !process.env['CI']
    }
  ]
});
