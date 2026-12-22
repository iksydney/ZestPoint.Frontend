import { defineConfig } from '@playwright/test';
import { SEO_STACK_SPECS } from './e2e/spec-stacks';
import { SEO_WEB_PORT } from './e2e/public-seo-helpers';

/**
 * The public site's search-engine specs on a stack of their own: `npx playwright test --config playwright.seo.config.ts`.
 * The website is BUILT first (scripts/seo-e2e-server.mjs: `ng build --configuration seo-e2e`, which prerenders every public page, then scripts/seo-postbuild.mjs, which writes robots.txt, sitemap.xml and
 * 404.html), with the API pointed at an address that cannot be reached (http://api.invalid), and served from dist/seo-e2e/browser by scripts/serve-dist.mjs with the host's rules (vercel.json).
 * No API, no database and no live server is involved; the default configuration leaves these specs out. SEO_REUSE_BUILD=1 reuses the last build (for a run that changed only a spec).
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: SEO_STACK_SPECS,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${SEO_WEB_PORT}`,
    channel: 'msedge',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  webServer: {
    command: `node scripts/seo-e2e-server.mjs ${SEO_WEB_PORT}`,
    url: `http://localhost:${SEO_WEB_PORT}/robots.txt`,
    timeout: 600_000, // the website is built before it is served (about three minutes)
    reuseExistingServer: false // a server left over from an earlier run could be serving an old build
  }
});
