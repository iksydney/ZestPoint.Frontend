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

/**
 * The operator console's STRICT sign-in specs (operator security programme, work package 11). The default stack runs the server's Relaxed mode, where an operator signs in with the password alone,
 * because most specs are not about the sign-in; these are about it, and need the server's default (Strict) with an API, a website and a database of their own (`playwright.strict.config.ts`,
 * `e2e/strict-e2e-stack.ts`). Their names end in `-strict.spec.ts`, so a spec lands on this stack by its name and on no other.
 */
export const STRICT_STACK_SPECS = /platform-[a-z-]+-strict\.spec\.ts$/;

/**
 * The operator console's screens against a MOCKED API (operator security programme, batch W-A2). The website is served by `ng serve` and every `/api` call is answered by the spec itself
 * (`e2e/console-mock-helpers.ts`), so these need no API, no database and no mailbox: they hold what only the screens decide (what is drawn for each answer the server can give, what is sent, what
 * is kept in the address, in storage and in the console) and the answers the real server gives that a throw-away database cannot be made to give on demand. Their names end in `-mock.spec.ts`
 * (`playwright.console-mock.config.ts`, a stack of its own: it starts nothing but the website).
 */
export const MOCK_STACK_SPECS = /platform-[a-z-]+-mock\.spec\.ts$/;
