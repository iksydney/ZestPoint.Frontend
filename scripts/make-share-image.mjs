/**
 * Makes the picture that shows when a ZestPoint page is shared (public/og/zestpoint-share.png, 1200 x 630): the ZestPoint mark, the name and what the product is.
 * Every public page names it as its og:image and twitter:image (src/app/public/seo/seo.model.ts, SHARE_IMAGE_PATH). Run it again only when the words or the mark change:
 * `node scripts/make-share-image.mjs`. The PNG is committed, so a normal build never needs a browser. Everything it draws is local: no stock picture, no web font, no address.
 * The words are the same as the home page's promise and say nothing that is not built (see architecture.md, "SEO and discoverability").
 *
 * It uses the Playwright that is already a dev dependency, with the Microsoft Edge that ships with Windows (the same as scripts/make-icons.mjs and the end-to-end tests).
 */
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'og');
mkdirSync(out, { recursive: true });

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  html, body { margin: 0; width: 1200px; height: 630px; }
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #fff; background: #0b1220; position: relative; overflow: hidden; }
  .glow { position: absolute; width: 760px; height: 760px; right: -200px; top: -260px; border-radius: 50%; background: radial-gradient(circle, rgba(56,189,248,.45), rgba(30,80,255,.0) 68%); }
  .glow2 { position: absolute; width: 700px; height: 700px; left: -260px; bottom: -380px; border-radius: 50%; background: radial-gradient(circle, rgba(30,80,255,.5), rgba(30,80,255,0) 68%); }
  .wrap { position: absolute; left: 84px; top: 84px; right: 84px; bottom: 84px; display: flex; flex-direction: column; justify-content: space-between; }
  .brand { display: flex; align-items: center; gap: 24px; }
  .mark { width: 96px; height: 96px; border-radius: 22px; background: linear-gradient(135deg, #1E50FF, #38BDF8); display: flex; align-items: center; justify-content: center; }
  .name { font-size: 58px; font-weight: 700; letter-spacing: -1px; }
  h1 { margin: 0; font-size: 76px; line-height: 1.06; font-weight: 800; letter-spacing: -2px; max-width: 980px; }
  h1 span { color: #38BDF8; }
  p { margin: 22px 0 0; font-size: 31px; line-height: 1.35; color: #cbd5e1; max-width: 960px; }
  .foot { font-size: 26px; color: #94a3b8; }
</style></head><body><div class="glow"></div><div class="glow2"></div>
<div class="wrap">
  <div class="brand"><div class="mark"><svg width="64" height="64" viewBox="0 0 24 24"><path d="M5 6h14L5 18h14" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg></div><div class="name">ZestPoint</div></div>
  <div><h1>Cloud POS software for <span>restaurants, bars and retail</span></h1>
  <p>Tills, kitchen and bar screens, stock control, purchasing and reports, on the web and on Android.</p></div>
  <div class="foot">Point of sale and stock control for every branch</div>
</div></body></html>`;

const browser = await chromium.launch({ channel: 'msedge' });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(html);
  await page.screenshot({ path: join(out, 'zestpoint-share.png'), clip: { x: 0, y: 0, width: 1200, height: 630 } });
  console.log('wrote public/og/zestpoint-share.png');
} finally {
  await browser.close();
}
