import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { expect, test } from '@playwright/test';

/**
 * A guard against forgetting (pure checks on the source, no browser). Every root-provided service lives for the whole page, and signing out does not
 * reload the page, so anything such a service holds for a person or company would be shown to the next one (FND-176, FND-188). The rule is in
 * `core/services/session-scope.service.ts`: a service that holds state joins `SessionScope` with one line in its constructor.
 *
 * This fails for a root-provided class that keeps a signal, a Map, a Set or a subject and neither joins nor is listed below with the reason it does
 * not need to. Adding a name here is a decision: say why what the service holds belongs to nobody in particular.
 */

const APP = resolve(__dirname, '..', 'src', 'app');

/** Files whose root services keep state and do not join, and why that is right. The key is the path under src/app. */
const DOES_NOT_JOIN: Readonly<Record<string, string>> = {
  'core/services/auth.service.ts': 'It IS the session: it tells SessionScope who is signed in (adopt and clear).',
  'core/services/idle-lock.service.ts': 'The cover over the screen, which holds no company data. Emptying it when somebody else signs in on the lock screen would lift the cover from the last person\'s screen before the page starts again for them.',
  'core/services/install.service.ts': 'The browser\'s install offer: it belongs to the device, not to a person.',
  'core/services/loading.service.ts': 'A count of calls in flight, for the loading mark.',
  'core/services/theme.service.ts': 'It follows the session: AppComponent applies auth.branding() and goes back to the defaults when there is none.',
  'core/hardware/scale.ts': 'The scale plugged into this device: a weight, no company data.',
  'core/services/session-scope.service.ts': 'The registry itself.',
  'core/services/subscription.services.ts': 'PlatformAuthService is the platform operator\'s own session (a separate sign-in, replaced as a whole).',
  'public/public-theme.service.ts': 'The visitor\'s light or dark choice on the public site, per browser.',
  'public/public-currency.service.ts': 'The visitor\'s currency for the public site\'s sample screens, worked out from the browser or picked by the visitor, per browser: no company or person data.'
};

const STATE = /^ {2}(?:(?:private|protected|public|readonly|static)\s+)*\w+(?:\s*:\s*[^=\n]+?)?\s*=\s*(?:signal\b|new (?:Map|Set|BehaviorSubject|ReplaySubject)\b)/m;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sourceFiles(path) : path.endsWith('.ts') ? [path] : [];
  });
}

interface RootService { file: string; name: string; text: string }

/** Every `@Injectable({ providedIn: 'root' })` class: from its decorator to the next top-level decorator (or the end of the file). */
function rootServices(): RootService[] {
  const found: RootService[] = [];
  for (const path of sourceFiles(APP)) {
    const text = readFileSync(path, 'utf8');
    const marker = /@Injectable\(\{\s*providedIn:\s*'root'\s*\}\)/g;
    for (let m = marker.exec(text); m; m = marker.exec(text)) {
      const rest = text.slice(m.index + m[0].length);
      const next = rest.search(/\n@(?:Component|Injectable|Directive|Pipe|NgModule)\(/);
      const body = next === -1 ? rest : rest.slice(0, next);
      const name = /export class (\w+)/.exec(body)?.[1];
      if (name) found.push({ file: relative(APP, path).replace(/\\/g, '/'), name, text: body });
    }
  }
  return found;
}

const joins = (s: RootService): boolean => /SessionScope/.test(s.text) && /\.register\(\s*'/.test(s.text);

test.describe('Every root service that holds state joins SessionScope (pure checks, no browser)', () => {
  const services = rootServices();

  test('every root service is used by something (one nobody uses is dead code, and would hold data nobody reads: FND-192)', () => {
    const files = sourceFiles(APP).map((path) => ({ lines: readFileSync(path, 'utf8').split('\n') }));
    const comment = /^\s*(\/\/|\*|\/\*)/;
    const mentions = (name: string): number => {
      const word = new RegExp(`\\b${name}\\b`);
      return files.reduce((n, f) => n + f.lines.filter((l) => word.test(l) && !comment.test(l) && !l.includes(`export class ${name}`)).length, 0);
    };
    const unused = services.filter((s) => mentions(s.name) === 0).map((s) => `${s.name} (${s.file})`);
    expect(unused, 'Nothing in src/app injects or names these root services: delete them, or use them.').toEqual([]);
  });

  test('the scan finds the services it should', () => {
    expect(services.length).toBeGreaterThan(30);
    for (const name of ['AuthService', 'PosStore', 'NoticesStore', 'BranchContextService', 'ShiftStore', 'SyncAgentService']) expect(services.map((s) => s.name), name).toContain(name);
  });

  test('a root service that keeps state joins, or is listed with the reason it does not need to', () => {
    const strays = services.filter((s) => STATE.test(s.text) && !joins(s) && !(s.file in DOES_NOT_JOIN)).map((s) => `${s.name} (${s.file})`);
    expect(strays, 'These keep state for the whole page and do not join SessionScope. Add `inject(SessionScope).register(\'<Name>\', () => ...)` to the constructor and guard asynchronous reads with `generation`/`isCurrent`, or list the file in DOES_NOT_JOIN with the reason.').toEqual([]);
  });

  test('the list of exceptions holds only files that still keep state and still do not join', () => {
    for (const file of Object.keys(DOES_NOT_JOIN)) {
      const inFile = services.filter((s) => s.file === file);
      expect(inFile.length, `${file} has a root service`).toBeGreaterThan(0);
      expect(inFile.some((s) => STATE.test(s.text)), `${file} still keeps state`).toBe(true);
      expect(inFile.some(joins), `${file} joins SessionScope, so it no longer needs an exception`).toBe(false);
    }
  });

  test('each store registers under its own class name, and no name is used twice', () => {
    for (const s of services) {
      for (const m of s.text.matchAll(/\.register\(\s*'(\w+)'/g)) expect(m[1], `${s.file} registers under the name of its class`).toBe(s.name);
    }
    const all: string[] = [];
    for (const path of sourceFiles(APP)) {
      if (path.endsWith('session-scope.service.ts')) continue;
      for (const m of readFileSync(path, 'utf8').matchAll(/\.register\(\s*'(\w+)'/g)) all.push(m[1]!);
    }
    expect(all.length, 'the stores that joined').toBeGreaterThan(10);
    expect(new Set(all).size, `a store name is used twice: ${all.join(', ')}`).toBe(all.length);
  });

  test('AuthService tells SessionScope before a session becomes visible and when it ends', () => {
    const auth = readFileSync(join(APP, 'core', 'services', 'auth.service.ts'), 'utf8');
    expect(auth).toMatch(/switchTo\(identityOf\(session\)\);\s*this\._session\.set\(session\);/);
    expect(auth).toMatch(/switchTo\(null\);\s*this\._session\.set\(null\);/);
  });
});
