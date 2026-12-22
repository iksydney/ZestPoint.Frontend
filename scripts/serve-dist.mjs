// A tiny static server for the build output that applies the SAME rules the host applies (vercel.json), with no package beyond Node itself.
//   node scripts/serve-dist.mjs <output folder> [port] [vercel.json]
// The host's rule, in this order: (1) a file that exists is served as it is; (2) a folder with an index.html serves it (a prerendered page); (3) an address that matches a
// `rewrites` entry of vercel.json is answered with that entry's destination (index.csr.html, the client shell, for the private screens of the application) and the status 200;
// (4) anything else is answered with 404.html and the status 404. The `headers` entries of vercel.json are applied by address.
// e2e/public-seo-build.spec.ts and e2e/public-seo-browser.spec.ts run the browser and the requests against this server, so the contract between the build output and the host is tested, not assumed.
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.pdf': 'application/pdf', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.map': 'application/json'
};

/** A vercel.json `source` (path-to-regexp: `:name` is one segment, `:name*` is zero or more) as a regular expression. */
export function sourceToRegExp(source) {
  const parts = source.split('/').filter((s) => s !== '');
  let body = '';
  for (const part of parts) {
    if (/^:[A-Za-z0-9_]+\*$/.test(part)) body += '(?:/.*)?';
    else if (/^:[A-Za-z0-9_]+$/.test(part)) body += '/[^/]+';
    else body += `/${part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`;
  }
  return new RegExp(`^${body === '' ? '/' : body}/?$`);
}

export function loadRules(configFile) {
  const cfg = JSON.parse(readFileSync(configFile, 'utf8'));
  return {
    rewrites: (cfg.rewrites ?? []).map((r) => ({ test: sourceToRegExp(r.source), destination: r.destination })),
    headers: (cfg.headers ?? []).map((h) => ({ test: sourceToRegExp(h.source), headers: h.headers }))
  };
}

const isFile = (p) => existsSync(p) && statSync(p).isFile();

export function startServer(dir, port, configFile) {
  const rules = loadRules(configFile);
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    let path;
    try { path = decodeURIComponent(url.pathname); } catch { path = '/'; }
    const safe = normalize(path).replace(/^([/\\])+/, '');
    const abs = resolve(dir, safe);
    const inside = abs === dir || abs.startsWith(dir + sep);

    let file = null; let status = 200;
    if (inside && isFile(abs)) file = abs;
    else if (inside && isFile(join(abs, 'index.html'))) file = join(abs, 'index.html');
    else {
      const rewrite = rules.rewrites.find((r) => r.test.test(path));
      if (rewrite) file = join(dir, rewrite.destination);
      else { file = join(dir, '404.html'); status = 404; }
    }
    const extraHeaders = {};
    for (const h of rules.headers) if (h.test.test(path)) for (const { key, value } of h.headers) extraHeaders[key.toLowerCase()] = value; // lower case: a header of vercel.json REPLACES the default one of the same name (as on the host), it is not sent twice
    if (!isFile(file)) { res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' }); res.end(status === 404 ? 'Not found' : 'Missing file'); return; }
    res.writeHead(status, { 'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-cache', ...extraHeaders });
    res.end(req.method === 'HEAD' ? undefined : readFileSync(file));
  });
  return new Promise((done) => server.listen(port, () => done(server)));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const dir = resolve(process.argv[2] ?? 'dist/zestpoint/browser');
  const port = Number(process.argv[3] ?? 4310);
  const config = resolve(process.argv[4] ?? join(root, 'vercel.json'));
  await startServer(dir, port, config);
  console.log(`serving ${dir} on http://localhost:${port} with the rules of ${config}`);
}
