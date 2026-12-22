/**
 * Which specs run on which server set-up (FND-314). Most specs share one stack (the default configuration). Two cannot: the e-mail console specs change the one setting that says which provider
 * carries ZestPoint's mail, so they run on a stack of their own (`playwright.email.config.ts`); the offline card spec needs the record-only payment provider
 * (`playwright.manual-provider.config.ts`). The default configuration leaves these out and each of the others takes only its own, and every configuration reads these lists, so a spec is on exactly one.
 * `npm run e2e:all` runs every configuration; `e2e/playwright-configurations.spec.ts` fails when a spec would be run by none of them or by two.
 */
export const EMAIL_STACK_SPECS = /platform-email(-[a-z-]+)?\.spec\.ts$/;
export const MANUAL_PROVIDER_SPECS = /(offline-recorded-payment|recorded-offline-shown)\.spec\.ts$/;

/**
 * The public site's search-engine specs (batch W15). They need no API and no database: the website is built (prerendered, `ng build --configuration seo-e2e`), then served from its build output
 * by scripts/serve-dist.mjs with the rules of vercel.json (`playwright.seo.config.ts`, `scripts/seo-e2e-server.mjs`). They run on that stack only.
 */
export const SEO_STACK_SPECS = /public-seo-[a-z-]+\.spec\.ts$/;
