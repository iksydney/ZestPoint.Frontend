import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import defaultConfig from '../playwright.config';
import emailConfig from '../playwright.email.config';
import consoleMockConfig from '../playwright.console-mock.config';
import manualProviderConfig from '../playwright.manual-provider.config';
import seoConfig from '../playwright.seo.config';
import strictConfig from '../playwright.strict.config';

/**
 * One command covers every spec (FND-314). Some specs need a server set up in a way the others cannot share, so there is more than one Playwright configuration; `npm run e2e:all`
 * (scripts/e2e-all.mjs) runs every configuration it finds in the repository's root. This needs no browser and no server. It fails when a spec would be run by no configuration (a spec nobody ever
 * runs) or by two (the same spec on two stacks, one of which cannot serve it), and when the runner would leave a configuration out or a configuration exists that this list does not know.
 */
const root = resolve(__dirname, '..');

type Matcher = RegExp | string | readonly (RegExp | string)[] | undefined;
interface Cfg { testMatch?: Matcher; testIgnore?: Matcher }
const CONFIGS: Record<string, Cfg> = {
  'playwright.config.ts': defaultConfig as Cfg,
  'playwright.console-mock.config.ts': consoleMockConfig as Cfg,
  'playwright.email.config.ts': emailConfig as Cfg,
  'playwright.manual-provider.config.ts': manualProviderConfig as Cfg,
  'playwright.seo.config.ts': seoConfig as Cfg,
  'playwright.strict.config.ts': strictConfig as Cfg
};

const matches = (m: Matcher, file: string): boolean => {
  if (m === undefined) return false;
  return (Array.isArray(m) ? m : [m]).some((x) => (x instanceof RegExp ? x.test(file) : file.includes(String(x))));
};

/** What a configuration decides about a spec file: run unless ignored, and, when it names what it takes, only if it is named. */
const runs = (cfg: Cfg, file: string): boolean => (cfg.testMatch === undefined || matches(cfg.testMatch, file)) && !matches(cfg.testIgnore, file);
const runnersOf = (spec: string): string[] => Object.keys(CONFIGS).filter((c) => runs(CONFIGS[c], resolve(root, spec).replace(/\\/g, '/')));

test.describe('Every spec belongs to exactly one Playwright configuration (FND-314)', () => {
  test('the runner takes every configuration in the root, and each spec is run by exactly one of them', () => {
    const listed = execFileSync(process.execPath, [resolve(root, 'scripts/e2e-all.mjs'), '--list-configs'], { cwd: root, encoding: 'utf8' }).split(/\r?\n/).filter((l) => l.trim() !== '');
    expect(listed, 'the runner must take the default configuration first and every other one in the root; a new configuration is added to CONFIGS in this spec').toEqual(Object.keys(CONFIGS));
    expect(readdirSync(root).filter((f) => /^playwright(\..+)?\.config\.ts$/.test(f)).sort()).toEqual([...Object.keys(CONFIGS)].sort());

    const specs = readdirSync(resolve(root, 'e2e')).filter((f) => f.endsWith('.spec.ts')).map((f) => `e2e/${f}`);
    expect(specs.length).toBeGreaterThan(50);
    const orphans = specs.filter((s) => runnersOf(s).length === 0);
    const twice = specs.filter((s) => runnersOf(s).length > 1).map((s) => `${s}: ${runnersOf(s).join(', ')}`);
    expect(orphans, 'specs no configuration runs').toEqual([]);
    expect(twice, 'specs two configurations run').toEqual([]);

    // The specs that need a stack of their own are on it and not on the default one; an ordinary spec is on the default one only.
    expect(runnersOf('e2e/platform-email.spec.ts')).toEqual(['playwright.email.config.ts']);
    expect(runnersOf('e2e/platform-email-kinds.spec.ts')).toEqual(['playwright.email.config.ts']);
    expect(runnersOf('e2e/offline-recorded-payment.spec.ts')).toEqual(['playwright.manual-provider.config.ts']);
    expect(runnersOf('e2e/public-seo-build.spec.ts')).toEqual(['playwright.seo.config.ts']);
    expect(runnersOf('e2e/public-seo-browser.spec.ts')).toEqual(['playwright.seo.config.ts']);
    expect(runnersOf('e2e/public-seo-sources.spec.ts')).toEqual(['playwright.seo.config.ts']);
    expect(runnersOf('e2e/platform-signin-strict.spec.ts')).toEqual(['playwright.strict.config.ts']);
    expect(runnersOf('e2e/platform-security-strict.spec.ts')).toEqual(['playwright.strict.config.ts']);
    expect(runnersOf('e2e/platform-operators-strict.spec.ts')).toEqual(['playwright.strict.config.ts']);
    expect(runnersOf('e2e/platform-audit-strict.spec.ts')).toEqual(['playwright.strict.config.ts']);
    expect(runnersOf('e2e/platform-reset-mock.spec.ts')).toEqual(['playwright.console-mock.config.ts']);
    expect(runnersOf('e2e/platform-operators-mock.spec.ts')).toEqual(['playwright.console-mock.config.ts']);
    expect(runnersOf('e2e/platform-security-email-mock.spec.ts')).toEqual(['playwright.console-mock.config.ts']);
    expect(runnersOf('e2e/platform-security-tour-mock.spec.ts')).toEqual(['playwright.console-mock.config.ts']);
    expect(runnersOf('e2e/platform-guide-mock.spec.ts')).toEqual(['playwright.console-mock.config.ts']);
    expect(runnersOf('e2e/platform-security-tour.spec.ts')).toEqual(['playwright.config.ts']);
    expect(runnersOf('e2e/platform-session.spec.ts')).toEqual(['playwright.config.ts']);
    expect(runnersOf('e2e/till-rows.spec.ts')).toEqual(['playwright.config.ts']);
  });
});
