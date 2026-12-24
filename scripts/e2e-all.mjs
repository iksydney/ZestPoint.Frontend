// Runs every Playwright configuration of this repository, one after the other, so that one command covers every spec:
//   npm run e2e:all                       (all configurations)
//   npm run e2e:all -- --grep "refund"    (anything after -- is handed to each run)
//   npm run e2e:all -- --list-configs     (only says which configurations it would run)
// Why there is more than one: some specs need a server set up in a way the others cannot share (the e-mail console changes the one setting that says which provider carries ZestPoint's mail;
// the offline card spec needs the record-only payment provider; the operator console's Strict sign-in needs a server set to Strict with a database of its own). Each configuration leaves those specs out or takes only those; e2e/spec-stacks.ts is the one list all of them read.
// A configuration that fails does not stop the others: every one runs, a line at the end says how each ended, and the exit code is 1 if any failed (FND-314).
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** The configuration files in the repository's root: the default one first, then the others by name. */
export function configurations(dir = root) {
  const found = readdirSync(dir).filter((f) => /^playwright(\..+)?\.config\.ts$/.test(f));
  return found.sort((a, b) => (a === 'playwright.config.ts' ? -1 : b === 'playwright.config.ts' ? 1 : a.localeCompare(b)));
}

function run(config, extra) {
  const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');
  return new Promise((done) => {
    const child = spawn(process.execPath, [cli, 'test', '--config', config, ...extra], { cwd: root, stdio: 'inherit' });
    child.on('exit', (code) => done(code ?? 1));
    child.on('error', () => done(1));
  });
}

async function main() {
  const extra = process.argv.slice(2);
  const configs = configurations();
  if (extra.includes('--list-configs')) { for (const c of configs) console.log(c); return 0; }
  if (configs.length === 0) { console.error('No Playwright configuration was found.'); return 1; }
  const outcome = [];
  for (const c of configs) {
    console.log(`\n=== ${c} ===`);
    outcome.push({ config: c, code: await run(c, extra) });
  }
  console.log('\nThe configurations:');
  for (const o of outcome) console.log(`  ${o.code === 0 ? 'passed' : 'FAILED (exit ' + o.code + ')'}  ${o.config}`);
  return outcome.every((o) => o.code === 0) ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(await main());
