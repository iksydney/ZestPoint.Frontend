import { defineConfig } from '@playwright/test';
import { apiProject } from './e2e/e2e-database';
import { STRICT_STACK_SPECS } from './e2e/spec-stacks';
import { STRICT_API_PORT, STRICT_BOOTSTRAP, STRICT_FACTOR_KEY, STRICT_WEB_PORT, strictConnectionString } from './e2e/strict-e2e-stack';

/**
 * The operator console's Strict sign-in specs on a stack of their own (see e2e/strict-e2e-stack.ts for why): `npx playwright test --config playwright.strict.config.ts`.
 * It starts the API on port 5293, set to the server's default sign-in mode (Strict), against a database made for this run (dropped at the end; set ZESTPOINT_STRICT_E2E_KEEP=1 to keep it), and the
 * website on port 4393. The default configuration leaves these specs out, so the ordinary run (a server set to Relaxed) is unchanged. Nothing real is sent: the e-mail mode is Off.
 * To run it against a clean copy of the backend (a worktree, or a frozen export of a commit) set ZESTPOINT_E2E_API_PROJECT to that copy's ZestPoint.API.csproj.
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: STRICT_STACK_SPECS,
  globalSetup: './e2e/strict-global-setup.ts',
  timeout: 120_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${STRICT_WEB_PORT}`,
    channel: 'msedge',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  webServer: [
    {
      command: `dotnet run --project "${apiProject()}" --no-launch-profile`,
      url: `http://localhost:${STRICT_API_PORT}/runtime`,
      timeout: 240_000,
      reuseExistingServer: false, // the database belongs to this run: a server left over from another run would be pointed at another database
      env: {
        ASPNETCORE_ENVIRONMENT: 'Development',
        Payments__Provider: 'stub',
        ASPNETCORE_URLS: `http://localhost:${STRICT_API_PORT}`,
        ConnectionStrings__DefaultConnection: strictConnectionString(),
        Database__MigrateOnStartup: 'true',
        RateLimiting__AuthPerMinute: '100000',
        RateLimiting__GlobalPerMinute: '100000',
        Cors__AllowedOrigins__0: `http://localhost:${STRICT_WEB_PORT}`,
        Storage__RootPath: 'App_Data/e2e-strict-uploads',
        Subscriptions__WorkerEnabled: 'false',
        Platform__BootstrapEmail: STRICT_BOOTSTRAP.email,
        Platform__BootstrapPassword: STRICT_BOOTSTRAP.password,
        Platform__BootstrapName: STRICT_BOOTSTRAP.name,
        // The server's default sign-in, written out so a change of the default shows up here: every operator needs a second step, and the first operator must choose their own password
        Platform__SecurityMode: 'Strict',
        Platform__BootstrapMustChangePassword: 'true',
        Platform__FactorSecretKey: STRICT_FACTOR_KEY,
        Email__Mode: 'Off' // no real e-mail from this stack, whatever the developer settings hold
      }
    },
    {
      command: `npx ng serve --configuration e2e --port ${STRICT_WEB_PORT} --proxy-config proxy.strict.e2e.conf.json`,
      url: `http://localhost:${STRICT_WEB_PORT}`,
      timeout: 240_000,
      reuseExistingServer: false
    }
  ]
});
