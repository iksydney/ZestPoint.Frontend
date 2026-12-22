// The server of the public site's search-engine specs (playwright.seo.config.ts): builds the website, then serves the build output until it is stopped.
//   node scripts/seo-e2e-server.mjs [port]
// The build is the same as `npm run build` (prerendered, static output, then scripts/seo-postbuild.mjs), with three differences: the output goes to dist/seo-e2e (the real build output is never touched),
// the environment file is src/environments/environment.seo.ts (the tracked environment.ts is never touched), and the API address is http://api.invalid, an address that cannot be reached, so nothing in
// the run can touch a live server. The public address is the one in .env.production, exactly as in the real build. The build's own output is kept in dist/seo-e2e/seo-build.log (next to, not inside, the served folder): the specs read it
// (every page prerendered, no call to the API while prerendering). It is a web server of the run, not a global setup, because Playwright starts the web server before the global setup runs.
// SEO_REUSE_BUILD=1 serves the last build instead of making a new one (for a run that changed only a spec).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve-dist.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.argv[2] ?? 4310);
const out = resolve(root, 'dist/seo-e2e/browser');
const logFile = resolve(root, 'dist/seo-e2e/seo-build.log'); // not in test-results: Playwright empties that folder before it starts the web server

function run(label, args) {
  const r = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', maxBuffer: 128 * 1024 * 1024, env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
  const text = `== ${label} ==\n${r.stdout ?? ''}${r.stderr ?? ''}\n`;
  if (r.status !== 0) {
    mkdirSync(dirname(logFile), { recursive: true });
    writeFileSync(logFile, `${text}\nBUILD FAILED (exit ${r.status})\n`);
    console.error(text);
    process.exit(1);
  }
  return text;
}

if (!(process.env.SEO_REUSE_BUILD === '1' && existsSync(join(out, 'sitemap.xml')) && existsSync(logFile))) {
  const log = [];
  log.push(run('generate-env', ['scripts/generate-env.mjs', 'production', '--out', 'src/environments/environment.seo.ts', '--api', 'http://api.invalid/api/']));
  log.push(run('ng build', [resolve(root, 'node_modules/@angular/cli/bin/ng.js'), 'build', '--configuration', 'seo-e2e', '--output-path', 'dist/seo-e2e']));
  log.push(run('seo-postbuild', ['scripts/seo-postbuild.mjs', out]));
  mkdirSync(dirname(logFile), { recursive: true });
  writeFileSync(logFile, log.join('\n'));
}
await startServer(out, port, join(root, 'vercel.json'));
console.log(`serving ${out} on http://localhost:${port}`);
