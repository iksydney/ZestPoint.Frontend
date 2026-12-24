import { chromium } from '@playwright/test';
import { forgetAdmin, prepareAdmin } from './platform-strict-helpers';
import { STRICT_API_PORT, STRICT_WEB_PORT, dropStrictDatabase } from './strict-e2e-stack';

/**
 * Warms the API's connection pool (see global-setup.ts) and the website (a cold development server builds the sign-in page on the first visit, which can take minutes and would be charged to the first test),
 * takes the stack's Administrator through their first sign-in (the server made them from its own settings and holds them to the Strict rules:
 * their own password, an authenticator app, recovery codes), and returns the teardown that drops the run's own database.
 */
export default async function globalSetup(): Promise<() => Promise<void>> {
  const base = `http://localhost:${STRICT_API_PORT}`;
  await Promise.all(Array.from({ length: 16 }, () => fetch(`${base}/api/v1/registration/enterprise-types`).catch(() => undefined)));
  const browser = await chromium.launch({ channel: 'msedge' });
  try {
    const page = await browser.newPage();
    await page.goto(`http://localhost:${STRICT_WEB_PORT}/platform/login`, { timeout: 300_000 });
    await page.getByTestId('platform-email').waitFor({ timeout: 300_000 });
  } finally { await browser.close(); }
  await prepareAdmin();
  return async () => { forgetAdmin(); dropStrictDatabase(); };
}
