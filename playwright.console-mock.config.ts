import { defineConfig } from '@playwright/test';
import { MOCK_WEB_PORT } from './e2e/console-mock-helpers';
import { MOCK_STACK_SPECS } from './e2e/spec-stacks';

/**
 * The operator console's screens against a MOCKED API, on a stack of their own: `npx playwright test --config playwright.console-mock.config.ts`.
 * It starts the website (`ng serve --configuration e2e`, port ${MOCK_WEB_PORT}) and nothing else: no API, no database, no mail. Every `/api` call a spec makes is answered by the spec (see
 * e2e/console-mock-helpers.ts), and a call it did not expect is answered with a 404 and reported, so the run never reaches a real server. The default configuration leaves these specs out.
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: MOCK_STACK_SPECS,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${MOCK_WEB_PORT}`,
    channel: 'msedge',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  webServer: {
    command: `npx ng serve --configuration e2e --port ${MOCK_WEB_PORT} --proxy-config proxy.e2e.conf.json`,
    url: `http://localhost:${MOCK_WEB_PORT}`,
    timeout: 420_000, // a cold `ng serve` takes two to three minutes on a busy machine; a start that is too slow shows only as this timeout
    reuseExistingServer: false // a server left over from another run could be serving other code
  }
});
