import { defineConfig } from '@playwright/test';
import { apiProject } from './e2e/e2e-database';
import { EMAIL_STACK_SPECS } from './e2e/spec-stacks';
import { EMAIL_API_PORT, EMAIL_KEY, EMAIL_KEY_ID, EMAIL_WEB_PORT, emailConnectionString } from './e2e/email-e2e-stack';

/**
 * The e-mail console spec on a stack of its own (see e2e/email-e2e-stack.ts for why): `npx playwright test --config playwright.email.config.ts`.
 * It starts the API on port 5251 against a database made for this run (dropped at the end; set ZESTPOINT_EMAIL_E2E_KEEP=1 to keep it) and the website on port 4301.
 * The default configuration leaves this spec out, so the ordinary run is unchanged. Nothing real is sent: the mode is Off.
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: EMAIL_STACK_SPECS,
  globalSetup: './e2e/email-global-setup.ts',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${EMAIL_WEB_PORT}`,
    channel: 'msedge',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  webServer: [
    {
      command: `dotnet run --project "${apiProject()}" --no-launch-profile`,
      url: `http://localhost:${EMAIL_API_PORT}/runtime`,
      timeout: 240_000,
      reuseExistingServer: false, // the database belongs to this run: a server left over from another run would be pointed at another database
      env: {
        ASPNETCORE_ENVIRONMENT: 'Development',
        Payments__Provider: 'stub',
        ASPNETCORE_URLS: `http://localhost:${EMAIL_API_PORT}`,
        ConnectionStrings__DefaultConnection: emailConnectionString(),
        Database__MigrateOnStartup: 'true',
        RateLimiting__AuthPerMinute: '100000',
        RateLimiting__GlobalPerMinute: '100000',
        Cors__AllowedOrigins__0: `http://localhost:${EMAIL_WEB_PORT}`,
        Storage__RootPath: 'App_Data/e2e-email-uploads',
        Subscriptions__WorkerEnabled: 'false',
        Platform__BootstrapEmail: 'operator@zestpoint.e2e',
        Platform__BootstrapPassword: 'Operat0r-E2E-Passw0rd!',
        // The console's sign-in screens know only the password step: a Relaxed backend signs in with it alone and the bootstrap operator is not made to change it (until the screens for the new steps exist)
        Platform__SecurityMode: 'Relaxed',
        Platform__BootstrapMustChangePassword: 'false',
        Email__Mode: 'Off', // no real e-mail from this stack, whatever the developer settings hold; only the capture kind can carry mail
        Secrets__CredentialKeyId: EMAIL_KEY_ID,
        [`Secrets__CredentialKeys__${EMAIL_KEY_ID}`]: EMAIL_KEY
      }
    },
    {
      command: `npx ng serve --configuration e2e --port ${EMAIL_WEB_PORT} --proxy-config proxy.email.e2e.conf.json`,
      url: `http://localhost:${EMAIL_WEB_PORT}`,
      timeout: 240_000,
      reuseExistingServer: false
    }
  ]
});
